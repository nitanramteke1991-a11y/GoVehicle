import 'dart:async';
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

/// Android foreground-service settings used while a Driver trip is active.
AndroidSettings driverAndroidLocationSettings() => AndroidSettings(
      accuracy: LocationAccuracy.high,
      distanceFilter: 25,
      intervalDuration: const Duration(seconds: 10),
      foregroundNotificationConfig: const ForegroundNotificationConfig(
        notificationTitle: 'GoVehicle Trip सुरू आहे',
        notificationText: 'तुमचे Live Location ग्राहकासोबत शेअर होत आहे.',
        notificationChannelName: 'GoVehicle Trip Tracking',
        enableWakeLock: true,
        setOngoing: true,
      ),
    );

abstract class DriverLocationStore {
  Future<Map<String, dynamic>?> readBooking(String bookingId);
  Stream<Map<String, dynamic>?> watchBooking(String bookingId);
  Stream<Map<String, dynamic>?> watchLocation(String bookingId);
  Future<void> publishLocation(String bookingId, double lat, double lng, double accuracy);
}

class FirestoreDriverLocationStore implements DriverLocationStore {
  FirestoreDriverLocationStore({FirebaseFirestore? firestore})
      : _firestore = firestore ?? FirebaseFirestore.instance;

  final FirebaseFirestore _firestore;

  DocumentReference<Map<String, dynamic>> _booking(String id) =>
      _firestore.collection('bookings').doc(id);

  DocumentReference<Map<String, dynamic>> _location(String id) =>
      _firestore.collection('bookingLocations').doc(id);

  @override
  Future<Map<String, dynamic>?> readBooking(String bookingId) async =>
      (await _booking(bookingId).get()).data();

  @override
  Stream<Map<String, dynamic>?> watchBooking(String bookingId) =>
      _booking(bookingId).snapshots().map((snapshot) => snapshot.data());

  @override
  Stream<Map<String, dynamic>?> watchLocation(String bookingId) =>
      _location(bookingId).snapshots().map((snapshot) => snapshot.data());

  @override
  Future<void> publishLocation(String bookingId, double lat, double lng, double accuracy) =>
      _location(bookingId).set({
        'lat': lat,
        'lng': lng,
        'accuracy': accuracy,
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
}

class DriverLocationService {
  DriverLocationService({
    DriverLocationStore? store,
    String? Function()? currentUserId,
    Stream<String?> Function()? authUserStream,
    Stream<Position> Function()? positionStream,
    Future<LocationPermission> Function()? locationPermission,
    bool Function()? requiresBackgroundPermission,
    this.minInterval = const Duration(seconds: 10),
    this.minDistanceMeters = 30,
    DateTime Function()? clock,
  })  : _store = store ?? FirestoreDriverLocationStore(),
        _currentUserId = currentUserId ?? _firebaseUserId,
        _authUserStream = authUserStream ?? _firebaseAuthUserStream,
        _positionStream = positionStream ?? _devicePositionStream,
        _locationPermission = locationPermission ?? _requestLocationPermission,
        _requiresBackgroundPermission = requiresBackgroundPermission ?? (() => Platform.isAndroid),
        _clock = clock ?? DateTime.now;

  final DriverLocationStore _store;
  final String? Function() _currentUserId;
  final Stream<String?> Function() _authUserStream;
  final Stream<Position> Function() _positionStream;
  final Future<LocationPermission> Function() _locationPermission;
  final bool Function() _requiresBackgroundPermission;
  final DateTime Function() _clock;
  final Duration minInterval;
  final double minDistanceMeters;

  StreamSubscription<Position>? _positionSubscription;
  StreamSubscription<Map<String, dynamic>?>? _bookingSubscription;
  StreamSubscription<String?>? _authSubscription;
  Future<void> _publishQueue = Future<void>.value();
  int _trackingGeneration = 0;
  String? _activeBookingId;
  String? _activeDriverUid;
  DateTime? _lastPublishedAt;
  LatLng? _lastPublishedPoint;

  bool _isStarting = false;

  bool get isTracking => _activeBookingId != null;
  String? get trackingBookingId => _activeBookingId;

  static String? _firebaseUserId() => FirebaseAuth.instance.currentUser?.uid;

  static Stream<String?> _firebaseAuthUserStream() =>
      FirebaseAuth.instance.authStateChanges().map((user) => user?.uid);

  static Future<LocationPermission> _requestLocationPermission() async {
    if (!await Geolocator.isLocationServiceEnabled()) return LocationPermission.denied;
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    return permission;
  }

  static Stream<Position> _devicePositionStream() {
    if (Platform.isAndroid) {
      return Geolocator.getPositionStream(
        locationSettings: driverAndroidLocationSettings(),
      );
    }
    return Geolocator.getPositionStream(
      locationSettings: const LocationSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 25,
      ),
    );
  }

  Future<void> startForBooking({
    required String bookingId,
    required String driverUid,
  }) async {
    if (isTracking && _activeBookingId == bookingId && _activeDriverUid == driverUid) {
      return;
    }
    // A screen rebuild can request tracking more than once while the
    // permission dialog or booking read is still pending. Only one start
    // attempt may proceed at a time, otherwise duplicate GPS subscriptions
    // are attached to the same trip.
    if (_isStarting) return;
    _isStarting = true;
    try {
      await stop();
      if (_currentUserId() != driverUid) {
        throw StateError('फक्त साइन-इन केलेला Driver स्वतःचे Live Location शेअर करू शकतो.');
      }
      final booking = await _store.readBooking(bookingId);
      if (booking == null ||
          booking['assignedDriverId'] != driverUid ||
          booking['status'] != 'started') {
        throw StateError('Live Location फक्त स्वतःला नेमलेल्या सुरू असलेल्या Trip साठी उपलब्ध आहे.');
      }
      final permission = await _locationPermission();
      final requiresBackgroundPermission = _requiresBackgroundPermission();
      final permissionAllowed = requiresBackgroundPermission
          ? permission == LocationPermission.always
          : permission == LocationPermission.whileInUse || permission == LocationPermission.always;
      if (!permissionAllowed) {
        throw StateError(requiresBackgroundPermission
            ? 'Trip दरम्यान स्क्रीन बंद असतानाही Live Location सुरू ठेवण्यासाठी App Settings > Permissions > Location मध्ये "Allow all the time" निवडा. तसेच फोनचे Location सुरू ठेवा.'
            : 'Live Location साठी फोनचे Location सुरू करून परवानगी द्या.');
      }

      _activeBookingId = bookingId;
      _activeDriverUid = driverUid;
      final generation = ++_trackingGeneration;
      _bookingSubscription = _store.watchBooking(bookingId).listen((latest) {
        if (latest == null ||
            latest['status'] != 'started' ||
            latest['assignedDriverId'] != driverUid) {
          unawaited(stop());
        }
      }, onError: (_) => unawaited(stop()));

      _authSubscription = _authUserStream().listen((uid) {
        if (uid != driverUid) unawaited(stop());
      }, onError: (_) => unawaited(stop()));

      _positionSubscription = _positionStream().listen(
        (position) => _queuePosition(position, generation),
        onError: (_) => unawaited(stop()),
      );
    } finally {
      _isStarting = false;
    }
  }

  void _queuePosition(Position position, int generation) {
    _publishQueue = _publishQueue
        .catchError((Object _) {})
        .then((_) => _publishIfNeeded(position, generation))
        .catchError((Object _) {});
  }

  Future<void> _publishIfNeeded(Position position, int generation) async {
    if (generation != _trackingGeneration) return;
    final bookingId = _activeBookingId;
    final driverUid = _activeDriverUid;
    if (bookingId == null || driverUid == null) return;
    if (_currentUserId() != driverUid) {
      await stop();
      return;
    }
    final lat = position.latitude;
    final lng = position.longitude;
    if (!lat.isFinite || !lng.isFinite ||
        lat < -90 || lat > 90 || lng < -180 || lng > 180 ||
        !position.accuracy.isFinite || position.accuracy > 100) {
      return;
    }

    final now = _clock();
    final point = LatLng(lat, lng);
    final previous = _lastPublishedPoint;
    final elapsed = _lastPublishedAt == null
        ? null
        : now.difference(_lastPublishedAt!);
    final movedMeters = previous == null
        ? double.infinity
        : Distance().as(LengthUnit.Meter, previous, point);
    if (previous != null &&
        elapsed != null &&
        elapsed < minInterval &&
        movedMeters < minDistanceMeters) {
      return;
    }

    if (generation != _trackingGeneration ||
        _activeBookingId != bookingId ||
        _activeDriverUid != driverUid) {
      return;
    }
    await _store.publishLocation(bookingId, lat, lng, position.accuracy);
    if (generation == _trackingGeneration && _activeBookingId == bookingId) {
      _lastPublishedAt = now;
      _lastPublishedPoint = point;
    }
  }

  Future<void> stop() async {
    _trackingGeneration++;
    final position = _positionSubscription;
    final booking = _bookingSubscription;
    final auth = _authSubscription;
    _positionSubscription = null;
    _bookingSubscription = null;
    _authSubscription = null;
    _activeBookingId = null;
    _activeDriverUid = null;
    _lastPublishedAt = null;
    _lastPublishedPoint = null;
    await Future.wait([
      if (position != null) position.cancel(),
      if (booking != null) booking.cancel(),
      if (auth != null) auth.cancel(),
    ]);
  }

  Future<void> dispose() => stop();
}

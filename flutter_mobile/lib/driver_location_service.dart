import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

class DriverCoordinate {
  const DriverCoordinate({required this.latitude, required this.longitude, this.accuracy = 0});

  final double latitude;
  final double longitude;
  final double accuracy;

  bool get isValid =>
      latitude.isFinite && longitude.isFinite && accuracy.isFinite &&
      latitude >= -90 && latitude <= 90 &&
      longitude >= -180 && longitude <= 180 &&
      accuracy >= 0 && accuracy <= 100;
}

typedef BookingLoader = Future<Map<String, dynamic>?> Function(String bookingId);
typedef BookingWatcher = Stream<Map<String, dynamic>?> Function(String bookingId);
typedef LocationWriter = Future<void> Function(String bookingId, Map<String, dynamic> update);
typedef CoordinateStreamFactory = Stream<DriverCoordinate> Function();
typedef LocationPermissionGate = Future<void> Function();

class DriverLocationService {
  DriverLocationService({
    FirebaseFirestore? firestore,
    BookingLoader? bookingLoader,
    BookingWatcher? bookingWatcher,
    LocationWriter? locationWriter,
    CoordinateStreamFactory? coordinateStreamFactory,
    LocationPermissionGate? permissionGate,
  })  : _firestore = firestore,
        _bookingLoader = bookingLoader,
        _bookingWatcher = bookingWatcher,
        _locationWriter = locationWriter,
        _coordinateStreamFactory = coordinateStreamFactory,
        _permissionGate = permissionGate;

  static final DriverLocationService instance = DriverLocationService();

  final FirebaseFirestore? _firestore;
  final BookingLoader? _bookingLoader;
  final BookingWatcher? _bookingWatcher;
  final LocationWriter? _locationWriter;
  final CoordinateStreamFactory? _coordinateStreamFactory;
  final LocationPermissionGate? _permissionGate;

  StreamSubscription<DriverCoordinate>? _positionSubscription;
  StreamSubscription<Map<String, dynamic>?>? _bookingSubscription;
  String? _activeBookingId;
  String? _activeDriverUid;

  bool get isTracking => _activeBookingId != null;
  String? get activeBookingId => _activeBookingId;

  Future<Map<String, dynamic>?> _loadBooking(String bookingId) async {
    if (_bookingLoader != null) return _bookingLoader(bookingId);
    final snapshot = await (_firestore ?? FirebaseFirestore.instance).collection('bookings').doc(bookingId).get();
    return snapshot.data();
  }

  Stream<Map<String, dynamic>?> _watchBooking(String bookingId) {
    if (_bookingWatcher != null) return _bookingWatcher(bookingId);
    return (_firestore ?? FirebaseFirestore.instance).collection('bookings').doc(bookingId).snapshots().map((snapshot) => snapshot.data());
  }

  Future<void> _writeLocation(String bookingId, Map<String, dynamic> update) async {
    if (_locationWriter != null) return _locationWriter(bookingId, update);
    await (_firestore ?? FirebaseFirestore.instance).collection('bookings').doc(bookingId).update(update);
  }

  Future<void> _ensurePermission() async {
    if (_permissionGate != null) return _permissionGate();
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw StateError('फोनचे Location/GPS सुरू करा.');
    }
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
      throw StateError('Live Tracking साठी Location परवानगी आवश्यक आहे. App Settings मध्ये परवानगी द्या.');
    }
  }

  Stream<DriverCoordinate> _defaultCoordinateStream() {
    final LocationSettings settings;
    if (defaultTargetPlatform == TargetPlatform.android) {
      settings = AndroidSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 20,
        intervalDuration: const Duration(seconds: 10),
        foregroundNotificationConfig: const ForegroundNotificationConfig(
          notificationTitle: 'GoVehicle Live Tracking',
          notificationText: 'तुमची सुरू असलेली Trip ग्राहकाला लोकेशन दाखवत आहे.',
          notificationChannelName: 'GoVehicle trip tracking',
          enableWakeLock: false,
          enableWifiLock: false,
          setOngoing: true,
        ),
      );
    } else {
      settings = const LocationSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 20,
      );
    }
    return Geolocator.getPositionStream(locationSettings: settings).map((position) =>
      DriverCoordinate(
        latitude: position.latitude,
        longitude: position.longitude,
        accuracy: position.accuracy,
      ),
    );
  }

  Future<void> startForBooking({
    required String bookingId,
    required String driverUid,
    void Function(Object error)? onError,
  }) async {
    if (bookingId.trim().isEmpty || driverUid.trim().isEmpty) {
      throw ArgumentError('Booking ID आणि Driver UID आवश्यक आहेत.');
    }
    if (_activeBookingId == bookingId && _activeDriverUid == driverUid) return;
    await stop();

    final booking = await _loadBooking(bookingId);
    if (booking == null ||
        booking['assignedDriverId'] != driverUid ||
        booking['status'] != 'started') {
      throw StateError('फक्त स्वतःला नेमलेली आणि सुरू असलेली Trip Track करता येते.');
    }
    await _ensurePermission();

    _activeBookingId = bookingId;
    _activeDriverUid = driverUid;

    _bookingSubscription = _watchBooking(bookingId).listen((latest) {
      if (latest == null ||
          latest['assignedDriverId'] != driverUid ||
          latest['status'] != 'started') {
        unawaited(stop());
      }
    }, onError: (Object error) {
      onError?.call(error);
      unawaited(stop());
    });

    final stream = _coordinateStreamFactory?.call() ?? _defaultCoordinateStream();
    _positionSubscription = stream.listen((coordinate) async {
      if (_activeBookingId != bookingId || !coordinate.isValid) return;
      try {
        await _writeLocation(bookingId, {
          'driverLocation': {
            'lat': coordinate.latitude,
            'lng': coordinate.longitude,
          },
          'driverLocationUpdatedAt': FieldValue.serverTimestamp(),
        });
      } catch (error) {
        onError?.call(error);
      }
    }, onError: (Object error) {
      onError?.call(error);
      unawaited(stop());
    });
  }

  Future<void> stop() async {
    _activeBookingId = null;
    _activeDriverUid = null;
    final position = _positionSubscription;
    final booking = _bookingSubscription;
    _positionSubscription = null;
    _bookingSubscription = null;
    await position?.cancel();
    await booking?.cancel();
  }
}

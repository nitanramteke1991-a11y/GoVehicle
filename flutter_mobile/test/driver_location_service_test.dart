import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';

import 'package:govehicle_mobile/driver_location_service.dart';

class FakeDriverLocationStore implements DriverLocationStore {
  FakeDriverLocationStore(this.booking);

  Map<String, dynamic>? booking;
  final controller = StreamController<Map<String, dynamic>?>.broadcast();
  int bookingWatchCount = 0;
  final locationController = StreamController<Map<String, dynamic>?>.broadcast();
  final updates = <Map<String, dynamic>>[];
  Completer<void>? publishGate;
  int activePublishes = 0;
  int maxConcurrentPublishes = 0;

  @override
  Future<Map<String, dynamic>?> readBooking(String bookingId) async => booking;

  @override
  Stream<Map<String, dynamic>?> watchBooking(String bookingId) {
    bookingWatchCount++;
    return controller.stream;
  }

  @override
  Stream<Map<String, dynamic>?> watchLocation(String bookingId) => locationController.stream;

  @override
  Future<void> publishLocation(String bookingId, double lat, double lng, double accuracy) async {
    activePublishes++;
    if (activePublishes > maxConcurrentPublishes) maxConcurrentPublishes = activePublishes;
    try {
      await publishGate?.future;
      updates.add({'bookingId': bookingId, 'lat': lat, 'lng': lng, 'accuracy': accuracy});
    } finally {
      activePublishes--;
    }
  }

  Future<void> close() async {
    await controller.close();
    await locationController.close();
  }
}

Position position(double lat, double lng, {double accuracy = 5}) => Position(
  latitude: lat,
  longitude: lng,
  timestamp: DateTime(2026, 12, 21, 12),
  accuracy: accuracy,
  altitude: 0,
  altitudeAccuracy: 0,
  heading: 0,
  headingAccuracy: 0,
  speed: 0,
  speedAccuracy: 0,
  isMocked: false,
);

void main() {
  test('refuses to start when the signed-in driver is not assigned to a started trip', () async {
    final store = FakeDriverLocationStore({
      'assignedDriverId': 'another-driver',
      'status': 'started',
    });
    final positions = StreamController<Position>.broadcast();
    final service = DriverLocationService(
      store: store,
      currentUserId: () => 'driver-1',
      authUserStream: () => const Stream<String?>.empty(),
      positionStream: () => positions.stream,
      locationPermission: () async => LocationPermission.always,
    );

    await expectLater(
      service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1'),
      throwsA(isA<StateError>()),
    );

    await service.stop();
    await positions.close();
    await store.close();
  });

  test('publishes coordinates for the assigned driver during an active trip only', () async {
    final store = FakeDriverLocationStore({
      'assignedDriverId': 'driver-1',
      'status': 'started',
    });
    final positions = StreamController<Position>.broadcast();
    final service = DriverLocationService(
      store: store,
      currentUserId: () => 'driver-1',
      authUserStream: () => const Stream<String?>.empty(),
      positionStream: () => positions.stream,
      locationPermission: () async => LocationPermission.always,
      minInterval: Duration.zero,
      minDistanceMeters: 0,
    );

    await service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1');
    positions.add(position(19.9, 79.1));
    await Future<void>.delayed(const Duration(milliseconds: 20));

    expect(store.updates, [
      {'bookingId': 'booking-1', 'lat': 19.9, 'lng': 79.1, 'accuracy': 5},
    ]);

    store.booking = {'assignedDriverId': 'driver-1', 'status': 'completed'};
    store.controller.add(store.booking);
    await Future<void>.delayed(const Duration(milliseconds: 20));
    positions.add(position(20.0, 79.2));
    await Future<void>.delayed(const Duration(milliseconds: 20));

    expect(store.updates, hasLength(1));
    await service.stop();
    await positions.close();
    await store.close();
  });


  test('serializes rapid GPS writes so older coordinates cannot finish after newer ones', () async {
    final store = FakeDriverLocationStore({
      'assignedDriverId': 'driver-1',
      'status': 'started',
    })..publishGate = Completer<void>();
    final positions = StreamController<Position>.broadcast();
    final service = DriverLocationService(
      store: store,
      currentUserId: () => 'driver-1',
      authUserStream: () => const Stream<String?>.empty(),
      positionStream: () => positions.stream,
      locationPermission: () async => LocationPermission.always,
      minInterval: Duration.zero,
      minDistanceMeters: 0,
    );

    await service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1');
    positions.add(position(19.9, 79.1));
    positions.add(position(19.91, 79.11));
    await Future<void>.delayed(const Duration(milliseconds: 20));

    expect(store.maxConcurrentPublishes, 1);
    store.publishGate!.complete();
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(store.updates, hasLength(2));
    expect(store.updates.last['lat'], 19.91);

    await service.stop();
    await positions.close();
    await store.close();
  });

  test('does not publish GPS readings with poor accuracy', () async {
    final store = FakeDriverLocationStore({
      'assignedDriverId': 'driver-1',
      'status': 'started',
    });
    final positions = StreamController<Position>.broadcast();
    final service = DriverLocationService(
      store: store,
      currentUserId: () => 'driver-1',
      authUserStream: () => const Stream<String?>.empty(),
      positionStream: () => positions.stream,
      locationPermission: () async => LocationPermission.always,
    );

    await service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1');
    positions.add(position(19.9, 79.1, accuracy: 150));
    await Future<void>.delayed(const Duration(milliseconds: 20));

    expect(store.updates, isEmpty);
    await service.stop();
    await positions.close();
    await store.close();
  });

  test('does not start location publishing when permission is denied', () async {
    final store = FakeDriverLocationStore({
      'assignedDriverId': 'driver-1',
      'status': 'started',
    });
    final positions = StreamController<Position>.broadcast();
    final service = DriverLocationService(
      store: store,
      currentUserId: () => 'driver-1',
      authUserStream: () => const Stream<String?>.empty(),
      positionStream: () => positions.stream,
      locationPermission: () async => LocationPermission.denied,
    );

    await expectLater(
      service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1'),
      throwsA(isA<StateError>()),
    );

    expect(service.isTracking, isFalse);
    await service.stop();
    await positions.close();
    await store.close();
  });

  test('drops queued GPS readings after a trip is stopped', () async {
    final store = FakeDriverLocationStore({
      'assignedDriverId': 'driver-1',
      'status': 'started',
    })..publishGate = Completer<void>();
    final positions = StreamController<Position>.broadcast();
    final service = DriverLocationService(
      store: store,
      currentUserId: () => 'driver-1',
      authUserStream: () => const Stream<String?>.empty(),
      positionStream: () => positions.stream,
      locationPermission: () async => LocationPermission.always,
      minInterval: Duration.zero,
      minDistanceMeters: 0,
    );

    await service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1');
    positions.add(position(19.9, 79.1));
    positions.add(position(19.91, 79.11));
    await Future<void>.delayed(const Duration(milliseconds: 20));

    expect(store.activePublishes, 1);
    await service.stop();
    store.publishGate!.complete();
    await Future<void>.delayed(const Duration(milliseconds: 30));

    // The in-flight write may finish, but the queued second reading belongs
    // to the invalidated tracking generation and must never be published.
    expect(store.updates, hasLength(1));
    expect(store.updates.single['lat'], 19.9);
    expect(service.isTracking, isFalse);

    await positions.close();
    await store.close();
  });


  test('coalesces concurrent starts for the same trip into one location subscription', () async {
    final store = FakeDriverLocationStore({
      'assignedDriverId': 'driver-1',
      'status': 'started',
    });
    final positions = StreamController<Position>.broadcast();
    final permission = Completer<LocationPermission>();
    final service = DriverLocationService(
      store: store,
      currentUserId: () => 'driver-1',
      authUserStream: () => const Stream<String?>.empty(),
      positionStream: () => positions.stream,
      locationPermission: () => permission.future,
    );

    final firstStart = service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1');
    final secondStart = service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1');
    await Future<void>.delayed(const Duration(milliseconds: 10));
    permission.complete(LocationPermission.always);
    await Future.wait([firstStart, secondStart]);

    expect(store.bookingWatchCount, 1);
    expect(service.isTracking, isTrue);

    await service.stop();
    await positions.close();
    await store.close();
  });


  test('requires Always location permission for Android background trip tracking', () async {
    final store = FakeDriverLocationStore({
      'assignedDriverId': 'driver-1',
      'status': 'started',
    });
    final positions = StreamController<Position>.broadcast();
    final service = DriverLocationService(
      store: store,
      currentUserId: () => 'driver-1',
      authUserStream: () => const Stream<String?>.empty(),
      positionStream: () => positions.stream,
      locationPermission: () async => LocationPermission.whileInUse,
      requiresBackgroundPermission: () => true,
    );

    await expectLater(
      service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1'),
      throwsA(isA<StateError>().having(
        (error) => error.message,
        'message',
        contains('Allow all the time'),
      )),
    );
    expect(service.isTracking, isFalse);

    await service.stop();
    await positions.close();
    await store.close();
  });

  test('starts Android background trip tracking when Always location permission is granted', () async {
    final store = FakeDriverLocationStore({
      'assignedDriverId': 'driver-1',
      'status': 'started',
    });
    final positions = StreamController<Position>.broadcast();
    final service = DriverLocationService(
      store: store,
      currentUserId: () => 'driver-1',
      authUserStream: () => const Stream<String?>.empty(),
      positionStream: () => positions.stream,
      locationPermission: () async => LocationPermission.always,
      requiresBackgroundPermission: () => true,
    );

    await service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1');
    expect(service.isTracking, isTrue);

    await service.stop();
    await positions.close();
    await store.close();
  });

  test('configures a persistent foreground notification for Android location updates', () {
    final settings = driverAndroidLocationSettings();
    expect(settings.distanceFilter, 25);
    expect(settings.intervalDuration, const Duration(seconds: 10));
    final notification = settings.foregroundNotificationConfig;
    expect(notification, isNotNull);
    expect(notification!.notificationTitle, 'GoVehicle Trip सुरू आहे');
    expect(notification.notificationText, contains('Live Location'));
    expect(notification.enableWakeLock, isTrue);
    expect(notification.setOngoing, isTrue);
  });

}

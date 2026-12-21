import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/driver_location_service.dart';

void main() {
  test('publishes coordinates only for the assigned started booking', () async {
    final coordinates = StreamController<DriverCoordinate>.broadcast();
    final bookings = StreamController<Map<String, dynamic>?>.broadcast();
    final updates = <Map<String, dynamic>>[];
    final written = Completer<void>();
    final service = DriverLocationService(
      bookingLoader: (_) async => {'assignedDriverId': 'driver-1', 'status': 'started'},
      bookingWatcher: (_) => bookings.stream,
      locationWriter: (_, update) async { updates.add(update); if (!written.isCompleted) written.complete(); },
      coordinateStreamFactory: () => coordinates.stream,
      permissionGate: () async {},
    );

    await service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1');
    coordinates.add(const DriverCoordinate(latitude: 19.6615, longitude: 79.7292, accuracy: 12));
    await written.future;

    expect(service.isTracking, isTrue);
    expect(service.activeBookingId, 'booking-1');
    expect(updates.single['driverLocation'], {'lat': 19.6615, 'lng': 79.7292});
    expect(updates.single.keys, contains('driverLocationUpdatedAt'));

    await service.stop();
    await coordinates.close();
    await bookings.close();
  });

  test('refuses tracking when the booking is not assigned and started', () async {
    var permissionRequested = false;
    final service = DriverLocationService(
      bookingLoader: (_) async => {'assignedDriverId': 'another-driver', 'status': 'accepted'},
      coordinateStreamFactory: () => const Stream<DriverCoordinate>.empty(),
      permissionGate: () async { permissionRequested = true; },
    );

    await expectLater(
      service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1'),
      throwsA(isA<StateError>()),
    );
    expect(permissionRequested, isFalse);
    expect(service.isTracking, isFalse);
  });

  test('stops publishing as soon as the booking is no longer started', () async {
    final coordinates = StreamController<DriverCoordinate>.broadcast();
    final bookings = StreamController<Map<String, dynamic>?>.broadcast();
    final updates = <Map<String, dynamic>>[];
    final service = DriverLocationService(
      bookingLoader: (_) async => {'assignedDriverId': 'driver-1', 'status': 'started'},
      bookingWatcher: (_) => bookings.stream,
      locationWriter: (_, update) async => updates.add(update),
      coordinateStreamFactory: () => coordinates.stream,
      permissionGate: () async {},
    );

    await service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1');
    bookings.add({'assignedDriverId': 'driver-1', 'status': 'completed'});
    await Future<void>.delayed(Duration.zero);
    coordinates.add(const DriverCoordinate(latitude: 19.7, longitude: 79.8));
    await Future<void>.delayed(Duration.zero);

    expect(service.isTracking, isFalse);
    expect(updates, isEmpty);
    await service.stop();
    await coordinates.close();
    await bookings.close();
  });

  test('ignores invalid or low-accuracy coordinates', () async {
    final coordinates = StreamController<DriverCoordinate>.broadcast();
    final bookings = StreamController<Map<String, dynamic>?>.broadcast();
    final updates = <Map<String, dynamic>>[];
    final service = DriverLocationService(
      bookingLoader: (_) async => {'assignedDriverId': 'driver-1', 'status': 'started'},
      bookingWatcher: (_) => bookings.stream,
      locationWriter: (_, update) async => updates.add(update),
      coordinateStreamFactory: () => coordinates.stream,
      permissionGate: () async {},
    );

    await service.startForBooking(bookingId: 'booking-1', driverUid: 'driver-1');
    coordinates.add(const DriverCoordinate(latitude: 19.7, longitude: 79.8, accuracy: 250));
    coordinates.add(const DriverCoordinate(latitude: 190, longitude: 79.8, accuracy: 5));
    await Future<void>.delayed(Duration.zero);

    expect(updates, isEmpty);
    await service.stop();
    await coordinates.close();
    await bookings.close();
  });
}

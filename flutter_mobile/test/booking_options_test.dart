import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/booking_options.dart';

void main() {
  final now = DateTime(2026, 12, 21, 10);

  test('local immediate booking emits the Firestore defaults', () {
    final options = BookingOptions.localNow();
    expect(options.validationError(now: now), isNull);
    expect(options.toFirestoreFields(), {
      'tripType': 'local',
      'bookingMode': 'now',
      'scheduleAt': null,
      'tripPlan': 'one_way',
      'returnAt': null,
      'stops': <String>[],
    });
  });

  test('scheduled outstation booking requires a future pickup time', () {
    final options = BookingOptions(
      tripType: TripType.outstation,
      bookingMode: BookingMode.scheduled,
      scheduleAt: DateTime(2026, 12, 22, 8),
    );
    expect(options.validationError(now: now), isNull);
    expect(options.toFirestoreFields()['scheduleAt'], DateTime(2026, 12, 22, 8));
    expect(options.toFirestoreFields()['tripType'], 'outstation');
  });

  test('round trip requires a return time after the outbound trip', () {
    final options = BookingOptions(
      tripType: TripType.outstation,
      tripPlan: TripPlan.roundTrip,
      returnAt: DateTime(2026, 12, 22, 18),
    );
    expect(options.validationError(now: now), isNull);
    expect(options.toFirestoreFields()['tripPlan'], 'round_trip');
    expect(options.toFirestoreFields()['returnAt'], DateTime(2026, 12, 22, 18));
  });

  test('multi-city trip requires at least one named stop', () {
    final missingStop = BookingOptions(
      tripType: TripType.outstation,
      tripPlan: TripPlan.multiCity,
    );
    expect(missingStop.validationError(now: now), isNotNull);

    final withStops = BookingOptions(
      tripType: TripType.outstation,
      tripPlan: TripPlan.multiCity,
      stops: const ['Wardha', 'Nagpur'],
    );
    expect(withStops.validationError(now: now), isNull);
    expect(withStops.toFirestoreFields()['stops'], ['Wardha', 'Nagpur']);
  });

  test('rejects inconsistent local, scheduled and return-trip options', () {
    expect(
      BookingOptions(tripType: TripType.local, tripPlan: TripPlan.roundTrip)
          .validationError(now: now),
      isNotNull,
    );
    expect(
      BookingOptions(
        bookingMode: BookingMode.scheduled,
        scheduleAt: DateTime(2026, 12, 21, 9),
      ).validationError(now: now),
      isNotNull,
    );
    expect(
      BookingOptions(
        bookingMode: BookingMode.scheduled,
        scheduleAt: DateTime(2026, 12, 22, 10),
      ).validationError(now: now),
      isNull,
    );
    expect(
      BookingOptions(returnAt: DateTime(2026, 12, 21, 9))
          .validationError(now: now),
      isNotNull,
    );
  });
}

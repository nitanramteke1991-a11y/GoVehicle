import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/booking_payment_access.dart';

void main() {
  group('isDriverBookableBooking', () {
    test('allows a pending booking after required payment is paid', () {
      expect(isDriverBookableBooking({
        'status': 'pending',
        'assignedDriverId': null,
        'paymentRequired': true,
        'paymentStatus': 'paid',
      }), isTrue);
    });

    test('hides a pending booking while required payment is unpaid', () {
      expect(isDriverBookableBooking({
        'status': 'pending',
        'assignedDriverId': null,
        'paymentRequired': true,
        'paymentStatus': 'unpaid',
      }), isFalse);
    });

    test('keeps legacy bookings that do not require in-app payment eligible', () {
      expect(isDriverBookableBooking({
        'status': 'pending',
        'assignedDriverId': null,
      }), isTrue);
    });

    test('does not show already assigned or non-pending bookings', () {
      expect(isDriverBookableBooking({
        'status': 'pending',
        'assignedDriverId': 'driver-1',
        'paymentRequired': true,
        'paymentStatus': 'paid',
      }), isFalse);
      expect(isDriverBookableBooking({
        'status': 'accepted',
        'assignedDriverId': null,
        'paymentRequired': true,
        'paymentStatus': 'paid',
      }), isFalse);
    });
  });
}

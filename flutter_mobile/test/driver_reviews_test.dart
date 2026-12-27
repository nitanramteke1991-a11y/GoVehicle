import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/driver_reviews.dart';

void main() {
  group('canReviewBooking', () {
    test('allows only completed paid bookings with an assigned driver', () {
      expect(
        canReviewBooking({
          'status': 'completed',
          'paymentStatus': 'paid',
          'assignedDriverId': 'driver-1',
        }),
        isTrue,
      );
    });

    test('rejects bookings that are not completed', () {
      expect(
        canReviewBooking({
          'status': 'started',
          'paymentStatus': 'paid',
          'assignedDriverId': 'driver-1',
        }),
        isFalse,
      );
    });

    test('rejects completed bookings that are not paid', () {
      expect(
        canReviewBooking({
          'status': 'completed',
          'paymentStatus': 'unpaid',
          'assignedDriverId': 'driver-1',
        }),
        isFalse,
      );
    });

    test('rejects completed paid bookings without an assigned driver', () {
      expect(
        canReviewBooking({
          'status': 'completed',
          'paymentStatus': 'paid',
          'assignedDriverId': '',
        }),
        isFalse,
      );
    });
  });
}

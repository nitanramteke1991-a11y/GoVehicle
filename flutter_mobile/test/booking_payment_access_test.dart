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

  group('customer payment actions', () {
    test('allows retry for pending unpaid or created bookings', () {
      expect(canCustomerPayForBooking({
        'status': 'pending', 'paymentRequired': true, 'paymentStatus': 'unpaid',
      }), isTrue);
      expect(canCustomerPayForBooking({
        'status': 'pending', 'paymentRequired': true, 'paymentStatus': 'created',
      }), isTrue);
    });

    test('keeps completed payment-required bookings payable until captured', () {
      expect(canCustomerPayForBooking({
        'status': 'completed', 'paymentRequired': true, 'paymentStatus': 'unpaid',
      }), isTrue);
      expect(canCustomerPayForBooking({
        'status': 'completed', 'paymentRequired': true, 'paymentStatus': 'created',
      }), isTrue);
      expect(canCustomerPayForBooking({
        'status': 'completed', 'paymentRequired': true, 'paymentStatus': 'paid',
      }), isFalse);
    });

    test('does not offer payment for cancelled or payment-disabled bookings', () {
      expect(canCustomerPayForBooking({
        'status': 'cancelled', 'paymentRequired': true, 'paymentStatus': 'unpaid',
      }), isFalse);
      expect(canCustomerPayForBooking({
        'status': 'completed', 'paymentRequired': false, 'paymentStatus': 'unpaid',
      }), isFalse);
    });

    test('offers captured-payment reconciliation only with a valid stored order', () {
      expect(canCustomerReconcilePayment({
        'status': 'completed', 'paymentRequired': true, 'paymentStatus': 'created',
        'razorpayOrderId': 'order_123', 'paymentAmountPaise': 25000,
      }), isTrue);
      expect(canCustomerReconcilePayment({
        'status': 'completed', 'paymentRequired': true, 'paymentStatus': 'created',
        'razorpayOrderId': '', 'paymentAmountPaise': 25000,
      }), isFalse);
      expect(canCustomerReconcilePayment({
        'status': 'completed', 'paymentRequired': true, 'paymentStatus': 'created',
        'razorpayOrderId': 'order_123', 'paymentAmountPaise': 0,
      }), isFalse);
    });
  });

}

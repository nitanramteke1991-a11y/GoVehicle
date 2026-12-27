import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:govehicle_mobile/payment_api.dart';

void main() {
  test('creates a Razorpay order with the signed-in Firebase token and booking id', () async {
    late http.Request captured;
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      client: MockClient((request) async {
        captured = request;
        return http.Response(jsonEncode({
          'keyId': 'rzp_test_public',
          'orderId': 'order_123',
          'amount': 12500,
          'currency': 'INR',
          'bookingId': 'booking_123',
        }), 200);
      }),
    );

    final order = await api.createOrder('booking_123');

    expect(captured.method, 'POST');
    expect(captured.url.toString(), 'https://payments.example.test/api/payments/create-order');
    expect(captured.headers['authorization'], 'Bearer firebase-id-token');
    expect(jsonDecode(captured.body), {'bookingId': 'booking_123'});
    expect(order.orderId, 'order_123');
    expect(order.amount, 12500);
  });

  test('verifies checkout response with the backend and rejects API failures', () async {
    late http.Request captured;
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test/',
      tokenProvider: () async => 'firebase-id-token',
      client: MockClient((request) async {
        captured = request;
        return http.Response(jsonEncode({'verified': true, 'bookingId': 'booking_123'}), 200);
      }),
    );

    await api.verifyPayment(
      bookingId: 'booking_123',
      orderId: 'order_123',
      paymentId: 'pay_123',
      signature: 'checkout-signature',
    );

    expect(captured.url.toString(), 'https://payments.example.test/api/payments/verify-payment');
    expect(jsonDecode(captured.body), {
      'bookingId': 'booking_123',
      'razorpay_order_id': 'order_123',
      'razorpay_payment_id': 'pay_123',
      'razorpay_signature': 'checkout-signature',
    });
  });

  test('fails safely when payment backend URL is not configured', () async {
    final api = PaymentApi(
      baseUrl: '',
      tokenProvider: () async => 'firebase-id-token',
      client: MockClient((_) async => http.Response('{}', 200)),
    );

    await expectLater(api.createOrder('booking_123'), throwsA(isA<StateError>()));
  });

  test('surfaces non-success backend responses without marking payment complete', () async {
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      client: MockClient((_) async => http.Response(jsonEncode({'error': 'Payment not captured'}), 409)),
    );

    await expectLater(api.createOrder('booking_123'), throwsA(isA<PaymentApiException>()));
  });

  test('requests a server-calculated fare quote with booking options', () async {
    late http.Request captured;
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      client: MockClient((request) async {
        captured = request;
        return http.Response(jsonEncode({
          'settingsVersion': 1,
          'quote': {
            'currency': 'INR',
            'totalFare': 250,
            'distanceKm': 12.5,
            'billableDistanceKm': 25,
            'settingsVersion': 1,
            'breakdown': {'baseFare': 50, 'distanceFare': 200},
          },
        }), 200);
      }),
    );

    final quote = await api.getFareQuote(
      serviceType: 'ride',
      vehicle: 'Sedan',
      distanceKm: 12.5,
      tripType: 'outstation',
      bookingMode: 'scheduled',
      tripPlan: 'round_trip',
    );

    expect(captured.url.toString(), 'https://payments.example.test/api/payments/quote');
    expect(captured.headers['authorization'], 'Bearer firebase-id-token');
    expect(jsonDecode(captured.body), {
      'serviceType': 'ride',
      'vehicle': 'Sedan',
      'distanceKm': 12.5,
      'tripType': 'outstation',
      'bookingMode': 'scheduled',
      'tripPlan': 'round_trip',
      'goodsDetails': {},
    });
    expect(quote.totalFare, 250);
    expect(quote.billableDistanceKm, 25);
  });

  test('rejects incomplete server fare quote responses', () async {
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      client: MockClient((_) async => http.Response(jsonEncode({
        'settingsVersion': 1,
        'quote': {'currency': 'INR', 'totalFare': 0},
      }), 200)),
    );

    await expectLater(
      api.getFareQuote(
        serviceType: 'ride',
        vehicle: 'Sedan',
        distanceKm: 12,
        tripType: 'local',
        bookingMode: 'now',
        tripPlan: 'one_way',
      ),
      throwsA(isA<FormatException>()),
    );
  });


  test('reconciles an already captured Razorpay payment for the owned booking', () async {
    late http.Request captured;
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      client: MockClient((request) async {
        captured = request;
        return http.Response(jsonEncode({
          'verified': true,
          'bookingId': 'booking_123',
          'paymentId': 'pay_captured_123',
        }), 200);
      }),
    );

    await api.reconcileCapturedPayment('booking_123', 'pay_captured_123');

    expect(captured.method, 'POST');
    expect(captured.url.toString(), 'https://payments.example.test/api/payments/reconcile-captured');
    expect(captured.headers['authorization'], 'Bearer firebase-id-token');
    expect(jsonDecode(captured.body), {'bookingId': 'booking_123', 'paymentId': 'pay_captured_123'});
  });

  test('rejects reconciliation responses that do not confirm the requested booking', () async {
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      client: MockClient((_) async => http.Response(jsonEncode({
        'verified': true,
        'bookingId': 'another_booking',
      }), 200)),
    );

    await expectLater(
      api.reconcileCapturedPayment('booking_123', 'pay_captured_123'),
      throwsA(isA<PaymentApiException>()),
    );
  });


  test('admin refund request uses authenticated server endpoint and validates receipt', () async {
    late http.Request captured;
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'admin-id-token',
      client: MockClient((request) async {
        captured = request;
        return http.Response(jsonEncode({
          'refunded': true,
          'bookingId': 'booking_123',
          'refundId': 'rfnd_123',
          'amountPaise': 12500,
        }), 200);
      }),
    );

    final result = await api.refundBooking('booking_123');

    expect(captured.method, 'POST');
    expect(captured.url.toString(), 'https://payments.example.test/api/payments/refund');
    expect(captured.headers['authorization'], 'Bearer admin-id-token');
    expect(jsonDecode(captured.body), {'bookingId': 'booking_123'});
    expect(result['refundId'], 'rfnd_123');
    expect(result['amountPaise'], 12500);
  });

  test('admin refund rejects unconfirmed or mismatched server responses', () async {
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'admin-id-token',
      client: MockClient((_) async => http.Response(jsonEncode({
        'refunded': false,
        'bookingId': 'booking_123',
        'reconciliationRequired': true,
      }), 200)),
    );

    await expectLater(
      api.refundBooking('booking_123'),
      throwsA(isA<PaymentApiException>()),
    );
  });

  test('admin refund propagates server errors without claiming success', () async {
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'admin-id-token',
      client: MockClient((_) async => http.Response(jsonEncode({
        'error': 'Admin access required.',
      }), 403)),
    );

    await expectLater(
      api.refundBooking('booking_123'),
      throwsA(isA<PaymentApiException>()),
    );
  });


  test('successful checkout notifies drivers that the paid booking is available', () async {
    final events = <String>[];
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      notificationDispatcher: ({required bookingId, required event}) async {
        events.add('$bookingId:$event');
      },
      client: MockClient((_) async => http.Response(jsonEncode({
        'verified': true,
        'bookingId': 'booking_123',
      }), 200)),
    );

    await api.verifyPayment(
      bookingId: 'booking_123',
      orderId: 'order_123',
      paymentId: 'pay_123',
      signature: 'checkout-signature',
    );

    expect(events, ['booking_123:new_booking']);
  });


  test('keeps verified payment successful when driver notification delivery fails', () async {
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      notificationDispatcher: ({required bookingId, required event}) async {
        throw StateError('Push service unavailable');
      },
      client: MockClient((_) async => http.Response(jsonEncode({
        'verified': true,
        'bookingId': 'booking_123',
      }), 200)),
    );

    await expectLater(
      api.verifyPayment(
        bookingId: 'booking_123',
        orderId: 'order_123',
        paymentId: 'pay_123',
        signature: 'checkout-signature',
      ),
      completes,
    );
  });


  test('keeps captured-payment reconciliation successful when push delivery fails', () async {
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      notificationDispatcher: ({required bookingId, required event}) async {
        throw StateError('Push service unavailable');
      },
      client: MockClient((_) async => http.Response(jsonEncode({
        'verified': true,
        'bookingId': 'booking_123',
        'paymentId': 'pay_captured_123',
      }), 200)),
    );

    await expectLater(
      api.reconcileCapturedPayment('booking_123', 'pay_captured_123'),
      completes,
    );
  });

}

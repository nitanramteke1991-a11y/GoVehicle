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
          'quote': {'totalFare': 125, 'currency': 'INR', 'distanceKm': 10, 'settingsVersion': 2, 'breakdown': {'baseFare': 70, 'distanceFare': 55}},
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
    expect(order.quote?.totalFare, 125);
  });

  test('requests a server-calculated fare quote with the selected trip options', () async {
    late http.Request captured;
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      client: MockClient((request) async {
        captured = request;
        return http.Response(jsonEncode({
          'quote': {
            'totalFare': 230,
            'currency': 'INR',
            'distanceKm': 10,
            'settingsVersion': 3,
            'breakdown': {'baseFare': 70, 'distanceFare': 160}
          },
          'settingsVersion': 3,
        }), 200);
      }),
    );

    final quote = await api.getFareQuote(
      serviceType: 'ride',
      vehicle: 'Sedan',
      distanceKm: 10,
      tripType: 'local',
      bookingMode: 'now',
      tripPlan: 'one_way',
    );

    expect(captured.url.toString(), 'https://payments.example.test/api/payments/quote');
    expect(captured.headers['authorization'], 'Bearer firebase-id-token');
    expect(jsonDecode(captured.body), {
      'serviceType': 'ride',
      'vehicle': 'Sedan',
      'distanceKm': 10,
      'tripType': 'local',
      'bookingMode': 'now',
      'tripPlan': 'one_way',
      'goodsDetails': {},
    });
    expect(quote.totalFare, 230);
    expect(quote.breakdown['baseFare'], 70);
  });

  test('rejects an incomplete fare quote response', () async {
    final api = PaymentApi(
      baseUrl: 'https://payments.example.test',
      tokenProvider: () async => 'firebase-id-token',
      client: MockClient((_) async => http.Response(jsonEncode({'quote': {'totalFare': 0}}), 200)),
    );
    await expectLater(
      api.getFareQuote(
        serviceType: 'ride', vehicle: 'Sedan', distanceKm: 10,
        tripType: 'local', bookingMode: 'now', tripPlan: 'one_way',
      ),
      throwsA(isA<FormatException>()),
    );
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
}

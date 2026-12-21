import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;

class RazorpayOrder {
  const RazorpayOrder({
    required this.keyId,
    required this.orderId,
    required this.amount,
    required this.currency,
    required this.bookingId,
    this.customerName = '',
    this.customerEmail = '',
    this.customerPhone = '',
  });

  final String keyId;
  final String orderId;
  final int amount;
  final String currency;
  final String bookingId;
  final String customerName;
  final String customerEmail;
  final String customerPhone;

  factory RazorpayOrder.fromJson(Map<String, dynamic> json) {
    final keyId = json['keyId'];
    final orderId = json['orderId'];
    final amount = json['amount'];
    final currency = json['currency'];
    final bookingId = json['bookingId'];
    if (keyId is! String || keyId.isEmpty ||
        orderId is! String || orderId.isEmpty ||
        amount is! int || amount < 1 ||
        currency != 'INR' ||
        bookingId is! String || bookingId.isEmpty) {
      throw const FormatException('Payment order response is incomplete.');
    }
    return RazorpayOrder(
      keyId: keyId,
      orderId: orderId,
      amount: amount,
      currency: currency,
      bookingId: bookingId,
      customerName: json['customerName'] is String ? json['customerName'] as String : '',
      customerEmail: json['customerEmail'] is String ? json['customerEmail'] as String : '',
      customerPhone: json['customerPhone'] is String ? json['customerPhone'] as String : '',
    );
  }
}

class PaymentApiException implements Exception {
  const PaymentApiException(this.message, {this.statusCode});
  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}

class PaymentApi {
  PaymentApi({
    String? baseUrl,
    Future<String?> Function()? tokenProvider,
    http.Client? client,
  })  : _baseUrl = (baseUrl ?? const String.fromEnvironment('PAYMENT_API_BASE_URL'))
            .trim().replaceAll(RegExp(r'/+$'), ''),
        _tokenProvider = tokenProvider ?? _firebaseToken,
        _client = client ?? http.Client();

  final String _baseUrl;
  final Future<String?> Function() _tokenProvider;
  final http.Client _client;

  static Future<String?> _firebaseToken() async =>
      FirebaseAuth.instance.currentUser?.getIdToken();

  Future<Map<String, String>> _headers() async {
    if (_baseUrl.isEmpty) {
      throw StateError('पेमेंट सर्व्हरचा URL सेट केलेला नाही. GoVehicle टीमने PAYMENT_API_BASE_URL कॉन्फिगर करणे आवश्यक आहे.');
    }
    final token = await _tokenProvider();
    if (token == null || token.isEmpty) {
      throw StateError('पेमेंटसाठी Google Login पुन्हा करा.');
    }
    return {
      'authorization': 'Bearer $token',
      'content-type': 'application/json',
      'accept': 'application/json',
    };
  }

  Future<Map<String, dynamic>> _post(String path, Map<String, dynamic> body) async {
    final headers = await _headers();
    final response = await _client.post(
      Uri.parse('$_baseUrl$path'),
      headers: headers,
      body: jsonEncode(body),
    );
    Map<String, dynamic> payload;
    try {
      final decoded = jsonDecode(response.body);
      if (decoded is! Map<String, dynamic>) throw const FormatException();
      payload = decoded;
    } catch (_) {
      throw PaymentApiException('पेमेंट सर्व्हरकडून चुकीचा प्रतिसाद मिळाला.', statusCode: response.statusCode);
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw PaymentApiException(
        payload['error'] is String ? payload['error'] as String : 'पेमेंट विनंती अयशस्वी झाली.',
        statusCode: response.statusCode,
      );
    }
    return payload;
  }

  Future<RazorpayOrder> createOrder(String bookingId) async {
    if (bookingId.trim().isEmpty) throw ArgumentError.value(bookingId, 'bookingId');
    final payload = await _post('/api/payments/create-order', {'bookingId': bookingId});
    return RazorpayOrder.fromJson(payload);
  }

  Future<void> verifyPayment({
    required String bookingId,
    required String orderId,
    required String paymentId,
    required String signature,
  }) async {
    final payload = await _post('/api/payments/verify-payment', {
      'bookingId': bookingId,
      'razorpay_order_id': orderId,
      'razorpay_payment_id': paymentId,
      'razorpay_signature': signature,
    });
    if (payload['verified'] != true || payload['bookingId'] != bookingId) {
      throw const PaymentApiException('पेमेंटची सर्व्हर पडताळणी पूर्ण झाली नाही.');
    }
  }
}

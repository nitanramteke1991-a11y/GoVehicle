import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;
import 'booking_notification_api.dart';

class FareQuote {
  const FareQuote({
    required this.totalFare,
    required this.distanceKm,
    required this.billableDistanceKm,
    required this.settingsVersion,
    required this.breakdown,
  });

  final int totalFare;
  final double distanceKm;
  final double billableDistanceKm;
  final int settingsVersion;
  final Map<String, dynamic> breakdown;

  factory FareQuote.fromJson(Map<String, dynamic> json) {
    final total = json['totalFare'];
    final distance = json['distanceKm'];
    final billable = json['billableDistanceKm'];
    final version = json['settingsVersion'];
    final breakdown = json['breakdown'];
    if (json['currency'] != 'INR' ||
        total is! num || !total.isFinite || total < 1 ||
        distance is! num || !distance.isFinite || distance <= 0 ||
        billable is! num || !billable.isFinite || billable <= 0 ||
        version is! num || breakdown is! Map<String, dynamic>) {
      throw const FormatException('Fare quote response is incomplete.');
    }
    return FareQuote(
      totalFare: total.round(),
      distanceKm: distance.toDouble(),
      billableDistanceKm: billable.toDouble(),
      settingsVersion: version.toInt(),
      breakdown: Map<String, dynamic>.unmodifiable(breakdown),
    );
  }
}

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
    Future<void> Function({required String bookingId, required String event})? notificationDispatcher,
  })  : _notificationDispatcher = notificationDispatcher ?? BookingNotificationApi.notify,
        _baseUrl = (baseUrl ?? const String.fromEnvironment('PAYMENT_API_BASE_URL'))
            .trim().replaceAll(RegExp(r'/+$'), ''),
        _tokenProvider = tokenProvider ?? _firebaseToken,
        _client = client ?? http.Client();

  final String _baseUrl;
  final Future<String?> Function() _tokenProvider;
  final http.Client _client;
  final Future<void> Function({required String bookingId, required String event}) _notificationDispatcher;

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

  Future<FareQuote> getFareQuote({
    required String serviceType,
    required String vehicle,
    required double distanceKm,
    required String tripType,
    required String bookingMode,
    required String tripPlan,
    Map<String, dynamic> goodsDetails = const {},
  }) async {
    final payload = await _post('/api/payments/quote', {
      'serviceType': serviceType,
      'vehicle': vehicle,
      'distanceKm': distanceKm,
      'tripType': tripType,
      'bookingMode': bookingMode,
      'tripPlan': tripPlan,
      'goodsDetails': goodsDetails,
    });
    final quote = payload['quote'];
    if (quote is! Map<String, dynamic> || payload['settingsVersion'] is! num) {
      throw const FormatException('Fare quote response is incomplete.');
    }
    final parsed = FareQuote.fromJson(quote);
    if (parsed.settingsVersion != (payload['settingsVersion'] as num).toInt()) {
      throw const FormatException('Fare quote settings version does not match.');
    }
    return parsed;
  }

  Future<RazorpayOrder> createOrder(String bookingId) async {
    if (bookingId.trim().isEmpty) throw ArgumentError.value(bookingId, 'bookingId');
    final payload = await _post('/api/payments/create-order', {'bookingId': bookingId});
    return RazorpayOrder.fromJson(payload);
  }


  Future<void> reconcileCapturedPayment(String bookingId, String paymentId) async {
    if (bookingId.trim().isEmpty) throw ArgumentError.value(bookingId, 'bookingId');
    if (paymentId.trim().isEmpty) throw ArgumentError.value(paymentId, 'paymentId');
    final payload = await _post('/api/payments/reconcile-captured', {'bookingId': bookingId, 'paymentId': paymentId.trim()});
    if (payload['verified'] != true || payload['bookingId'] != bookingId) {
      throw const PaymentApiException('आधीच्या पेमेंटची पडताळणी पूर्ण झाली नाही.');
    }
    // The backend has confirmed capture; push delivery is best-effort and
    // must not turn a reconciled payment into an apparent checkout failure.
    try {
      await _notificationDispatcher(bookingId: bookingId, event: 'new_booking');
    } catch (_) {
      // Booking remains paid even when notification delivery is unavailable.
    }
  }

  /// Initiates a server-authorized Razorpay refund for a paid booking.
  /// The API is idempotency-protected by the server's booking refund record;
  /// uncertain outcomes must be reconciled in Razorpay before any retry.
  Future<Map<String, dynamic>> refundBooking(String bookingId) async {
    if (bookingId.trim().isEmpty) throw ArgumentError.value(bookingId, 'bookingId');
    final payload = await _post('/api/payments/refund', {'bookingId': bookingId.trim()});
    if (payload['refunded'] != true ||
        payload['bookingId'] != bookingId.trim() ||
        payload['refundId'] is! String ||
        payload['amountPaise'] is! int) {
      throw const PaymentApiException('Refund सर्व्हरकडून निश्चित झाला नाही. Razorpay मध्ये स्थिती तपासा.');
    }
    return Map<String, dynamic>.unmodifiable(payload);
  }

  Future<int> notifySosAlert(String alertId) async {
    if (alertId.trim().isEmpty) throw ArgumentError.value(alertId, 'alertId');
    final payload = await _post('/api/sos/notify', {'alertId': alertId});
    final count = payload['notifiedDevices'];
    return count is int && count > 0 ? count : 0;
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
    // Payment is already confirmed by the backend. A push-notification outage
    // must not make checkout appear to have failed or invite a duplicate payment.
    try {
      await _notificationDispatcher(bookingId: bookingId, event: 'new_booking');
    } catch (_) {
      // Notification delivery is best-effort; booking state remains paid.
    }
  }
}

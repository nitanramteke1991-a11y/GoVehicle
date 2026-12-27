import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

/// Best-effort FCM dispatch after a booking state transition has been committed.
class BookingNotificationApi {
  static const String _baseUrl = String.fromEnvironment('PAYMENT_API_BASE_URL');

  static Future<void> notify({required String bookingId, required String event}) async {
    final base = _baseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    if (base.isEmpty) return;
    try {
      final token = await FirebaseAuth.instance.currentUser?.getIdToken();
      if (token == null || token.isEmpty) return;
      final response = await http.post(
        Uri.parse('$base/api/bookings/notify'),
        headers: {
          'authorization': 'Bearer $token',
          'content-type': 'application/json',
          'accept': 'application/json',
        },
        body: jsonEncode({'bookingId': bookingId, 'event': event}),
      );
      if (response.statusCode < 200 || response.statusCode >= 300) {
        debugPrint('GoVehicle booking notification was not sent: HTTP ${response.statusCode}');
      }
    } catch (error) {
      debugPrint('GoVehicle booking notification request failed: $error');
    }
  }
}

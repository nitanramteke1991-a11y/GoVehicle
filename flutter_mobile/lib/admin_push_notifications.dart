import 'dart:async';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:http/http.dart' as http;
import 'package:flutter/material.dart';

class AdminPushNotifications {
  AdminPushNotifications._();

  static final AdminPushNotifications instance = AdminPushNotifications._();

  StreamSubscription<String>? _tokenRefresh;
  StreamSubscription<RemoteMessage>? _messageOpened;
  StreamSubscription<RemoteMessage>? _foregroundMessage;
  final http.Client _client = http.Client();
  static const String _baseUrl = String.fromEnvironment('PAYMENT_API_BASE_URL');
  String? _token;
  GlobalKey<NavigatorState>? _navigatorKey;
  ValueChanged<String>? _onSosAlert;
  String? _uid;

  Future<void> start({
    required User user,
    required GlobalKey<NavigatorState> navigatorKey,
    required ValueChanged<String> onSosAlert,
  }) async {
    if (_uid == user.uid) return;
    await deactivate();
    try {
      final tokenResult = await user.getIdTokenResult(true);
      if (tokenResult.claims?['admin'] != true) return;

      final settings = await FirebaseMessaging.instance.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;

      _navigatorKey = navigatorKey;
      _onSosAlert = onSosAlert;

      final token = await FirebaseMessaging.instance.getToken();
      if (token != null && token.isNotEmpty) {
        await _saveToken(user.uid, token);
      }
      _uid = user.uid;
      _tokenRefresh = FirebaseMessaging.instance.onTokenRefresh.listen(
        (nextToken) => _saveToken(user.uid, nextToken).catchError((_) {}),
      );
      _messageOpened = FirebaseMessaging.onMessageOpenedApp.listen(_handleMessage);
      _foregroundMessage = FirebaseMessaging.onMessage.listen(_showForegroundMessage);

      final initialMessage = await FirebaseMessaging.instance.getInitialMessage();
      if (initialMessage != null) _handleMessage(initialMessage);
    } catch (error) {
      await deactivate();
      debugPrint('Admin push notification setup failed: $error');
    }
  }

  Future<void> _saveToken(String uid, String token) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null || user.uid != uid) return;
    if (_token != null && _token != token) {
      await _registerToken(user, _token!, false);
    }
    await _registerToken(user, token, true);
    _token = token;
  }

  Future<void> _registerToken(User user, String token, bool active) async {
    final base = _baseUrl.trim().replaceAll(RegExp(r'/+

  void _handleMessage(RemoteMessage message) {
    if (message.data['type'] != 'sos_alert') return;
    final alertId = message.data['alertId'];
    if (alertId is String && RegExp(r'^[A-Za-z0-9_-]{1,128}$').hasMatch(alertId)) {
      _onSosAlert?.call(alertId);
    }
  }

  void _showForegroundMessage(RemoteMessage message) {
    if (message.data['type'] != 'sos_alert') return;
    final context = _navigatorKey?.currentContext;
    if (context == null) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('नवीन SOS अलर्ट आला आहे. कृपया तपासा.')),
    );
  }

  Future<void> deactivate() async {
    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user != null && _token != null && user.uid == _uid) {
        await _registerToken(user, _token!, false);
      }
    } catch (_) {
      // Token cleanup is best-effort; the server also removes invalid FCM tokens.
    }
    await _tokenRefresh?.cancel();
    await _messageOpened?.cancel();
    await _foregroundMessage?.cancel();
    _client.close();
    _tokenRefresh = null;
    _messageOpened = null;
    _foregroundMessage = null;
    _token = null;
    _navigatorKey = null;
    _onSosAlert = null;
    _uid = null;
  }

  Future<void> dispose() async {
    await _tokenRefresh?.cancel();
    await _messageOpened?.cancel();
    await _foregroundMessage?.cancel();
    _tokenRefresh = null;
    _messageOpened = null;
    _foregroundMessage = null;
  }
}
), '');
    if (base.isEmpty) return;
    final idToken = await user.getIdToken();
    if (idToken == null || idToken.isEmpty) return;
    final response = await _client.post(
      Uri.parse('$base/api/devices/register'),
      headers: {
        'authorization': 'Bearer $idToken',
        'content-type': 'application/json',
        'accept': 'application/json',
      },
      body: jsonEncode({'token': token, 'role': 'admin', 'active': active}),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw StateError('Admin push registration failed with HTTP ${response.statusCode}.');
    }
  }

  void _handleMessage(RemoteMessage message) {
    if (message.data['type'] != 'sos_alert') return;
    final alertId = message.data['alertId'];
    if (alertId is String && RegExp(r'^[A-Za-z0-9_-]{1,128}$').hasMatch(alertId)) {
      _onSosAlert?.call(alertId);
    }
  }

  void _showForegroundMessage(RemoteMessage message) {
    if (message.data['type'] != 'sos_alert') return;
    final context = _navigatorKey?.currentContext;
    if (context == null) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('नवीन SOS अलर्ट आला आहे. कृपया तपासा.')),
    );
  }

  Future<void> deactivate() async {
    try {
      if (_tokenDocument != null) {
        await _tokenDocument!.update({
          'active': false,
          'updatedAt': FieldValue.serverTimestamp(),
        });
      }
    } catch (_) {
      // Token cleanup is best-effort; the server also removes invalid FCM tokens.
    }
    await _tokenRefresh?.cancel();
    await _messageOpened?.cancel();
    await _foregroundMessage?.cancel();
    _tokenRefresh = null;
    _messageOpened = null;
    _foregroundMessage = null;
    _tokenDocument = null;
    _navigatorKey = null;
    _onSosAlert = null;
    _uid = null;
  }

  Future<void> dispose() async {
    await _tokenRefresh?.cancel();
    await _messageOpened?.cancel();
    await _foregroundMessage?.cancel();
    _tokenRefresh = null;
    _messageOpened = null;
    _foregroundMessage = null;
  }
}

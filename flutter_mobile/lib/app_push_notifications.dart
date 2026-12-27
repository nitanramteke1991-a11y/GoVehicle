import 'dart:async';
import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

/// Registers signed-in app installations through the authenticated GoVehicle API.
class AppPushNotifications {
  AppPushNotifications({FirebaseMessaging? messaging, http.Client? client})
      : _messagingOverride = messaging,
        _client = client ?? http.Client();

  final FirebaseMessaging? _messagingOverride;
  FirebaseMessaging? _messagingInstance;
  final http.Client _client;

  FirebaseMessaging get _fcm => _messagingOverride ?? (_messagingInstance ??= FirebaseMessaging.instance);
  static const String _baseUrl = String.fromEnvironment('PAYMENT_API_BASE_URL');

  StreamSubscription<String>? _tokenRefresh;
  StreamSubscription<RemoteMessage>? _opened;
  StreamSubscription<RemoteMessage>? _foreground;
  GlobalKey<NavigatorState>? _navigatorKey;
  VoidCallback? _onNotificationTap;
  String? _uid;
  String? _role;
  String? _token;

  Future<void> start({
    required User user,
    required String role,
    required GlobalKey<NavigatorState> navigatorKey,
    required VoidCallback onNotificationTap,
  }) async {
    if (_uid == user.uid && _role == role) return;
    await deactivate();
    try {
      final permission = await _fcm.requestPermission(alert: true, badge: true, sound: true);
      if (permission.authorizationStatus == AuthorizationStatus.denied) return;
      _uid = user.uid;
      _role = role;
      _navigatorKey = navigatorKey;
      _onNotificationTap = onNotificationTap;
      final token = await _fcm.getToken();
      if (token != null && token.isNotEmpty) await _saveToken(user, role, token);
      _tokenRefresh = _fcm.onTokenRefresh.listen(
        (nextToken) => _saveToken(user, role, nextToken).catchError((_) {}),
      );
      _opened = FirebaseMessaging.onMessageOpenedApp.listen((_) => _onNotificationTap?.call());
      _foreground = FirebaseMessaging.onMessage.listen(_showForegroundMessage);
      final initial = await _fcm.getInitialMessage();
      if (initial != null) _onNotificationTap?.call();
    } catch (error) {
      debugPrint('GoVehicle push setup failed: $error');
      await deactivate();
    }
  }

  Future<void> _registerToken(User user, String role, String token, bool active) async {
    final base = _baseUrl.trim().replaceAll(RegExp(r'/+$'), '');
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
      body: jsonEncode({'token': token, 'role': role, 'active': active}),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw StateError('Push registration failed with HTTP ${response.statusCode}.');
    }
  }

  Future<void> _saveToken(User user, String role, String token) async {
    if (_token != null && _token != token) {
      await _registerToken(user, role, _token!, false);
    }
    await _registerToken(user, role, token, true);
    _token = token;
  }

  void _showForegroundMessage(RemoteMessage message) {
    final context = _navigatorKey?.currentContext;
    if (context == null) return;
    final title = message.notification?.title ?? 'GoVehicle सूचना';
    final body = message.notification?.body ?? 'तुमच्या बुकिंगमध्ये नवीन अपडेट आहे.';
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('$title\n$body'),
        action: SnackBarAction(label: 'पहा', onPressed: () => _onNotificationTap?.call()),
      ),
    );
  }

  Future<void> deactivate() async {
    final user = FirebaseAuth.instance.currentUser;
    final token = _token;
    final role = _role;
    _token = null;
    if (user != null && user.uid == _uid && token != null && role != null) {
      try {
        await _registerToken(user, role, token, false);
      } catch (_) {}
    }
    await _tokenRefresh?.cancel();
    await _opened?.cancel();
    await _foreground?.cancel();
    _tokenRefresh = null;
    _opened = null;
    _foreground = null;
    _uid = null;
    _role = null;
    _navigatorKey = null;
    _onNotificationTap = null;
  }

  Future<void> dispose() async {
    await _tokenRefresh?.cancel();
    await _opened?.cancel();
    await _foreground?.cancel();
    _client.close();
  }
}

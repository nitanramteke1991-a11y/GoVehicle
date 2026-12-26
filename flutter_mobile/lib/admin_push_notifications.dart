import 'dart:async';
import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:crypto/crypto.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';

class AdminPushNotifications {
  AdminPushNotifications._();

  static final AdminPushNotifications instance = AdminPushNotifications._();

  StreamSubscription<String>? _tokenRefresh;
  StreamSubscription<RemoteMessage>? _messageOpened;
  StreamSubscription<RemoteMessage>? _foregroundMessage;
  DocumentReference<Map<String, dynamic>>? _tokenDocument;
  GlobalKey<NavigatorState>? _navigatorKey;
  ValueChanged<String>? _onSosAlert;
  ValueChanged<String>? _onBookingNotification;
  String? _uid;

  Future<void> start({
    required User user,
    required GlobalKey<NavigatorState> navigatorKey,
    required ValueChanged<String> onSosAlert,
    ValueChanged<String>? onBookingNotification,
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
      _onBookingNotification = onBookingNotification;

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
    final digest = sha256.convert(utf8.encode(token)).toString();
    final ref = FirebaseFirestore.instance
        .collection('adminDeviceTokens')
        .doc('${uid}_${digest}');
    if (_tokenDocument != null && _tokenDocument!.id != ref.id) {
      try {
        await _tokenDocument!.update({
          'active': false,
          'updatedAt': FieldValue.serverTimestamp(),
        });
      } catch (_) {}
    }
    await ref.set({
      'ownerUid': uid,
      'token': token,
      'active': true,
      'platform': 'android',
      'updatedAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
    _tokenDocument = ref;
  }

  void _handleMessage(RemoteMessage message) {
    if (message.data['type'] == 'booking_status') {
      final bookingId = message.data['bookingId'];
      if (bookingId is String && RegExp(r'^[A-Za-z0-9_-]{1,128}
    final alertId = message.data['alertId'];
    if (alertId is String && RegExp(r'^[A-Za-z0-9_-]{1,128}$').hasMatch(alertId)) {
      _onSosAlert?.call(alertId);
    }
  }

  void _showForegroundMessage(RemoteMessage message) {
    if (message.data['type'] == 'booking_status') {
      final context = _navigatorKey?.currentContext;
      if (context != null) ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('तुमच्या बुकिंगमध्ये नवीन अपडेट आहे.')),
      );
      return;
    }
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
    _onBookingNotification = null;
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
).hasMatch(bookingId)) {
        _onBookingNotification?.call(bookingId);
      }
      return;
    }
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

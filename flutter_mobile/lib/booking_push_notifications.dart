import 'dart:async';
import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:crypto/crypto.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';

class BookingPushNotifications {
  BookingPushNotifications._();
  static final BookingPushNotifications instance = BookingPushNotifications._();
  StreamSubscription<String>? _tokenRefresh;
  StreamSubscription<RemoteMessage>? _opened;
  StreamSubscription<RemoteMessage>? _foreground;
  DocumentReference<Map<String, dynamic>>? _tokenDocument;
  GlobalKey<NavigatorState>? _navigatorKey;
  String? _uid;

  Future<void> start({required User user, required GlobalKey<NavigatorState> navigatorKey}) async {
    if (_uid == user.uid) return;
    await deactivate();
    try {
      final settings = await FirebaseMessaging.instance.requestPermission(alert: true, badge: true, sound: true);
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;
      _navigatorKey = navigatorKey;
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null && token.isNotEmpty) await _saveToken(user.uid, token);
      _uid = user.uid;
      _tokenRefresh = FirebaseMessaging.instance.onTokenRefresh.listen((next) {
        _saveToken(user.uid, next).catchError((_) {});
      });
      _foreground = FirebaseMessaging.onMessage.listen(_showMessage);
      _opened = FirebaseMessaging.onMessageOpenedApp.listen(_showMessage);
      final initial = await FirebaseMessaging.instance.getInitialMessage();
      if (initial != null) _showMessage(initial);
    } catch (error) {
      debugPrint('Booking push setup failed: $error');
      await deactivate();
    }
  }

  Future<void> _saveToken(String uid, String token) async {
    final digest = sha256.convert(utf8.encode(token)).toString();
    final ref = FirebaseFirestore.instance.collection('userDeviceTokens').doc('${uid}_$digest');
    if (_tokenDocument != null && _tokenDocument!.id != ref.id) {
      try { await _tokenDocument!.update({'active': false, 'updatedAt': FieldValue.serverTimestamp()}); } catch (_) {}
    }
    await ref.set({'ownerUid': uid, 'token': token, 'active': true, 'platform': 'android', 'updatedAt': FieldValue.serverTimestamp()}, SetOptions(merge: true));
    _tokenDocument = ref;
  }

  void _showMessage(RemoteMessage message) {
    if (message.data['type'] != 'booking_status') return;
    final context = _navigatorKey?.currentContext;
    if (context == null) return;
    final title = message.notification?.title ?? 'GoVehicle अपडेट';
    final body = message.notification?.body ?? 'तुमच्या बुकिंगमध्ये नवीन अपडेट आहे.';
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$title: $body')));
  }

  Future<void> deactivate() async {
    try { await _tokenDocument?.update({'active': false, 'updatedAt': FieldValue.serverTimestamp()}); } catch (_) {}
    await _tokenRefresh?.cancel(); await _opened?.cancel(); await _foreground?.cancel();
    _tokenRefresh = null; _opened = null; _foreground = null; _tokenDocument = null; _navigatorKey = null; _uid = null;
  }

  Future<void> dispose() => deactivate();
}

import 'dart:async';
import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:crypto/crypto.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';

/// Registers each signed-in app installation for authenticated FCM delivery.
class AppPushNotifications {
  AppPushNotifications({FirebaseFirestore? firestore, FirebaseMessaging? messaging})
      : _firestoreOverride = firestore,
        _messagingOverride = messaging;

  final FirebaseFirestore? _firestoreOverride;
  final FirebaseMessaging? _messagingOverride;
  FirebaseFirestore? _firestoreInstance;
  FirebaseMessaging? _messagingInstance;

  FirebaseFirestore get _db => _firestoreOverride ?? (_firestoreInstance ??= FirebaseFirestore.instance);
  FirebaseMessaging get _fcm => _messagingOverride ?? (_messagingInstance ??= FirebaseMessaging.instance);
  StreamSubscription<String>? _tokenRefresh;
  StreamSubscription<RemoteMessage>? _opened;
  StreamSubscription<RemoteMessage>? _foreground;
  DocumentReference<Map<String, dynamic>>? _tokenRef;
  GlobalKey<NavigatorState>? _navigatorKey;
  VoidCallback? _onNotificationTap;
  String? _uid;
  String? _role;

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
      if (token != null && token.isNotEmpty) await _saveToken(user.uid, role, token);
      _tokenRefresh = _fcm.onTokenRefresh.listen(
        (token) => _saveToken(user.uid, role, token).catchError((_) {}),
      );
      _opened = FirebaseMessaging.onMessageOpenedApp.listen((_) => _onNotificationTap?.call());
      _foreground = FirebaseMessaging.onMessage.listen(_showForegroundMessage);
      final initial = await _messaging.getInitialMessage();
      if (initial != null) _onNotificationTap?.call();
    } catch (error) {
      debugPrint('GoVehicle push setup failed: $error');
      await deactivate();
    }
  }

  Future<void> _saveToken(String uid, String role, String token) async {
    final digest = sha256.convert(utf8.encode(token)).toString();
    final ref = _db.collection('userDeviceTokens').doc('${uid}_${digest}');
    await ref.set({
      'ownerUid': uid,
      'role': role,
      'token': token,
      'active': true,
      'platform': 'android',
      'updatedAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
    _tokenRef = ref;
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
    final ref = _tokenRef;
    _tokenRef = null;
    if (ref != null) {
      try {
        await ref.update({'active': false, 'updatedAt': FieldValue.serverTimestamp()});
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
  }
}

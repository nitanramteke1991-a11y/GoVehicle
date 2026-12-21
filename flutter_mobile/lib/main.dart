import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'app_strings.dart';
import 'booking_options.dart';
import 'payment_checkout.dart';
import 'payment_api.dart';
import 'map_routing_service.dart';
import 'booking_map.dart';
import 'package:latlong2/latlong.dart';
import 'driver_location_service.dart';
import 'fare_settings.dart';

final DriverLocationService driverLocationService = DriverLocationService();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp();
  const role = String.fromEnvironment('APP_ROLE', defaultValue: 'customer');
  runApp(GoVehicleApp(role: role, firebaseEnabled: true));
}

/// Creates the customer booking document shape accepted by firestore.rules.
Map<String, dynamic> buildPassengerBookingData({
  required String customerId,
  required String customerEmail,
  required String pickup,
  required String drop,
  required String vehicle,
  required double distanceKm,
  BookingOptions? bookingOptions,
  required DateTime now,
}) {
  final options = bookingOptions ?? BookingOptions.localNow();
  final bookingTime = options.bookingMode == BookingMode.scheduled ? options.scheduleAt! : now;
  final date = '${bookingTime.year.toString().padLeft(4, '0')}-${bookingTime.month.toString().padLeft(2, '0')}-${bookingTime.day.toString().padLeft(2, '0')}';
  final time = '${bookingTime.hour.toString().padLeft(2, '0')}:${bookingTime.minute.toString().padLeft(2, '0')}';
  return {
    'customerId': customerId,
    'customerEmail': customerEmail,
    'status': 'pending',
    'assignedDriverId': null,
    'service': 'ride',
    'serviceType': 'ride',
    ...options.toFirestoreFields(),
    'goodsDetails': null,
    'paymentRequired': true,
    'paymentStatus': 'unpaid',
    'pickup': pickup.trim(),
    'drop': drop.trim(),
    'vehicle': vehicle,
    'distanceKm': distanceKm,
    'date': date,
    'time': time,
  };
}


Map<String, dynamic> buildGoodsBookingData({
  required String customerId,
  required String customerEmail,
  required String pickup,
  required String drop,
  required String vehicle,
  required double distanceKm,
  required String goodsVehicleId,
  required String goodsVehicleOwnerUid,
  required String category,
  required double weightKg,
  required String dimensions,
  required bool loadingHelp,
  required bool unloadingHelp,
  BookingOptions? bookingOptions,
  required DateTime now,
}) {
  final options = bookingOptions ?? BookingOptions.localNow();
  final bookingTime = options.bookingMode == BookingMode.scheduled ? options.scheduleAt! : now;
  final date = '${bookingTime.year.toString().padLeft(4, '0')}-${bookingTime.month.toString().padLeft(2, '0')}-${bookingTime.day.toString().padLeft(2, '0')}';
  final time = '${bookingTime.hour.toString().padLeft(2, '0')}:${bookingTime.minute.toString().padLeft(2, '0')}';
  return {
    'customerId': customerId,
    'customerEmail': customerEmail,
    'status': 'pending',
    'assignedDriverId': null,
    'service': 'goods',
    'serviceType': 'goods',
    ...options.toFirestoreFields(),
    'goodsVehicleId': goodsVehicleId,
    'goodsVehicleOwnerUid': goodsVehicleOwnerUid,
    'goodsDetails': {
      'category': category.trim(),
      'weight': weightKg == weightKg.truncateToDouble() ? weightKg.toInt().toString() : weightKg.toString(),
      'weightKg': weightKg,
      'dimensions': dimensions.trim(),
      'loadingHelp': loadingHelp,
      'unloadingHelp': unloadingHelp,
    },
    'paymentRequired': true,
    'paymentStatus': 'unpaid',
    'pickup': pickup.trim(),
    'drop': drop.trim(),
    'vehicle': vehicle,
    'distanceKm': distanceKm,
    'date': date,
    'time': time,
  };
}

Map<String, dynamic> buildGoodsVehicleRegistrationData({
  required String ownerUid,
  required String vehicleType,
  required double capacityKg,
  required String registration,
}) => {
  'ownerUid': ownerUid,
  'vehicleType': vehicleType,
  'capacityKg': capacityKg,
  'registration': registration.trim().toUpperCase(),
  'approvalStatus': 'pending',
  'availability': 'offline',
};

Map<String, dynamic> buildGoodsDeliveryMarkedUpdate({required Object at, required String driverId}) => {
  'deliveryStatus': 'awaiting_customer_confirmation',
  'deliveryMarkedBy': driverId,
  'deliveryMarkedAt': at,
  'updatedAt': at,
};

Map<String, dynamic> buildGoodsDeliveryConfirmedUpdate({required Object at, required String customerId}) => {
  'deliveryStatus': 'confirmed',
  'deliveryConfirmedBy': customerId,
  'deliveryConfirmedAt': at,
  'status': 'completed',
  'updatedAt': at,
};

/// The exact driver-owned fields allowed by firestore.rules when accepting a ride.
Map<String, dynamic> buildDriverAcceptBookingUpdate({
  required String driverId,
  required String driverEmail,
  required DateTime acceptedAt,
}) => {
  'status': 'accepted',
  'assignedDriverId': driverId,
  'driverEmail': driverEmail,
  'acceptedAt': acceptedAt,
};


Map<String, dynamic> buildDriverStartRequestUpdate({
  required String requestId,
  required String driverId,
  required Object requestedAt,
}) => {
  'startRequestId': requestId,
  'startRequestAt': requestedAt,
  'startRequestBy': driverId,
  'customerStartDecision': 'pending',
  'customerStartRespondedAt': null,
};

Map<String, dynamic> buildCustomerStartDecisionUpdate({
  required String requestId,
  required String decision,
  required Object respondedAt,
}) => {
  'startRequestId': requestId,
  'customerStartDecision': decision,
  'customerStartRespondedAt': respondedAt,
};

Map<String, dynamic> buildDriverStartTripUpdate({required Object at}) => {
  'status': 'started',
  'startedAt': at,
  'updatedAt': at,
};

Map<String, dynamic> buildDriverCompleteTripUpdate({required Object at}) => {
  'status': 'completed',
  'updatedAt': at,
};

String _newStartRequestId() {
  final random = Random.secure();
  return List<int>.generate(16, (_) => random.nextInt(256))
      .map((value) => value.toRadixString(16).padLeft(2, '0'))
      .join();
}

class PassengerBookingRepository {
  PassengerBookingRepository({FirebaseFirestore? firestore})
      : _firestore = firestore ?? FirebaseFirestore.instance;

  final FirebaseFirestore _firestore;

  Future<void> _ensureCustomerProfile(User user, String email) async {
    final profile = _firestore.collection('customerProfiles').doc(user.uid);
    final snapshot = await profile.get();
    if (!snapshot.exists) {
      await profile.set({
        'uid': user.uid,
        'email': email,
        'preferredLanguage': 'mr',
        'createdAt': FieldValue.serverTimestamp(),
      });
    } else if (snapshot.data()?['email'] != email) {
      throw StateError('Customer प्रोफाइलचा Gmail जुळत नाही. पुन्हा Google Login करा.');
    }
  }

  Future<String> createBooking({
    required User user,
    required String pickup,
    required String drop,
    required String vehicle,
    required double distanceKm,
    BookingOptions? bookingOptions,
  }) async {
    final email = user.email;
    if (email == null || email.isEmpty) {
      throw StateError('Google खात्याचा Gmail उपलब्ध नाही. पुन्हा Login करा.');
    }
    await _ensureCustomerProfile(user, email);

    final data = buildPassengerBookingData(
      customerId: user.uid,
      customerEmail: email,
      pickup: pickup,
      drop: drop,
      vehicle: vehicle,
      distanceKm: distanceKm,
      bookingOptions: bookingOptions,
      now: DateTime.now(),
    );
    data['createdAt'] = FieldValue.serverTimestamp();
    final ref = await _firestore.collection('bookings').add(data);
    return ref.id;
  }



  Future<String> createGoodsBooking({
    required User user,
    required String pickup,
    required String drop,
    required double distanceKm,
    required String goodsVehicleId,
    required String category,
    required double weightKg,
    required String dimensions,
    required bool loadingHelp,
    required bool unloadingHelp,
    BookingOptions? bookingOptions,
  }) async {
    final email = user.email;
    if (email == null || email.isEmpty) throw StateError('Google खात्याचा Gmail उपलब्ध नाही.');
    final vehicleRef = _firestore.collection('goodsVehicles').doc(goodsVehicleId);
    final vehicleSnapshot = await vehicleRef.get();
    if (!vehicleSnapshot.exists) throw StateError('निवडलेले मालवाहू वाहन उपलब्ध नाही.');
    final vehicleData = vehicleSnapshot.data()!;
    if (vehicleData['approvalStatus'] != 'approved' || vehicleData['availability'] != 'online') {
      throw StateError('हे वाहन सध्या Admin मंजूर किंवा Online नाही.');
    }
    final capacity = (vehicleData['capacityKg'] as num?)?.toDouble() ?? 0;
    if (weightKg <= 0 || capacity < weightKg) throw StateError('मालाचे वजन वाहन क्षमतेपेक्षा जास्त आहे.');
    await _ensureCustomerProfile(user, email);
    final payload = buildGoodsBookingData(
      customerId: user.uid,
      customerEmail: email,
      pickup: pickup,
      drop: drop,
      vehicle: vehicleData['vehicleType'] as String,
      distanceKm: distanceKm,
      goodsVehicleId: goodsVehicleId,
      goodsVehicleOwnerUid: vehicleData['ownerUid'] as String,
      category: category,
      weightKg: weightKg,
      dimensions: dimensions,
      loadingHelp: loadingHelp,
      unloadingHelp: unloadingHelp,
      bookingOptions: bookingOptions,
      now: DateTime.now(),
    );
    payload['createdAt'] = FieldValue.serverTimestamp();
    final booking = await _firestore.collection('bookings').add(payload);
    return booking.id;
  }

  Future<void> confirmGoodsDelivery({required String bookingId}) async {
    await _firestore.collection('bookings').doc(bookingId).update(
      buildGoodsDeliveryConfirmedUpdate(at: FieldValue.serverTimestamp(), customerId: FirebaseAuth.instance.currentUser!.uid),
    );
  }

  Future<void> respondToTripStart({
    required String bookingId,
    required String requestId,
    required bool confirm,
  }) async {
    await _firestore.collection('bookings').doc(bookingId).update(
      buildCustomerStartDecisionUpdate(
        requestId: requestId,
        decision: confirm ? 'confirmed' : 'declined',
        respondedAt: FieldValue.serverTimestamp(),
      ),
    );
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> watchMyBookings(String uid) {
    return _firestore.collection('bookings').where('customerId', isEqualTo: uid).snapshots();
  }
}

class DriverBookingRepository {
  DriverBookingRepository({FirebaseFirestore? firestore})
      : _firestore = firestore ?? FirebaseFirestore.instance;

  final FirebaseFirestore _firestore;

  Stream<DocumentSnapshot<Map<String, dynamic>>> watchDriverProfile(String uid) =>
      _firestore.collection('users').doc(uid).snapshots();

  Future<void> setOnline({required String uid, required bool online}) async {
    await _firestore.collection('users').doc(uid).update({
      'isOnline': online,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> watchAvailableRideBookings() =>
      _firestore.collection('bookings')
          .where('status', isEqualTo: 'pending')
          .where('serviceType', isEqualTo: 'ride')
          .snapshots();


  Stream<QuerySnapshot<Map<String, dynamic>>> watchAvailableGoodsBookings(String ownerUid) =>
      _firestore.collection('bookings')
          .where('status', isEqualTo: 'pending')
          .where('serviceType', isEqualTo: 'goods')
          .where('goodsVehicleOwnerUid', isEqualTo: ownerUid)
          .snapshots();

  Stream<QuerySnapshot<Map<String, dynamic>>> watchMyGoodsVehicles(String ownerUid) =>
      _firestore.collection('goodsVehicles').where('ownerUid', isEqualTo: ownerUid).snapshots();

  Future<void> setGoodsVehicleAvailability({required String vehicleId, required bool online}) async {
    await _firestore.collection('goodsVehicles').doc(vehicleId).update({
      'availability': online ? 'online' : 'offline',
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  Future<void> registerGoodsVehicle({
    required String ownerUid,
    required String vehicleType,
    required double capacityKg,
    required String registration,
  }) async {
    await _firestore.collection('goodsVehicles').add({
      ...buildGoodsVehicleRegistrationData(
        ownerUid: ownerUid,
        vehicleType: vehicleType,
        capacityKg: capacityKg,
        registration: registration,
      ),
      'createdAt': FieldValue.serverTimestamp(),
    });
  }

  Future<void> markGoodsDelivered({required String bookingId, required User driver}) async {
    await _firestore.collection('bookings').doc(bookingId).update(
      buildGoodsDeliveryMarkedUpdate(at: FieldValue.serverTimestamp(), driverId: driver.uid),
    );
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> watchMyTrips(String uid) =>
      _firestore.collection('bookings')
          .where('assignedDriverId', isEqualTo: uid)
          .where('status', whereIn: ['accepted', 'started', 'completed'])
          .snapshots();


  Future<void> requestTripStart({required String bookingId, required User driver}) async {
    await _firestore.collection('bookings').doc(bookingId).update(
      buildDriverStartRequestUpdate(
        requestId: _newStartRequestId(),
        driverId: driver.uid,
        requestedAt: FieldValue.serverTimestamp(),
      ),
    );
  }

  Future<void> startTrip({required String bookingId}) async {
    await _firestore.collection('bookings').doc(bookingId).update(
      buildDriverStartTripUpdate(at: FieldValue.serverTimestamp()),
    );
  }

  Future<void> completeTrip({required String bookingId}) async {
    await _firestore.collection('bookings').doc(bookingId).update(
      buildDriverCompleteTripUpdate(at: FieldValue.serverTimestamp()),
    );
  }

  Future<void> acceptRideBooking({
    required String bookingId,
    required User driver,
  }) async {
    final email = driver.email;
    if (email == null || email.isEmpty) {
      throw StateError('Driver Gmail उपलब्ध नाही. पुन्हा Google Login करा.');
    }
    final ref = _firestore.collection('bookings').doc(bookingId);
    await _firestore.runTransaction((transaction) async {
      final snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw StateError('ही बुकिंग उपलब्ध नाही.');
      final data = snapshot.data()!;
      if (data['status'] != 'pending' || data['assignedDriverId'] != null) {
        throw StateError('ही बुकिंग दुसऱ्या Driver ने स्वीकारली आहे.');
      }
      transaction.update(ref, buildDriverAcceptBookingUpdate(
        driverId: driver.uid,
        driverEmail: email,
        acceptedAt: DateTime.now(),
      ));
    });
  }
}

class GoVehicleApp extends StatefulWidget {
  const GoVehicleApp({super.key, required this.role, this.firebaseEnabled = false});
  final String role;
  final bool firebaseEnabled;

  @override
  State<GoVehicleApp> createState() => _GoVehicleAppState();
}

class _GoVehicleAppState extends State<GoVehicleApp> {
  String _languageCode = 'mr';
  bool _languageLoaded = false;
  final Set<String> _loadedLanguageProfiles = <String>{};

  @override
  void initState() {
    super.initState();
    _restoreLanguage();
  }

  Future<void> _restoreLanguage() async {
    final preferences = await SharedPreferences.getInstance();
    final saved = preferences.getString('govehicle_language') ?? 'mr';
    if (mounted) {
      setState(() {
        if (supportedLanguageCodes.contains(saved)) _languageCode = saved;
        _languageLoaded = true;
      });
    }
  }

  Future<void> _restoreAccountLanguage(User user) async {
    if (!_languageLoaded || !_loadedLanguageProfiles.add(user.uid)) return;
    try {
      final snapshot = await FirebaseFirestore.instance.collection('customerProfiles').doc(user.uid).get();
      final saved = snapshot.data()?['preferredLanguage'] as String?;
      if (saved != null && supportedLanguageCodes.contains(saved) && mounted) {
        setState(() => _languageCode = saved);
        final preferences = await SharedPreferences.getInstance();
        await preferences.setString('govehicle_language', saved);
      } else if (user.email != null) {
        await FirebaseFirestore.instance.collection('customerProfiles').doc(user.uid).set({
          'uid': user.uid,
          'email': user.email,
          'preferredLanguage': _languageCode,
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));
      }
    } catch (_) {
      // Local language preference remains available when the profile is offline.
    }
  }

  Future<void> _changeLanguage(String languageCode) async {
    if (!supportedLanguageCodes.contains(languageCode)) return;
    setState(() => _languageCode = languageCode);
    final preferences = await SharedPreferences.getInstance();
    await preferences.setString('govehicle_language', languageCode);
    if (widget.firebaseEnabled) {
      final user = FirebaseAuth.instance.currentUser;
      if (user != null && user.email != null) {
        await FirebaseFirestore.instance.collection('customerProfiles').doc(user.uid).set({
          'uid': user.uid,
          'email': user.email,
          'preferredLanguage': languageCode,
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final role = widget.role;
    final title = role == 'admin' ? 'GoVehicle Admin' : role == 'driver' ? 'GoVehicle Partner' : 'GoVehicle';
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: title,
      locale: Locale(_languageCode),
      supportedLocales: supportedLanguageCodes.map((code) => Locale(code)).toList(),
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF155EEF)),
        scaffoldBackgroundColor: const Color(0xFFF5F7FB),
        appBarTheme: const AppBarTheme(backgroundColor: Color(0xFFF5F7FB)),
        cardTheme: CardThemeData(
          color: Colors.white,
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        ),
      ),
      home: widget.firebaseEnabled
          ? GoogleLoginGate(
              languageCode: _languageCode,
              onLanguageChanged: _changeLanguage,
              childBuilder: (context, user) {
                _restoreAccountLanguage(user);
                return HomeScreen(
                  role: role, title: title, user: user, onLanguageChanged: _changeLanguage,
                );
              },
            )
          : HomeScreen(role: role, title: title, onLanguageChanged: _changeLanguage),
    );
  }
}

class _LanguageMenu extends StatelessWidget {
  const _LanguageMenu({required this.languageCode, required this.onChanged});
  final String languageCode;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<String>(
      tooltip: GoVehicleStrings(languageCode).text('language'),
      icon: const Icon(Icons.translate_rounded),
      onSelected: onChanged,
      itemBuilder: (context) => supportedLanguageCodes.map((code) => PopupMenuItem<String>(
        value: code,
        child: Row(
          children: [
            if (code == languageCode) const Icon(Icons.check, size: 18),
            if (code == languageCode) const SizedBox(width: 8),
            Text(languageNames[code]!),
          ],
        ),
      )).toList(),
    );
  }
}

class GoogleLoginGate extends StatelessWidget {
  const GoogleLoginGate({super.key, required this.childBuilder, required this.languageCode, required this.onLanguageChanged});
  final Widget Function(BuildContext, User) childBuilder;
  final String languageCode;
  final ValueChanged<String> onLanguageChanged;

  Future<void> _signIn(BuildContext context) async {
    try {
      final googleUser = await GoogleSignIn(
        serverClientId: '88374430246-s43hutshcf8fqg1clik5f860nqs7mp1e.apps.googleusercontent.com',
      ).signIn();
      if (googleUser == null) return;
      final googleAuth = await googleUser.authentication;
      final credential = GoogleAuthProvider.credential(
        accessToken: googleAuth.accessToken,
        idToken: googleAuth.idToken,
      );
      await FirebaseAuth.instance.signInWithCredential(credential);
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Google Login failed: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<User?>(
      stream: FirebaseAuth.instance.authStateChanges(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Scaffold(body: Center(child: CircularProgressIndicator()));
        }
        final user = snapshot.data;
        if (user != null) return childBuilder(context, user);
        return Scaffold(
          body: Center(
            child: Padding(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.directions_car_filled_rounded, size: 64, color: Color(0xFF155EEF)),
                  const SizedBox(height: 18),
                  Text(GoVehicleStrings(languageCode).text('welcome'), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  Text(GoVehicleStrings(languageCode).text('login_help'), textAlign: TextAlign.center),
                  const SizedBox(height: 24),
                  _LanguageMenu(languageCode: languageCode, onChanged: onLanguageChanged),
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    onPressed: () => _signIn(context),
                    icon: const Icon(Icons.login),
                    label: Text(GoVehicleStrings(languageCode).text('login')),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.role, required this.title, this.user, this.onLanguageChanged});
  final String role;
  final String title;
  final User? user;
  final ValueChanged<String>? onLanguageChanged;

  void _open(BuildContext context, String service) {
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => BookingScreen(goods: service == 'Goods transport', onLanguageChanged: onLanguageChanged),
    ));
  }

  Future<void> _openEmergencyHelp(BuildContext context) async {
    final currentUser = user;
    if (currentUser == null || currentUser.email == null) return;
    final nameController = TextEditingController();
    final phoneController = TextEditingController();
    var submitting = false;
    try {
      await showDialog<void>(
        context: context,
        builder: (dialogContext) => StatefulBuilder(
          builder: (dialogContext, setDialogState) => AlertDialog(
            title: const Text('SOS – आपत्कालीन मदत'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('तुमचा आपत्कालीन संपर्क भरा. SOS अलर्ट GoVehicle Admin कडे जाईल. तातडीच्या धोक्यात स्थानिक आपत्कालीन सेवेशी थेट संपर्क करा.'),
                const SizedBox(height: 12),
                TextField(
                  controller: nameController,
                  textCapitalization: TextCapitalization.words,
                  decoration: const InputDecoration(labelText: 'आपत्कालीन संपर्काचे नाव'),
                ),
                TextField(
                  controller: phoneController,
                  keyboardType: TextInputType.phone,
                  maxLength: 10,
                  decoration: const InputDecoration(labelText: 'मोबाईल नंबर (10 अंक)'),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: submitting ? null : () => Navigator.pop(dialogContext),
                child: const Text('रद्द करा'),
              ),
              FilledButton(
                onPressed: submitting ? null : () async {
                  final contactName = nameController.text.trim();
                  final contactPhone = phoneController.text.trim();
                  if (contactName.isEmpty || !RegExp(r'^[0-9]{10}
  Widget build(BuildContext context) {
    final isDriver = role == 'driver';
    final isAdmin = role == 'admin';
    return Scaffold(
      appBar: AppBar(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          if (onLanguageChanged != null) _LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: onLanguageChanged!),
          if (user != null && !isAdmin) IconButton(
            tooltip: 'SOS / आपत्कालीन मदत',
            onPressed: () => _openEmergencyHelp(context),
            icon: const Icon(Icons.sos_rounded, color: Colors.red),
          ),
          IconButton(onPressed: () {}, icon: const Icon(Icons.notifications_none_rounded)),
          if (user != null) IconButton(
            tooltip: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('logout'),
            onPressed: () async {
              await driverLocationService.stop();
              await FirebaseAuth.instance.signOut();
              await GoogleSignIn().signOut();
            },
            icon: const Icon(Icons.logout_rounded),
          ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
          children: [
            Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(24),
                image: DecorationImage(
                  image: NetworkImage(
                    isAdmin
                        ? 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1200&q=85'
                        : isDriver
                            ? 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?w=1200&q=85'
                            : 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=1200&q=85',
                  ),
                  fit: BoxFit.cover,
                  onError: (_, __) {},
                ),
                gradient: const LinearGradient(
                  colors: [Color(0xDD102A56), Color(0xAA155EEF), Color(0x55155EEF)],
                  begin: Alignment.centerLeft,
                  end: Alignment.centerRight,
                ),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(isAdmin ? 'Platform overview' : isDriver ? 'Your next trip starts here' : GoVehicleStrings(Localizations.localeOf(context).languageCode).text('home_prompt'),
                    style: const TextStyle(color: Colors.white70, fontSize: 14)),
                const SizedBox(height: 8),
                Text(isAdmin ? 'Manage GoVehicle' : isDriver ? 'Drive. Earn. Grow.' : GoVehicleStrings(Localizations.localeOf(context).languageCode).text('home_tagline'),
                    style: const TextStyle(color: Colors.white, fontSize: 25, height: 1.15, fontWeight: FontWeight.w800)),
                const SizedBox(height: 18),
                Text(isAdmin ? 'Bookings • Partners • Payments' : isDriver ? 'Passenger rides • Goods • Outstation' : GoVehicleStrings(Localizations.localeOf(context).languageCode).text('home_services'),
                    style: const TextStyle(color: Colors.white, fontSize: 13)),
              ]),
            ),
            const SizedBox(height: 18),
            if (!isDriver && !isAdmin) SizedBox(
              height: 126,
              child: ListView(
                scrollDirection: Axis.horizontal,
                children: const [
                  _HomeImageTile(
                    title: 'Passenger rides',
                    subtitle: 'Comfortable city travel',
                    imageUrl: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?w=700&q=80',
                  ),
                  SizedBox(width: 12),
                  _HomeImageTile(
                    title: 'Goods transport',
                    subtitle: 'Move goods with ease',
                    imageUrl: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?w=700&q=80',
                  ),
                  SizedBox(width: 12),
                  _HomeImageTile(
                    title: 'Outstation trips',
                    subtitle: 'Plan your next journey',
                    imageUrl: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=700&q=80',
                  ),
                ],
              ),
            ),
            const SizedBox(height: 22),
            Text(isAdmin ? 'Admin tools' : isDriver ? 'Partner services' : GoVehicleStrings(Localizations.localeOf(context).languageCode).text('choose_service'),
                style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            if (!isDriver && !isAdmin) ...[
              _ServiceTile(icon: Icons.directions_car_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('passenger_ride'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('passenger_subtitle'), onTap: () => _open(context, 'Passenger ride')),
              _ServiceTile(icon: Icons.local_shipping_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_transport'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_subtitle'), onTap: () => _open(context, 'Goods transport')),
              _ServiceTile(icon: Icons.route_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('outstation'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('outstation_subtitle'), onTap: () => _open(context, 'Passenger ride')),
            ] else if (isDriver) ...[
              _ServiceTile(icon: Icons.assignment_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('available_bookings'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('view_accept_requests'), onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DriverBookingsScreen(user: user!, onLanguageChanged: onLanguageChanged)))),
              _ServiceTile(icon: Icons.navigation_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('live_trip_navigation'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('manage_partner_profile')),
              _ServiceTile(icon: Icons.account_balance_wallet_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('earnings_reports'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('track_trips_settlements')),
              _ServiceTile(icon: Icons.verified_user_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('vehicle_documents'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('manage_partner_profile')),
              _ServiceTile(icon: Icons.local_shipping_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('register_goods_vehicle'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_vehicle_intro'), onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => GoodsVehicleRegistrationScreen(user: user!, onLanguageChanged: onLanguageChanged)))),
            ] else ...[
              _ServiceTile(icon: Icons.dashboard_rounded, title: 'Dashboard & bookings', subtitle: 'View platform bookings and status', onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AdminDashboardScreen(user: user!, onLanguageChanged: onLanguageChanged)))),
              _ServiceTile(icon: Icons.people_alt_rounded, title: 'Driver approvals', subtitle: 'Review and approve partner applications', onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AdminDashboardScreen(user: user!, initialTab: 1, onLanguageChanged: onLanguageChanged)))),
              _ServiceTile(icon: Icons.payments_rounded, title: 'Fare rate settings', subtitle: 'Admin कडून वाहननिहाय भाडेदर बदला', onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AdminDashboardScreen(user: user!, initialTab: 3, onLanguageChanged: onLanguageChanged)))),
              const _ServiceTile(icon: Icons.analytics_rounded, title: 'Reports', subtitle: 'Daily operational summaries — next phase'),
            ],
            const SizedBox(height: 18),
            const Text('GoVehicle • Maharashtra', style: TextStyle(color: Color(0xFF667085), fontSize: 12)),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: 0,
        onDestinationSelected: (index) {
          final currentUser = user;
          if (index == 1 && role == 'customer' && currentUser != null) {
            Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => MyBookingsScreen(user: currentUser, onLanguageChanged: onLanguageChanged)));
          } else if (index == 1 && role == 'customer') {
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('बुकिंग पाहण्यासाठी Google Login करा.')));
          }
        },
        destinations: [
          NavigationDestination(icon: const Icon(Icons.home_rounded), label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('home')),
          NavigationDestination(icon: const Icon(Icons.receipt_long_rounded), label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('bookings')),
          NavigationDestination(icon: const Icon(Icons.account_balance_wallet_rounded), label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('wallet')),
          NavigationDestination(icon: const Icon(Icons.person_outline_rounded), label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('profile')),
        ],
      ),
    );
  }
}

class _HomeImageTile extends StatelessWidget {
  const _HomeImageTile({
    required this.title,
    required this.subtitle,
    required this.imageUrl,
  });

  final String title;
  final String subtitle;
  final String imageUrl;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(18),
      child: SizedBox(
        width: 218,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Image.network(
              imageUrl,
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => Container(
                color: const Color(0xFFE6ECF5),
                child: const Icon(Icons.photo_outlined, size: 36, color: Color(0xFF667085)),
              ),
            ),
            DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [Colors.black.withValues(alpha: 0.72), Colors.transparent],
                  begin: Alignment.bottomCenter,
                  end: Alignment.topCenter,
                ),
              ),
            ),
            Positioned(
              left: 14,
              right: 12,
              bottom: 12,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 15)),
                  const SizedBox(height: 3),
                  Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Colors.white, fontSize: 11)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class BookingScreen extends StatefulWidget {
  const BookingScreen({super.key, required this.goods, this.onLanguageChanged});
  final bool goods;
  final ValueChanged<String>? onLanguageChanged;

  @override
  State<BookingScreen> createState() => _BookingScreenState();
}


class _BookingScreenState extends State<BookingScreen> {
  final pickup = TextEditingController();
  final drop = TextEditingController();
  final category = TextEditingController();
  final weight = TextEditingController();
  final dimensions = TextEditingController();
  final distanceKm = TextEditingController();
  String vehicle = 'Hatchback';
  String? selectedGoodsVehicleId;
  String? _selectedGoodsVehicleType;
  bool loadingHelp = false;
  bool unloadingHelp = false;
  BookingOptions _bookingOptions = BookingOptions.localNow();
  bool saving = false;
  bool _routing = false;
  LatLng? _pickupPoint;
  LatLng? _dropPoint;
  RouteResult? _route;
  FareQuote? _fareQuote;
  double? _quotedDistanceKm;
  bool _quoting = false;

  @override
  void initState() {
    super.initState();
    if (widget.goods) vehicle = 'Pickup';
  }

  @override
  void dispose() {
    pickup.dispose();
    drop.dispose();
    category.dispose();
    weight.dispose();
    dimensions.dispose();
    distanceKm.dispose();
    super.dispose();
  }

  Future<void> _previewRoute() async {
    if (pickup.text.trim().isEmpty || drop.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('आधी Pickup आणि Drop ठिकाण भरा.')),
      );
      return;
    }
    setState(() => _routing = true);
    final service = MapRoutingService();
    try {
      final pickupPoint = await service.geocode(pickup.text);
      final dropPoint = await service.geocode(drop.text);
      final route = await service.getDrivingRoute(pickup: pickupPoint, drop: dropPoint);
      if (!mounted) return;
      setState(() {
        _pickupPoint = pickupPoint;
        _dropPoint = dropPoint;
        _route = route;
        _fareQuote = null;
        _quotedDistanceKm = null;
        distanceKm.text = route.distanceKm.toStringAsFixed(1);
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('रस्त्याचे अंतर ${route.distanceKm.toStringAsFixed(1)} km • अंदाजे ${route.durationMinutes.round()} मिनिटे')),
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('मार्ग सापडला नाही. अंतर स्वतः भरू शकता. $error')),
        );
      }
    } finally {
      service.dispose();
      if (mounted) setState(() => _routing = false);
    }
  }

  String _fareBreakdownLabel(String key) => switch (key) {
    'baseFare' => 'मूळ भाडे',
    'distanceFare' => 'अंतरानुसार भाडे',
    'minimumFareAdjustment' => 'किमान भाडे समायोजन',
    'scheduledFee' => 'Scheduled शुल्क',
    'loadingFee' => 'माल चढवण्याचे शुल्क',
    'unloadingFee' => 'माल उतरवण्याचे शुल्क',
    'waitingFee' => 'प्रतीक्षा शुल्क',
    _ => key,
  };

  Future<void> _calculateFareQuote() async {
    final distance = double.tryParse(distanceKm.text.trim());
    if (pickup.text.trim().isEmpty || drop.text.trim().isEmpty ||
        distance == null || distance <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('भाडे मोजण्यासाठी Pickup, Drop आणि वैध अंतर भरा.')),
      );
      return;
    }
    if (FirebaseAuth.instance.currentUser == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('भाडे मोजण्यासाठी Google Login करा.')),
      );
      return;
    }
    setState(() {
      _quoting = true;
      _fareQuote = null;
      _quotedDistanceKm = null;
    });
    try {
      final quote = await PaymentApi().getFareQuote(
        serviceType: widget.goods ? 'goods' : 'ride',
        vehicle: widget.goods ? (_selectedGoodsVehicleType ?? vehicle) : vehicle,
        distanceKm: distance,
        tripType: _bookingOptions.tripType == TripType.outstation ? 'outstation' : 'local',
        bookingMode: _bookingOptions.bookingMode == BookingMode.scheduled ? 'scheduled' : 'now',
        tripPlan: switch (_bookingOptions.tripPlan) {
          TripPlan.oneWay => 'one_way',
          TripPlan.roundTrip => 'round_trip',
          TripPlan.multiCity => 'multi_city',
        },
        goodsDetails: {
          'loadingHelp': loadingHelp,
          'unloadingHelp': unloadingHelp,
        },
      );
      if (mounted) {
        setState(() {
          _fareQuote = quote;
          _quotedDistanceKm = distance;
        });
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('भाडे मोजता आले नाही: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _quoting = false);
    }
  }

  Future<void> _submit() async {
    if (pickup.text.trim().isEmpty || drop.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Pickup आणि Drop ठिकाण भरा.')));
      return;
    }
    final distance = double.tryParse(distanceKm.text.trim());
    if (distance == null || distance <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('प्रवासाचे अंदाजे अंतर (km) योग्य भरा.')));
      return;
    }
    if (_fareQuote == null || _quotedDistanceKm != distance) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('बुकिंग करण्यापूर्वी सर्व्हरवरून भाडे मोजा.')),
      );
      return;
    }
    final optionsError = _bookingOptions.validationError(now: DateTime.now());
    if (optionsError != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(optionsError)));
      return;
    }
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('बुकिंगसाठी Google Login आवश्यक आहे.')));
      return;
    }
    if (widget.goods) {
      final weightKg = double.tryParse(weight.text.trim());
      if (selectedGoodsVehicleId == null || category.text.trim().isEmpty || weightKg == null || weightKg <= 0) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('मालाचा प्रकार, वैध वजन आणि उपलब्ध वाहन निवडा.')));
        return;
      }
    }
    setState(() => saving = true);
    try {
      late final String bookingId;
      if (widget.goods) {
        bookingId = await PassengerBookingRepository().createGoodsBooking(
          user: user,
          pickup: pickup.text,
          drop: drop.text,
          distanceKm: distance,
          goodsVehicleId: selectedGoodsVehicleId!,
          category: category.text,
          weightKg: double.parse(weight.text.trim()),
          dimensions: dimensions.text,
          loadingHelp: loadingHelp,
          unloadingHelp: unloadingHelp,
          bookingOptions: _bookingOptions,
        );
      } else {
        bookingId = await PassengerBookingRepository().createBooking(
          user: user,
          pickup: pickup.text,
          drop: drop.text,
          vehicle: vehicle,
          distanceKm: distance,
          bookingOptions: _bookingOptions,
        );
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('बुकिंग क्रमांक: $bookingId सेव्ह झाला. पेमेंटसाठी My Bookings मध्ये Pay now निवडा.')));
      Navigator.of(context).pushReplacement(MaterialPageRoute<void>(builder: (_) => MyBookingsScreen(user: user)));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('बुकिंग सेव्ह झाली नाही: $e')));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Widget _goodsVehicleSelector() => StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
    stream: FirebaseFirestore.instance.collection('goodsVehicles')
      .where('approvalStatus', isEqualTo: 'approved')
      .where('availability', isEqualTo: 'online').snapshots(),
    builder: (context, snapshot) {
      if (snapshot.hasError) return Text('वाहने लोड झाली नाहीत: ${snapshot.error}');
      if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
      final vehicles = snapshot.data!.docs.where((doc) =>
        ((doc.data()['capacityKg'] as num?)?.toDouble() ?? 0) >= (double.tryParse(weight.text) ?? 0)).toList();
      if (vehicles.isEmpty) return const Text('या वजनासाठी मंजूर Online मालवाहू वाहन उपलब्ध नाही.');
      if (selectedGoodsVehicleId != null && !vehicles.any((v) => v.id == selectedGoodsVehicleId)) {
        selectedGoodsVehicleId = null;
        _selectedGoodsVehicleType = null;
      }
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('available_approved_vehicles'), style: const TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        for (final doc in vehicles)
          Card(
            child: RadioListTile<String>(
              value: doc.id,
              groupValue: selectedGoodsVehicleId,
              onChanged: (value) => setState(() { selectedGoodsVehicleId = value; _selectedGoodsVehicleType = doc.data()['vehicleType'] as String?; _fareQuote = null; _quotedDistanceKm = null; }),
              title: Text('${doc.data()['vehicleType']} • ${doc.data()['registration']}'),
              subtitle: Text('क्षमता: ${doc.data()['capacityKg']} kg'),
            ),
          ),
      ]);
    },
  );

  @override
  Widget build(BuildContext context) {
    final goods = widget.goods;
    return Scaffold(
      appBar: AppBar(
        title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(goods ? 'book_goods' : 'book_ride')),
        actions: widget.onLanguageChanged == null ? [] : [
          _LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: widget.onLanguageChanged!),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(goods ? 'goods_intro' : 'booking_intro'),
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
          const SizedBox(height: 16),
          BookingOptionsPanel(onChanged: (options) => setState(() { _bookingOptions = options; _fareQuote = null; _quotedDistanceKm = null; })),
          const SizedBox(height: 16),
          _LocationField(controller: pickup, label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('pickup_location'), icon: Icons.my_location_rounded, onChanged: (_) => setState(() { _route = null; _pickupPoint = null; _dropPoint = null; _fareQuote = null; _quotedDistanceKm = null; })),
          const SizedBox(height: 12),
          _LocationField(controller: drop, label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('drop_location'), icon: Icons.location_on_outlined, onChanged: (_) => setState(() { _route = null; _pickupPoint = null; _dropPoint = null; _fareQuote = null; _quotedDistanceKm = null; })),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: _routing ? null : _previewRoute,
            icon: _routing
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.route_rounded),
            label: Text(_routing ? 'रस्ता शोधत आहे...' : 'नकाशावर मार्ग व अंतर शोधा'),
          ),
          if (_route != null && _pickupPoint != null && _dropPoint != null) ...[
            const SizedBox(height: 12),
            BookingMap(
              pickup: _pickupPoint!,
              drop: _dropPoint!,
              routeGeometry: _route!.geometry,
            ),
            const SizedBox(height: 8),
            Text(
              'रस्त्याचे अंतर: ${_route!.distanceKm.toStringAsFixed(1)} km • अंदाजे वेळ: ${_route!.durationMinutes.round()} मिनिटे',
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ],
          const SizedBox(height: 12),
          TextField(
            controller: distanceKm,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: InputDecoration(
              labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('distance'),
              hintText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('distance_hint'),
              prefixIcon: Icon(Icons.straighten_rounded),
              border: const OutlineInputBorder(),
              filled: true,
              fillColor: Colors.white,
            ),
            onChanged: (_) => setState(() { _route = null; _pickupPoint = null; _dropPoint = null; _fareQuote = null; _quotedDistanceKm = null; }),
          ),
          const SizedBox(height: 10),
          FilledButton.tonalIcon(
            onPressed: _quoting ? null : _calculateFareQuote,
            icon: _quoting
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.calculate_outlined),
            label: Text(_quoting ? 'भाडे मोजत आहे...' : 'अंदाजे भाडे मोजा'),
          ),
          if (_fareQuote != null) Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('अंदाजे भाडे', style: TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text('₹${_fareQuote!.totalFare}', style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w900)),
                  Text('अंतर: ${_fareQuote!.distanceKm.toStringAsFixed(1)} km • बिलिंग अंतर: ${_fareQuote!.billableDistanceKm.toStringAsFixed(1)} km'),
                  const Divider(),
                  for (final entry in _fareQuote!.breakdown.entries)
                    if (entry.value is num && (entry.value as num) > 0)
                      Text('${_fareBreakdownLabel(entry.key)}: ₹${(entry.value as num).round()}'),
                  Text('भाडे दर आवृत्ती: ${_fareQuote!.settingsVersion}', style: const TextStyle(fontSize: 11, color: Color(0xFF667085))),
                ],
              ),
            ),
          ),
          const SizedBox(height: 20),
          if (goods) ...[
            TextField(controller: category, decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_category'), hintText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_category_hint'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
            const SizedBox(height: 12),
            TextField(controller: weight, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_weight'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white), onChanged: (_) => setState(() { selectedGoodsVehicleId = null; _selectedGoodsVehicleType = null; _fareQuote = null; _quotedDistanceKm = null; })),
            const SizedBox(height: 12),
            TextField(controller: dimensions, decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_dimensions'), hintText: 'e.g. 2m x 1m', border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
            CheckboxListTile(contentPadding: EdgeInsets.zero, title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('loading_help')), value: loadingHelp, onChanged: (v) => setState(() { loadingHelp = v ?? false; _fareQuote = null; _quotedDistanceKm = null; })),
            CheckboxListTile(contentPadding: EdgeInsets.zero, title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('unloading_help')), value: unloadingHelp, onChanged: (v) => setState(() { unloadingHelp = v ?? false; _fareQuote = null; _quotedDistanceKm = null; })),
            const SizedBox(height: 12),
            _goodsVehicleSelector(),
          ] else ...[
            Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('choose_vehicle'), style: const TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              value: vehicle,
              decoration: const InputDecoration(border: OutlineInputBorder(), filled: true, fillColor: Colors.white),
              items: ['Auto', 'Hatchback', 'Sedan', 'SUV', 'Premium'].map((v) => DropdownMenuItem(value: v, child: Text(v))).toList(),
              onChanged: (v) => setState(() { vehicle = v ?? vehicle; _fareQuote = null; _quotedDistanceKm = null; }),
            ),
          ],
          const SizedBox(height: 20),
          SizedBox(
            height: 52,
            child: FilledButton(
              onPressed: saving ? null : _submit,
              child: saving ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                : Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('continue'), style: const TextStyle(fontWeight: FontWeight.w700)),
            ),
          ),
          const SizedBox(height: 12),
          const Text('भाडे व वाहन उपलब्धता निश्चित झाल्यानंतरच Payment सुरू होईल.',
            style: TextStyle(color: Color(0xFF667085), fontSize: 12)),
        ],
      ),
    );
  }
}

class DriverBookingsScreen extends StatelessWidget {
  const DriverBookingsScreen({super.key, required this.user, this.onLanguageChanged});
  final User user;
  final ValueChanged<String>? onLanguageChanged;

  @override
  Widget build(BuildContext context) {
    final repository = DriverBookingRepository();
    return Scaffold(
      appBar: AppBar(
        title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('driver_partner')),
        actions: onLanguageChanged == null ? [] : [_LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: onLanguageChanged!)],
      ),
      body: StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
        stream: repository.watchDriverProfile(user.uid),
        builder: (context, profileSnapshot) {
          if (profileSnapshot.hasError) {
            return Center(child: Text('Driver प्रोफाइल लोड झाली नाही: ${profileSnapshot.error}'));
          }
          if (!profileSnapshot.hasData) return const Center(child: CircularProgressIndicator());
          final profile = profileSnapshot.data!.data();
          if (profile == null || profile['role'] != 'driver' || profile['driverApproved'] != true) {
            return const Center(child: Padding(
              padding: EdgeInsets.all(24),
              child: Text('तुमचे Driver खाते Admin कडून मंजूर झाल्यानंतरच बुकिंग स्वीकारता येतील.', textAlign: TextAlign.center),
            ));
          }
          final online = profile['isOnline'] == true;
          return Column(
            children: [
              SwitchListTile(
                title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(online ? 'online_now' : 'offline_now')),
                subtitle: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(online ? 'new_passenger_bookings' : 'go_online_to_view')),
                value: online,
                onChanged: (value) async {
                  try {
                    await repository.setOnline(uid: user.uid, online: value);
                  } catch (e) {
                    if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(content: Text('स्थिती बदलता आली नाही: $e')),
                    );
                  }
                },
              ),
              const Divider(height: 1),
              if (!online)
                Expanded(child: Center(child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('switch_online'))))
              else
                Expanded(child: DefaultTabController(
                  length: 3,
                  child: Column(
                    children: [
                      TabBar(tabs: [
                        Tab(text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('passenger')),
                        Tab(text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods')),
                        Tab(text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('my_trips')),
                      ]),
                      Expanded(child: TabBarView(children: [
                        _DriverBookingList(user: user, stream: repository.watchAvailableRideBookings(), available: true),
                        _DriverBookingList(user: user, stream: repository.watchAvailableGoodsBookings(user.uid), available: true),
                        _DriverBookingList(user: user, stream: repository.watchMyTrips(user.uid), available: false),
                      ])),
                    ],
                  ),
                )),
            ],
          );
        },
      ),
    );
  }
}

class _DriverBookingList extends StatelessWidget {
  const _DriverBookingList({required this.user, required this.stream, required this.available});
  final User user;
  final Stream<QuerySnapshot<Map<String, dynamic>>> stream;
  final bool available;

  @override
  Widget build(BuildContext context) => StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
    stream: stream,
    builder: (context, snapshot) {
      if (snapshot.hasError) return Center(child: Padding(
        padding: const EdgeInsets.all(20),
        child: Text('बुकिंग लोड झाल्या नाहीत: ${snapshot.error}', textAlign: TextAlign.center),
      ));
      if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
      final docs = snapshot.data!.docs;
      if (!available) {
        final activeTrips = docs.where((doc) {
          final data = doc.data();
          return data['status'] == 'started' && data['assignedDriverId'] == user.uid;
        }).toList();
        if (activeTrips.isNotEmpty && !driverLocationService.isTracking) {
          final activeTrip = activeTrips.first;
          WidgetsBinding.instance.addPostFrameCallback((_) async {
            if (!context.mounted || driverLocationService.isTracking) return;
            try {
              await driverLocationService.startForBooking(
                bookingId: activeTrip.id,
                driverUid: user.uid,
              );
            } catch (error) {
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('Live Location सुरू झाले नाही: $error')),
                );
              }
            }
          });
        } else if (activeTrips.isEmpty && driverLocationService.isTracking) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            driverLocationService.stop();
          });
        }
      }
      if (docs.isEmpty) return Center(child: Text(
        GoVehicleStrings(Localizations.localeOf(context).languageCode).text(available ? 'no_new_bookings' : 'no_accepted_bookings'),
      ));
      return ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: docs.length,
        itemBuilder: (context, index) {
          final doc = docs[index];
          final booking = doc.data();
          final status = (booking['status'] ?? 'pending').toString();
          return Card(
            margin: const EdgeInsets.only(bottom: 12),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${booking['pickup'] ?? ''} → ${booking['drop'] ?? ''}',
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
                const SizedBox(height: 6),
                Text('${booking['vehicle'] ?? 'Vehicle'} · ${booking['date'] ?? ''} · ${booking['time'] ?? ''}'),
                const SizedBox(height: 8),
                Row(children: [
                  Chip(label: Text(status.toUpperCase())),
                  const Spacer(),
                  if (available)
                    FilledButton(
                      onPressed: () async {
                        try {
                          await DriverBookingRepository().acceptRideBooking(bookingId: doc.id, driver: user);
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('बुकिंग स्वीकारली. ती My Trips मध्ये दिसेल.')),
                          );
                        } catch (e) {
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('बुकिंग स्वीकारता आली नाही: $e')),
                          );
                        }
                      },
                      child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('accept')),
                    )
                  else if (status == 'accepted' && booking['customerStartDecision'] == 'confirmed')
                    FilledButton(
                      onPressed: () async {
                        try {
                          await DriverBookingRepository().startTrip(bookingId: doc.id);
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('ग्राहकाच्या पुष्टीनंतर Trip सुरू झाली.')),
                          );
                        } catch (e) {
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Trip सुरू करता आली नाही: $e')),
                          );
                        }
                      },
                      child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('start_trip')),
                    )
                  else if (status == 'accepted' && booking['customerStartDecision'] != 'pending')
                    FilledButton.tonal(
                      onPressed: () async {
                        try {
                          await DriverBookingRepository().requestTripStart(bookingId: doc.id, driver: user);
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Trip सुरू करण्याची विनंती ग्राहकाकडे पाठवली.')),
                          );
                        } catch (e) {
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('विनंती पाठवता आली नाही: $e')),
                          );
                        }
                      },
                      child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('request_start')),
                    )
                  else if (status == 'accepted')
                    const Text('ग्राहकाच्या Trip Start पुष्टीची वाट पाहत आहात.')
                  else if (status == 'started' && booking['serviceType'] == 'goods' && booking['deliveryStatus'] != 'awaiting_customer_confirmation')
                    FilledButton(
                      onPressed: () async {
                        try {
                          await DriverBookingRepository().markGoodsDelivered(bookingId: doc.id, driver: user);
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('माल पोहोचल्याची पुष्टी ग्राहकाकडे पाठवली.')),
                          );
                        } catch (e) {
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('स्थिती बदलता आली नाही: $e')));
                        }
                      },
                      child: const Text('Mark delivered'),
                    )
                  else if (status == 'started' && booking['serviceType'] != 'goods')
                    FilledButton(
                      onPressed: () async {
                        try {
                          await DriverBookingRepository().completeTrip(bookingId: doc.id);
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Trip पूर्ण झाली.')),
                          );
                        } catch (e) {
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Trip पूर्ण करता आली नाही: $e')),
                          );
                        }
                      },
                      child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('complete_trip')),
                    )
                  else if (status == 'started' && booking['serviceType'] == 'goods')
                    const Text('ग्राहकाकडून माल मिळाल्याची पुष्टी अपेक्षित आहे.'),
                ]),
              ]),
            ),
          );
        },
      );
    },
  );
}


class MyBookingsScreen extends StatelessWidget {
  const MyBookingsScreen({super.key, required this.user, this.onLanguageChanged});
  final User user;
  final ValueChanged<String>? onLanguageChanged;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('my_bookings')),
        actions: onLanguageChanged == null ? [] : [_LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: onLanguageChanged!)],
      ),
      body: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: PassengerBookingRepository().watchMyBookings(user.uid),
        builder: (context, snapshot) {
          if (snapshot.hasError) return Center(child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text('बुकिंग लोड झाल्या नाहीत: ${snapshot.error}', textAlign: TextAlign.center),
          ));
          if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
          final docs = [...snapshot.data!.docs];
          docs.sort((a, b) {
            final at = a.data()['createdAt'];
            final bt = b.data()['createdAt'];
            final aTime = at is Timestamp ? at.millisecondsSinceEpoch : 0;
            final bTime = bt is Timestamp ? bt.millisecondsSinceEpoch : 0;
            return bTime.compareTo(aTime);
          });
          if (docs.isEmpty) return Center(child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('no_bookings')));
          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: docs.length,
            itemBuilder: (context, index) {
              final doc = docs[index];
              final booking = doc.data();
              final status = (booking['status'] ?? 'pending').toString();
              final decision = booking['customerStartDecision']?.toString();
              final requestId = booking['startRequestId']?.toString();
              final waitingForCustomer = status == 'accepted' && decision == 'pending' && requestId != null;
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const CircleAvatar(child: Icon(Icons.directions_car_rounded)),
                      title: Text('${booking['pickup'] ?? ''} → ${booking['drop'] ?? ''}',
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('${booking['vehicle'] ?? ''} · ${booking['date'] ?? ''} ${booking['time'] ?? ''}\\n${GoVehicleStrings(Localizations.localeOf(context).languageCode).text('payment')}: ${booking['paymentStatus'] ?? 'unpaid'}'),
                      isThreeLine: true,
                      trailing: Chip(label: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(status))),
                    ),
                    if (status == 'started') ...[
                      const SizedBox(height: 8),
                      Builder(builder: (context) {
                        final rawLocation = booking['driverLocation'];
                        final lat = rawLocation is Map ? (rawLocation['lat'] as num?)?.toDouble() : null;
                        final lng = rawLocation is Map ? (rawLocation['lng'] as num?)?.toDouble() : null;
                        final rawUpdatedAt = booking['driverLocationUpdatedAt'];
                        final updatedAt = rawUpdatedAt is Timestamp ? rawUpdatedAt.toDate() : null;
                        final point = lat != null && lng != null
                            ? LatLng(lat, lng)
                            : null;
                        return LiveTripTrackingCard(
                          driverLocation: point,
                          updatedAt: updatedAt,
                        );
                      }),
                    ],
                    if (status == 'pending' && booking['paymentRequired'] == true && booking['paymentStatus'] != 'paid')
                      Align(alignment: Alignment.centerRight, child: PayForBookingButton(user: user, bookingId: doc.id)),
                    if (waitingForCustomer)
                      Wrap(spacing: 8, children: [
                        FilledButton(
                          onPressed: () async {
                            try {
                              await PassengerBookingRepository().respondToTripStart(bookingId: doc.id, requestId: requestId!, confirm: true);
                            } catch (e) {
                              if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('पुष्टी करता आली नाही: $e')));
                            }
                          },
                          child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('start_trip')),
                        ),
                        OutlinedButton(
                          onPressed: () async {
                            try {
                              await PassengerBookingRepository().respondToTripStart(bookingId: doc.id, requestId: requestId!, confirm: false);
                            } catch (e) {
                              if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('नकार देता आला नाही: $e')));
                            }
                          },
                          child: const Text('Decline'),
                        ),
                      ]),
                    if (booking['serviceType'] == 'goods' && status == 'started' && booking['deliveryStatus'] == 'awaiting_customer_confirmation')
                      FilledButton(
                        onPressed: () async {
                          try {
                            await PassengerBookingRepository().confirmGoodsDelivery(bookingId: doc.id);
                            if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('माल मिळाल्याची पुष्टी झाली. बुकिंग पूर्ण.')));
                          } catch (e) {
                            if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('पुष्टी करता आली नाही: $e')));
                          }
                        },
                        child: const Text('Confirm goods received'),
                      ),
                    if (status == 'accepted' && decision == 'confirmed')
                      const Text('ग्राहकाने Trip Start मंजूर केले. Driver सुरू करत आहे.', style: TextStyle(color: Color(0xFF1570EF))),
                    if (status == 'accepted' && decision == 'pending')
                      const Text('Driver ने Trip Start विनंती पाठवली आहे. कृपया पुष्टी करा.'),
                  ]),
                ),
              );
            },
          );
        },
      ),
    );
  }
}

class _LocationField extends StatelessWidget {
  const _LocationField({required this.controller, required this.label, required this.icon, this.onChanged});
  final TextEditingController controller;
  final String label;
  final IconData icon;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) => TextField(
    controller: controller,
    onChanged: onChanged,
    decoration: InputDecoration(
      labelText: label,
      prefixIcon: Icon(icon),
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
    ),
  );
}


class AdminDashboardScreen extends StatelessWidget {
  const AdminDashboardScreen({super.key, required this.user, this.initialTab = 0, this.onLanguageChanged});
  final User user;
  final int initialTab;
  final ValueChanged<String>? onLanguageChanged;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 4,
      initialIndex: initialTab < 0 ? 0 : (initialTab > 3 ? 3 : initialTab),
      child: Scaffold(
        appBar: AppBar(
          title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('manage_govehicle'), style: const TextStyle(fontWeight: FontWeight.w800)),
          actions: onLanguageChanged == null ? [] : [_LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: onLanguageChanged!)],
          bottom: TabBar(tabs: [
            Tab(icon: const Icon(Icons.receipt_long_rounded), text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('bookings')),
            Tab(icon: const Icon(Icons.verified_user_rounded), text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('driver_approvals')),
            Tab(icon: const Icon(Icons.local_shipping_rounded), text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_vehicles')),
            const Tab(icon: Icon(Icons.payments_rounded), text: 'भाडेदर'),
          ]),
        ),
        body: FutureBuilder<bool>(
          future: user.getIdTokenResult(true).then((token) => token.claims?['admin'] == true),
          builder: (context, claim) {
            if (claim.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (claim.data != true) {
              return Center(child: Padding(
                padding: const EdgeInsets.all(24),
                child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('admin_claim_missing'), textAlign: TextAlign.center),
              ));
            }
            return const TabBarView(children: [_AdminBookingsTab(), _DriverApprovalsTab(), _GoodsVehicleApprovalsTab(), AdminFareSettingsTab()]);
          },
        ),
      ),
    );
  }
}


class GoodsVehicleRegistrationScreen extends StatefulWidget {
  const GoodsVehicleRegistrationScreen({super.key, required this.user, this.onLanguageChanged});
  final User user;
  final ValueChanged<String>? onLanguageChanged;
  @override
  State<GoodsVehicleRegistrationScreen> createState() => _GoodsVehicleRegistrationScreenState();
}

class _GoodsVehicleRegistrationScreenState extends State<GoodsVehicleRegistrationScreen> {
  final registration = TextEditingController();
  final capacity = TextEditingController();
  String vehicleType = 'Pickup';
  bool saving = false;

  @override
  void dispose() {
    registration.dispose();
    capacity.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('register_goods_vehicle')),
      actions: widget.onLanguageChanged == null ? [] : [_LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: widget.onLanguageChanged!)],
    ),
    body: ListView(padding: const EdgeInsets.all(20), children: [
      Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_vehicle_intro'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
      const SizedBox(height: 18),
      DropdownButtonFormField<String>(
        value: vehicleType,
        decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('vehicle_type'), border: const OutlineInputBorder()),
        items: ['Pickup', 'Mini Truck', 'Truck'].map((v) => DropdownMenuItem(value: v, child: Text(v))).toList(),
        onChanged: (v) => setState(() => vehicleType = v ?? vehicleType),
      ),
      const SizedBox(height: 12),
      TextField(controller: registration, textCapitalization: TextCapitalization.characters, decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('vehicle_registration'), hintText: 'MH34AB1234', border: const OutlineInputBorder())),
      const SizedBox(height: 12),
      TextField(controller: capacity, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('load_capacity'), border: const OutlineInputBorder())),
      const SizedBox(height: 18),
      FilledButton(
        onPressed: saving ? null : () async {
          final kg = double.tryParse(capacity.text.trim());
          if (registration.text.trim().isEmpty || kg == null || kg <= 0) {
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('वैध वाहन क्रमांक आणि क्षमता भरा.')));
            return;
          }
          setState(() => saving = true);
          try {
            await DriverBookingRepository().registerGoodsVehicle(ownerUid: widget.user.uid, vehicleType: vehicleType, capacityKg: kg, registration: registration.text);
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('वाहन नोंदणी झाली. Admin मंजुरीची प्रतीक्षा करा.')));
              Navigator.pop(context);
            }
          } catch (e) {
            if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('नोंदणी अयशस्वी: $e')));
          } finally {
            if (mounted) setState(() => saving = false);
          }
        },
        child: Text(saving ? GoVehicleStrings(Localizations.localeOf(context).languageCode).text('saving') : GoVehicleStrings(Localizations.localeOf(context).languageCode).text('submit')),
      ),
      const SizedBox(height: 20),
      StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: DriverBookingRepository().watchMyGoodsVehicles(widget.user.uid),
        builder: (context, snapshot) {
          if (snapshot.hasError) return Text('नोंदणीकृत वाहने लोड झाली नाहीत: ${snapshot.error}');
          if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('my_goods_vehicles'), style: const TextStyle(fontWeight: FontWeight.w800)),
            for (final doc in snapshot.data!.docs)
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('${doc.data()['vehicleType']} • ${doc.data()['registration']}'),
                subtitle: Text('${doc.data()['capacityKg']} kg • ${(doc.data()['approvalStatus'] ?? '').toString()}'),
                value: doc.data()['availability'] == 'online',
                onChanged: doc.data()['approvalStatus'] == 'approved' ? (online) async {
                  try {
                    await DriverBookingRepository().setGoodsVehicleAvailability(vehicleId: doc.id, online: online);
                  } catch (e) {
                    if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('वाहनाची उपलब्धता बदलता आली नाही: $e')));
                  }
                } : null,
              ),
          ]);
        },
      ),
    ]),
  );
}

class _AdminBookingsTab extends StatelessWidget {
  const _AdminBookingsTab();

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance.collection('bookings').orderBy('createdAt', descending: true).limit(100).snapshots(),
      builder: (context, snapshot) {
        if (snapshot.hasError) return Center(child: Text('बुकिंग लोड झाली नाही: ${snapshot.error}'));
        if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
        final docs = snapshot.data!.docs;
        final pending = docs.where((d) => d.data()['status'] == 'pending').length;
        final active = docs.where((d) => ['accepted', 'started'].contains(d.data()['status'])).length;
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Row(children: [
              Expanded(child: _AdminMetric(title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('total_bookings'), value: '${docs.length}', icon: Icons.receipt_long_rounded)),
              const SizedBox(width: 10),
              Expanded(child: _AdminMetric(title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('pending'), value: '$pending', icon: Icons.hourglass_top_rounded)),
              const SizedBox(width: 10),
              Expanded(child: _AdminMetric(title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('active'), value: '$active', icon: Icons.route_rounded)),
            ]),
            const SizedBox(height: 16),
            for (final doc in docs)
              Card(child: ListTile(
                title: Text('${doc.data()['pickup'] ?? 'Pickup'} → ${doc.data()['drop'] ?? 'Drop'}'),
                subtitle: Text('${doc.data()['serviceType'] ?? 'ride'} • ${doc.data()['vehicle'] ?? 'Vehicle'} • ${doc.data()['status'] ?? 'unknown'} • Payment: ${doc.data()['paymentStatus'] ?? 'unpaid'}'),
                trailing: const Icon(Icons.chevron_right_rounded),
              )),
            if (docs.isEmpty) Padding(padding: const EdgeInsets.all(24), child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('no_bookings_yet'), textAlign: TextAlign.center)),
          ],
        );
      },
    );
  }
}

class _DriverApprovalsTab extends StatelessWidget {
  const _DriverApprovalsTab();

  Future<void> _review(BuildContext context, QueryDocumentSnapshot<Map<String, dynamic>> application, bool approve, String adminUid) async {
    final data = application.data();
    final uid = data['ownerUid'] as String?;
    if (uid == null || uid.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('application_uid_missing'))));
      return;
    }
    try {
      final db = FirebaseFirestore.instance;
      final batch = db.batch();
      batch.update(application.reference, {
        'status': approve ? 'approved' : 'rejected',
        'reviewedBy': adminUid,
        'reviewedAt': FieldValue.serverTimestamp(),
      });
      if (approve) {
        batch.set(db.collection('users').doc(uid), {
          'uid': uid,
          'email': data['applicantEmail'],
          'role': 'driver',
          'driverApproved': true,
          'isOnline': false,
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));
      }
      await batch.commit();
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(approve ? 'driver_application_approved' : 'driver_application_rejected'))));
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${GoVehicleStrings(Localizations.localeOf(context).languageCode).text('action_failed')}: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final adminUid = FirebaseAuth.instance.currentUser?.uid ?? '';
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance.collection('driverApplications').where('status', isEqualTo: 'pending').snapshots(),
      builder: (context, snapshot) {
        if (snapshot.hasError) return Center(child: Text('अर्ज लोड झाले नाहीत: ${snapshot.error}'));
        if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
        final docs = snapshot.data!.docs;
        if (docs.isEmpty) return Center(child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('no_driver_applications')));
        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: docs.length,
          itemBuilder: (context, index) {
            final doc = docs[index];
            final d = doc.data();
            return Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(d['name']?.toString() ?? 'Driver', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 5),
                  Text('${d['applicantEmail'] ?? ''} • ${d['phone'] ?? ''}'),
                  Text('${d['vehicleType'] ?? ''} • ${d['registration'] ?? ''} • Capacity: ${d['capacity'] ?? '-'}'),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(child: OutlinedButton(onPressed: () => _review(context, doc, false, adminUid), child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('reject')))),
                    const SizedBox(width: 10),
                    Expanded(child: FilledButton(onPressed: () => _review(context, doc, true, adminUid), child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('approve_driver')))),
                  ]),
                ]),
              ),
            );
          },
        );
      },
    );
  }
}


class _GoodsVehicleApprovalsTab extends StatelessWidget {
  const _GoodsVehicleApprovalsTab();

  @override
  Widget build(BuildContext context) {
    final adminUid = FirebaseAuth.instance.currentUser?.uid ?? '';
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance.collection('goodsVehicles').where('approvalStatus', isEqualTo: 'pending').snapshots(),
      builder: (context, snapshot) {
        if (snapshot.hasError) return Center(child: Text('मालवाहू वाहन अर्ज लोड झाले नाहीत: ${snapshot.error}'));
        if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
        final docs = snapshot.data!.docs;
        if (docs.isEmpty) return Center(child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('no_goods_vehicle_applications')));
        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: docs.length,
          itemBuilder: (context, index) {
            final doc = docs[index];
            final d = doc.data();
            Future<void> review(bool approve) async {
              try {
                await doc.reference.update({
                  'approvalStatus': approve ? 'approved' : 'rejected',
                  'reviewedBy': adminUid,
                  'reviewedAt': FieldValue.serverTimestamp(),
                });
                if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(approve ? 'goods_vehicle_approved' : 'vehicle_application_rejected'))));
              } catch (e) {
                if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('कारवाई अयशस्वी: $e')));
              }
            }
            return Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${d['vehicleType'] ?? 'Goods vehicle'} • ${d['registration'] ?? ''}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  Text('मालक UID: ${d['ownerUid'] ?? ''}'),
                  Text('क्षमता: ${d['capacityKg'] ?? '-'} kg'),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(child: OutlinedButton(onPressed: () => review(false), child: const Text('Reject'))),
                    const SizedBox(width: 10),
                    Expanded(child: FilledButton(onPressed: () => review(true), child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('approve_vehicle')))),
                  ]),
                ]),
              ),
            );
          },
        );
      },
    );
  }
}

class _AdminMetric extends StatelessWidget {
  const _AdminMetric({required this.title, required this.value, required this.icon});
  final String title;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, color: const Color(0xFF155EEF)),
        const SizedBox(height: 8),
        Text(value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
        Text(title, style: const TextStyle(fontSize: 11, color: Color(0xFF667085))),
      ]),
    ),
  );
}

class _ServiceTile extends StatelessWidget {
  const _ServiceTile({required this.icon, required this.title, required this.subtitle, this.onTap});
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Card(
    margin: const EdgeInsets.only(bottom: 10),
    child: ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      leading: Container(
        width: 48, height: 48,
        decoration: BoxDecoration(color: const Color(0xFFEAF0FF), borderRadius: BorderRadius.circular(15)),
        child: Icon(icon, color: const Color(0xFF155EEF)),
      ),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      subtitle: Text(subtitle),
      trailing: const Icon(Icons.chevron_right_rounded),
      onTap: onTap,
    ),
  );
}
).hasMatch(contactPhone)) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('नाव आणि योग्य 10 अंकी मोबाईल नंबर भरा.')),
                    );
                    return;
                  }
                  setDialogState(() => submitting = true);
                  try {
                    if (role == 'customer') {
                      final profile = FirebaseFirestore.instance.collection('customerProfiles').doc(currentUser.uid);
                      final profileSnapshot = await profile.get();
                      if (!profileSnapshot.exists) {
                        await profile.set({
                          'uid': currentUser.uid,
                          'email': currentUser.email,
                          'preferredLanguage': Localizations.localeOf(context).languageCode,
                          'createdAt': FieldValue.serverTimestamp(),
                        });
                      }
                    }
                    await FirebaseFirestore.instance.collection('sosAlerts').add({
                      'ownerUid': currentUser.uid,
                      'userRole': role == 'driver' ? 'driver' : 'customer',
                      'contactName': contactName,
                      'contactPhone': contactPhone,
                      'status': 'open',
                      'createdAt': FieldValue.serverTimestamp(),
                    });
                    if (dialogContext.mounted) Navigator.pop(dialogContext);
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('SOS अलर्ट Admin कडे पाठवला आहे.')),
                      );
                    }
                  } catch (error) {
                    setDialogState(() => submitting = false);
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(content: Text('SOS पाठवता आला नाही: $error')),
                      );
                    }
                  }
                },
                child: Text(submitting ? 'पाठवत आहे...' : 'SOS पाठवा'),
              ),
            ],
          ),
        ),
      );
    } finally {
      nameController.dispose();
      phoneController.dispose();
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDriver = role == 'driver';
    final isAdmin = role == 'admin';
    return Scaffold(
      appBar: AppBar(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          if (onLanguageChanged != null) _LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: onLanguageChanged!),
          IconButton(onPressed: () {}, icon: const Icon(Icons.notifications_none_rounded)),
          if (user != null) IconButton(
            tooltip: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('logout'),
            onPressed: () async {
              await driverLocationService.stop();
              await FirebaseAuth.instance.signOut();
              await GoogleSignIn().signOut();
            },
            icon: const Icon(Icons.logout_rounded),
          ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
          children: [
            Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(24),
                image: DecorationImage(
                  image: NetworkImage(
                    isAdmin
                        ? 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1200&q=85'
                        : isDriver
                            ? 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?w=1200&q=85'
                            : 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=1200&q=85',
                  ),
                  fit: BoxFit.cover,
                  onError: (_, __) {},
                ),
                gradient: const LinearGradient(
                  colors: [Color(0xDD102A56), Color(0xAA155EEF), Color(0x55155EEF)],
                  begin: Alignment.centerLeft,
                  end: Alignment.centerRight,
                ),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(isAdmin ? 'Platform overview' : isDriver ? 'Your next trip starts here' : GoVehicleStrings(Localizations.localeOf(context).languageCode).text('home_prompt'),
                    style: const TextStyle(color: Colors.white70, fontSize: 14)),
                const SizedBox(height: 8),
                Text(isAdmin ? 'Manage GoVehicle' : isDriver ? 'Drive. Earn. Grow.' : GoVehicleStrings(Localizations.localeOf(context).languageCode).text('home_tagline'),
                    style: const TextStyle(color: Colors.white, fontSize: 25, height: 1.15, fontWeight: FontWeight.w800)),
                const SizedBox(height: 18),
                Text(isAdmin ? 'Bookings • Partners • Payments' : isDriver ? 'Passenger rides • Goods • Outstation' : GoVehicleStrings(Localizations.localeOf(context).languageCode).text('home_services'),
                    style: const TextStyle(color: Colors.white, fontSize: 13)),
              ]),
            ),
            const SizedBox(height: 18),
            if (!isDriver && !isAdmin) SizedBox(
              height: 126,
              child: ListView(
                scrollDirection: Axis.horizontal,
                children: const [
                  _HomeImageTile(
                    title: 'Passenger rides',
                    subtitle: 'Comfortable city travel',
                    imageUrl: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?w=700&q=80',
                  ),
                  SizedBox(width: 12),
                  _HomeImageTile(
                    title: 'Goods transport',
                    subtitle: 'Move goods with ease',
                    imageUrl: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?w=700&q=80',
                  ),
                  SizedBox(width: 12),
                  _HomeImageTile(
                    title: 'Outstation trips',
                    subtitle: 'Plan your next journey',
                    imageUrl: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=700&q=80',
                  ),
                ],
              ),
            ),
            const SizedBox(height: 22),
            Text(isAdmin ? 'Admin tools' : isDriver ? 'Partner services' : GoVehicleStrings(Localizations.localeOf(context).languageCode).text('choose_service'),
                style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            if (!isDriver && !isAdmin) ...[
              _ServiceTile(icon: Icons.directions_car_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('passenger_ride'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('passenger_subtitle'), onTap: () => _open(context, 'Passenger ride')),
              _ServiceTile(icon: Icons.local_shipping_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_transport'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_subtitle'), onTap: () => _open(context, 'Goods transport')),
              _ServiceTile(icon: Icons.route_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('outstation'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('outstation_subtitle'), onTap: () => _open(context, 'Passenger ride')),
            ] else if (isDriver) ...[
              _ServiceTile(icon: Icons.assignment_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('available_bookings'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('view_accept_requests'), onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DriverBookingsScreen(user: user!, onLanguageChanged: onLanguageChanged)))),
              _ServiceTile(icon: Icons.navigation_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('live_trip_navigation'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('manage_partner_profile')),
              _ServiceTile(icon: Icons.account_balance_wallet_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('earnings_reports'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('track_trips_settlements')),
              _ServiceTile(icon: Icons.verified_user_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('vehicle_documents'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('manage_partner_profile')),
              _ServiceTile(icon: Icons.local_shipping_rounded, title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('register_goods_vehicle'), subtitle: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_vehicle_intro'), onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => GoodsVehicleRegistrationScreen(user: user!, onLanguageChanged: onLanguageChanged)))),
            ] else ...[
              _ServiceTile(icon: Icons.dashboard_rounded, title: 'Dashboard & bookings', subtitle: 'View platform bookings and status', onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AdminDashboardScreen(user: user!, onLanguageChanged: onLanguageChanged)))),
              _ServiceTile(icon: Icons.people_alt_rounded, title: 'Driver approvals', subtitle: 'Review and approve partner applications', onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AdminDashboardScreen(user: user!, initialTab: 1, onLanguageChanged: onLanguageChanged)))),
              _ServiceTile(icon: Icons.payments_rounded, title: 'Fare rate settings', subtitle: 'Admin कडून वाहननिहाय भाडेदर बदला', onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AdminDashboardScreen(user: user!, initialTab: 3, onLanguageChanged: onLanguageChanged)))),
              const _ServiceTile(icon: Icons.analytics_rounded, title: 'Reports', subtitle: 'Daily operational summaries — next phase'),
            ],
            const SizedBox(height: 18),
            const Text('GoVehicle • Maharashtra', style: TextStyle(color: Color(0xFF667085), fontSize: 12)),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: 0,
        onDestinationSelected: (index) {
          final currentUser = user;
          if (index == 1 && role == 'customer' && currentUser != null) {
            Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => MyBookingsScreen(user: currentUser, onLanguageChanged: onLanguageChanged)));
          } else if (index == 1 && role == 'customer') {
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('बुकिंग पाहण्यासाठी Google Login करा.')));
          }
        },
        destinations: [
          NavigationDestination(icon: const Icon(Icons.home_rounded), label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('home')),
          NavigationDestination(icon: const Icon(Icons.receipt_long_rounded), label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('bookings')),
          NavigationDestination(icon: const Icon(Icons.account_balance_wallet_rounded), label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('wallet')),
          NavigationDestination(icon: const Icon(Icons.person_outline_rounded), label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('profile')),
        ],
      ),
    );
  }
}

class _HomeImageTile extends StatelessWidget {
  const _HomeImageTile({
    required this.title,
    required this.subtitle,
    required this.imageUrl,
  });

  final String title;
  final String subtitle;
  final String imageUrl;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(18),
      child: SizedBox(
        width: 218,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Image.network(
              imageUrl,
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => Container(
                color: const Color(0xFFE6ECF5),
                child: const Icon(Icons.photo_outlined, size: 36, color: Color(0xFF667085)),
              ),
            ),
            DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [Colors.black.withValues(alpha: 0.72), Colors.transparent],
                  begin: Alignment.bottomCenter,
                  end: Alignment.topCenter,
                ),
              ),
            ),
            Positioned(
              left: 14,
              right: 12,
              bottom: 12,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 15)),
                  const SizedBox(height: 3),
                  Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Colors.white, fontSize: 11)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class BookingScreen extends StatefulWidget {
  const BookingScreen({super.key, required this.goods, this.onLanguageChanged});
  final bool goods;
  final ValueChanged<String>? onLanguageChanged;

  @override
  State<BookingScreen> createState() => _BookingScreenState();
}


class _BookingScreenState extends State<BookingScreen> {
  final pickup = TextEditingController();
  final drop = TextEditingController();
  final category = TextEditingController();
  final weight = TextEditingController();
  final dimensions = TextEditingController();
  final distanceKm = TextEditingController();
  String vehicle = 'Hatchback';
  String? selectedGoodsVehicleId;
  String? _selectedGoodsVehicleType;
  bool loadingHelp = false;
  bool unloadingHelp = false;
  BookingOptions _bookingOptions = BookingOptions.localNow();
  bool saving = false;
  bool _routing = false;
  LatLng? _pickupPoint;
  LatLng? _dropPoint;
  RouteResult? _route;
  FareQuote? _fareQuote;
  double? _quotedDistanceKm;
  bool _quoting = false;

  @override
  void initState() {
    super.initState();
    if (widget.goods) vehicle = 'Pickup';
  }

  @override
  void dispose() {
    pickup.dispose();
    drop.dispose();
    category.dispose();
    weight.dispose();
    dimensions.dispose();
    distanceKm.dispose();
    super.dispose();
  }

  Future<void> _previewRoute() async {
    if (pickup.text.trim().isEmpty || drop.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('आधी Pickup आणि Drop ठिकाण भरा.')),
      );
      return;
    }
    setState(() => _routing = true);
    final service = MapRoutingService();
    try {
      final pickupPoint = await service.geocode(pickup.text);
      final dropPoint = await service.geocode(drop.text);
      final route = await service.getDrivingRoute(pickup: pickupPoint, drop: dropPoint);
      if (!mounted) return;
      setState(() {
        _pickupPoint = pickupPoint;
        _dropPoint = dropPoint;
        _route = route;
        _fareQuote = null;
        _quotedDistanceKm = null;
        distanceKm.text = route.distanceKm.toStringAsFixed(1);
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('रस्त्याचे अंतर ${route.distanceKm.toStringAsFixed(1)} km • अंदाजे ${route.durationMinutes.round()} मिनिटे')),
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('मार्ग सापडला नाही. अंतर स्वतः भरू शकता. $error')),
        );
      }
    } finally {
      service.dispose();
      if (mounted) setState(() => _routing = false);
    }
  }

  String _fareBreakdownLabel(String key) => switch (key) {
    'baseFare' => 'मूळ भाडे',
    'distanceFare' => 'अंतरानुसार भाडे',
    'minimumFareAdjustment' => 'किमान भाडे समायोजन',
    'scheduledFee' => 'Scheduled शुल्क',
    'loadingFee' => 'माल चढवण्याचे शुल्क',
    'unloadingFee' => 'माल उतरवण्याचे शुल्क',
    'waitingFee' => 'प्रतीक्षा शुल्क',
    _ => key,
  };

  Future<void> _calculateFareQuote() async {
    final distance = double.tryParse(distanceKm.text.trim());
    if (pickup.text.trim().isEmpty || drop.text.trim().isEmpty ||
        distance == null || distance <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('भाडे मोजण्यासाठी Pickup, Drop आणि वैध अंतर भरा.')),
      );
      return;
    }
    if (FirebaseAuth.instance.currentUser == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('भाडे मोजण्यासाठी Google Login करा.')),
      );
      return;
    }
    setState(() {
      _quoting = true;
      _fareQuote = null;
      _quotedDistanceKm = null;
    });
    try {
      final quote = await PaymentApi().getFareQuote(
        serviceType: widget.goods ? 'goods' : 'ride',
        vehicle: widget.goods ? (_selectedGoodsVehicleType ?? vehicle) : vehicle,
        distanceKm: distance,
        tripType: _bookingOptions.tripType == TripType.outstation ? 'outstation' : 'local',
        bookingMode: _bookingOptions.bookingMode == BookingMode.scheduled ? 'scheduled' : 'now',
        tripPlan: switch (_bookingOptions.tripPlan) {
          TripPlan.oneWay => 'one_way',
          TripPlan.roundTrip => 'round_trip',
          TripPlan.multiCity => 'multi_city',
        },
        goodsDetails: {
          'loadingHelp': loadingHelp,
          'unloadingHelp': unloadingHelp,
        },
      );
      if (mounted) {
        setState(() {
          _fareQuote = quote;
          _quotedDistanceKm = distance;
        });
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('भाडे मोजता आले नाही: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _quoting = false);
    }
  }

  Future<void> _submit() async {
    if (pickup.text.trim().isEmpty || drop.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Pickup आणि Drop ठिकाण भरा.')));
      return;
    }
    final distance = double.tryParse(distanceKm.text.trim());
    if (distance == null || distance <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('प्रवासाचे अंदाजे अंतर (km) योग्य भरा.')));
      return;
    }
    if (_fareQuote == null || _quotedDistanceKm != distance) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('बुकिंग करण्यापूर्वी सर्व्हरवरून भाडे मोजा.')),
      );
      return;
    }
    final optionsError = _bookingOptions.validationError(now: DateTime.now());
    if (optionsError != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(optionsError)));
      return;
    }
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('बुकिंगसाठी Google Login आवश्यक आहे.')));
      return;
    }
    if (widget.goods) {
      final weightKg = double.tryParse(weight.text.trim());
      if (selectedGoodsVehicleId == null || category.text.trim().isEmpty || weightKg == null || weightKg <= 0) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('मालाचा प्रकार, वैध वजन आणि उपलब्ध वाहन निवडा.')));
        return;
      }
    }
    setState(() => saving = true);
    try {
      late final String bookingId;
      if (widget.goods) {
        bookingId = await PassengerBookingRepository().createGoodsBooking(
          user: user,
          pickup: pickup.text,
          drop: drop.text,
          distanceKm: distance,
          goodsVehicleId: selectedGoodsVehicleId!,
          category: category.text,
          weightKg: double.parse(weight.text.trim()),
          dimensions: dimensions.text,
          loadingHelp: loadingHelp,
          unloadingHelp: unloadingHelp,
          bookingOptions: _bookingOptions,
        );
      } else {
        bookingId = await PassengerBookingRepository().createBooking(
          user: user,
          pickup: pickup.text,
          drop: drop.text,
          vehicle: vehicle,
          distanceKm: distance,
          bookingOptions: _bookingOptions,
        );
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('बुकिंग क्रमांक: $bookingId सेव्ह झाला. पेमेंटसाठी My Bookings मध्ये Pay now निवडा.')));
      Navigator.of(context).pushReplacement(MaterialPageRoute<void>(builder: (_) => MyBookingsScreen(user: user)));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('बुकिंग सेव्ह झाली नाही: $e')));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Widget _goodsVehicleSelector() => StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
    stream: FirebaseFirestore.instance.collection('goodsVehicles')
      .where('approvalStatus', isEqualTo: 'approved')
      .where('availability', isEqualTo: 'online').snapshots(),
    builder: (context, snapshot) {
      if (snapshot.hasError) return Text('वाहने लोड झाली नाहीत: ${snapshot.error}');
      if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
      final vehicles = snapshot.data!.docs.where((doc) =>
        ((doc.data()['capacityKg'] as num?)?.toDouble() ?? 0) >= (double.tryParse(weight.text) ?? 0)).toList();
      if (vehicles.isEmpty) return const Text('या वजनासाठी मंजूर Online मालवाहू वाहन उपलब्ध नाही.');
      if (selectedGoodsVehicleId != null && !vehicles.any((v) => v.id == selectedGoodsVehicleId)) {
        selectedGoodsVehicleId = null;
        _selectedGoodsVehicleType = null;
      }
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('available_approved_vehicles'), style: const TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        for (final doc in vehicles)
          Card(
            child: RadioListTile<String>(
              value: doc.id,
              groupValue: selectedGoodsVehicleId,
              onChanged: (value) => setState(() { selectedGoodsVehicleId = value; _selectedGoodsVehicleType = doc.data()['vehicleType'] as String?; _fareQuote = null; _quotedDistanceKm = null; }),
              title: Text('${doc.data()['vehicleType']} • ${doc.data()['registration']}'),
              subtitle: Text('क्षमता: ${doc.data()['capacityKg']} kg'),
            ),
          ),
      ]);
    },
  );

  @override
  Widget build(BuildContext context) {
    final goods = widget.goods;
    return Scaffold(
      appBar: AppBar(
        title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(goods ? 'book_goods' : 'book_ride')),
        actions: widget.onLanguageChanged == null ? [] : [
          _LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: widget.onLanguageChanged!),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(goods ? 'goods_intro' : 'booking_intro'),
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
          const SizedBox(height: 16),
          BookingOptionsPanel(onChanged: (options) => setState(() { _bookingOptions = options; _fareQuote = null; _quotedDistanceKm = null; })),
          const SizedBox(height: 16),
          _LocationField(controller: pickup, label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('pickup_location'), icon: Icons.my_location_rounded, onChanged: (_) => setState(() { _route = null; _pickupPoint = null; _dropPoint = null; _fareQuote = null; _quotedDistanceKm = null; })),
          const SizedBox(height: 12),
          _LocationField(controller: drop, label: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('drop_location'), icon: Icons.location_on_outlined, onChanged: (_) => setState(() { _route = null; _pickupPoint = null; _dropPoint = null; _fareQuote = null; _quotedDistanceKm = null; })),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: _routing ? null : _previewRoute,
            icon: _routing
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.route_rounded),
            label: Text(_routing ? 'रस्ता शोधत आहे...' : 'नकाशावर मार्ग व अंतर शोधा'),
          ),
          if (_route != null && _pickupPoint != null && _dropPoint != null) ...[
            const SizedBox(height: 12),
            BookingMap(
              pickup: _pickupPoint!,
              drop: _dropPoint!,
              routeGeometry: _route!.geometry,
            ),
            const SizedBox(height: 8),
            Text(
              'रस्त्याचे अंतर: ${_route!.distanceKm.toStringAsFixed(1)} km • अंदाजे वेळ: ${_route!.durationMinutes.round()} मिनिटे',
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ],
          const SizedBox(height: 12),
          TextField(
            controller: distanceKm,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: InputDecoration(
              labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('distance'),
              hintText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('distance_hint'),
              prefixIcon: Icon(Icons.straighten_rounded),
              border: const OutlineInputBorder(),
              filled: true,
              fillColor: Colors.white,
            ),
            onChanged: (_) => setState(() { _route = null; _pickupPoint = null; _dropPoint = null; _fareQuote = null; _quotedDistanceKm = null; }),
          ),
          const SizedBox(height: 10),
          FilledButton.tonalIcon(
            onPressed: _quoting ? null : _calculateFareQuote,
            icon: _quoting
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.calculate_outlined),
            label: Text(_quoting ? 'भाडे मोजत आहे...' : 'अंदाजे भाडे मोजा'),
          ),
          if (_fareQuote != null) Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('अंदाजे भाडे', style: TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text('₹${_fareQuote!.totalFare}', style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w900)),
                  Text('अंतर: ${_fareQuote!.distanceKm.toStringAsFixed(1)} km • बिलिंग अंतर: ${_fareQuote!.billableDistanceKm.toStringAsFixed(1)} km'),
                  const Divider(),
                  for (final entry in _fareQuote!.breakdown.entries)
                    if (entry.value is num && (entry.value as num) > 0)
                      Text('${_fareBreakdownLabel(entry.key)}: ₹${(entry.value as num).round()}'),
                  Text('भाडे दर आवृत्ती: ${_fareQuote!.settingsVersion}', style: const TextStyle(fontSize: 11, color: Color(0xFF667085))),
                ],
              ),
            ),
          ),
          const SizedBox(height: 20),
          if (goods) ...[
            TextField(controller: category, decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_category'), hintText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_category_hint'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
            const SizedBox(height: 12),
            TextField(controller: weight, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_weight'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white), onChanged: (_) => setState(() { selectedGoodsVehicleId = null; _selectedGoodsVehicleType = null; _fareQuote = null; _quotedDistanceKm = null; })),
            const SizedBox(height: 12),
            TextField(controller: dimensions, decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_dimensions'), hintText: 'e.g. 2m x 1m', border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
            CheckboxListTile(contentPadding: EdgeInsets.zero, title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('loading_help')), value: loadingHelp, onChanged: (v) => setState(() { loadingHelp = v ?? false; _fareQuote = null; _quotedDistanceKm = null; })),
            CheckboxListTile(contentPadding: EdgeInsets.zero, title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('unloading_help')), value: unloadingHelp, onChanged: (v) => setState(() { unloadingHelp = v ?? false; _fareQuote = null; _quotedDistanceKm = null; })),
            const SizedBox(height: 12),
            _goodsVehicleSelector(),
          ] else ...[
            Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('choose_vehicle'), style: const TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              value: vehicle,
              decoration: const InputDecoration(border: OutlineInputBorder(), filled: true, fillColor: Colors.white),
              items: ['Auto', 'Hatchback', 'Sedan', 'SUV', 'Premium'].map((v) => DropdownMenuItem(value: v, child: Text(v))).toList(),
              onChanged: (v) => setState(() { vehicle = v ?? vehicle; _fareQuote = null; _quotedDistanceKm = null; }),
            ),
          ],
          const SizedBox(height: 20),
          SizedBox(
            height: 52,
            child: FilledButton(
              onPressed: saving ? null : _submit,
              child: saving ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                : Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('continue'), style: const TextStyle(fontWeight: FontWeight.w700)),
            ),
          ),
          const SizedBox(height: 12),
          const Text('भाडे व वाहन उपलब्धता निश्चित झाल्यानंतरच Payment सुरू होईल.',
            style: TextStyle(color: Color(0xFF667085), fontSize: 12)),
        ],
      ),
    );
  }
}

class DriverBookingsScreen extends StatelessWidget {
  const DriverBookingsScreen({super.key, required this.user, this.onLanguageChanged});
  final User user;
  final ValueChanged<String>? onLanguageChanged;

  @override
  Widget build(BuildContext context) {
    final repository = DriverBookingRepository();
    return Scaffold(
      appBar: AppBar(
        title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('driver_partner')),
        actions: onLanguageChanged == null ? [] : [_LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: onLanguageChanged!)],
      ),
      body: StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
        stream: repository.watchDriverProfile(user.uid),
        builder: (context, profileSnapshot) {
          if (profileSnapshot.hasError) {
            return Center(child: Text('Driver प्रोफाइल लोड झाली नाही: ${profileSnapshot.error}'));
          }
          if (!profileSnapshot.hasData) return const Center(child: CircularProgressIndicator());
          final profile = profileSnapshot.data!.data();
          if (profile == null || profile['role'] != 'driver' || profile['driverApproved'] != true) {
            return const Center(child: Padding(
              padding: EdgeInsets.all(24),
              child: Text('तुमचे Driver खाते Admin कडून मंजूर झाल्यानंतरच बुकिंग स्वीकारता येतील.', textAlign: TextAlign.center),
            ));
          }
          final online = profile['isOnline'] == true;
          return Column(
            children: [
              SwitchListTile(
                title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(online ? 'online_now' : 'offline_now')),
                subtitle: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(online ? 'new_passenger_bookings' : 'go_online_to_view')),
                value: online,
                onChanged: (value) async {
                  try {
                    await repository.setOnline(uid: user.uid, online: value);
                  } catch (e) {
                    if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(content: Text('स्थिती बदलता आली नाही: $e')),
                    );
                  }
                },
              ),
              const Divider(height: 1),
              if (!online)
                Expanded(child: Center(child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('switch_online'))))
              else
                Expanded(child: DefaultTabController(
                  length: 3,
                  child: Column(
                    children: [
                      TabBar(tabs: [
                        Tab(text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('passenger')),
                        Tab(text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods')),
                        Tab(text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('my_trips')),
                      ]),
                      Expanded(child: TabBarView(children: [
                        _DriverBookingList(user: user, stream: repository.watchAvailableRideBookings(), available: true),
                        _DriverBookingList(user: user, stream: repository.watchAvailableGoodsBookings(user.uid), available: true),
                        _DriverBookingList(user: user, stream: repository.watchMyTrips(user.uid), available: false),
                      ])),
                    ],
                  ),
                )),
            ],
          );
        },
      ),
    );
  }
}

class _DriverBookingList extends StatelessWidget {
  const _DriverBookingList({required this.user, required this.stream, required this.available});
  final User user;
  final Stream<QuerySnapshot<Map<String, dynamic>>> stream;
  final bool available;

  @override
  Widget build(BuildContext context) => StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
    stream: stream,
    builder: (context, snapshot) {
      if (snapshot.hasError) return Center(child: Padding(
        padding: const EdgeInsets.all(20),
        child: Text('बुकिंग लोड झाल्या नाहीत: ${snapshot.error}', textAlign: TextAlign.center),
      ));
      if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
      final docs = snapshot.data!.docs;
      if (!available) {
        final activeTrips = docs.where((doc) {
          final data = doc.data();
          return data['status'] == 'started' && data['assignedDriverId'] == user.uid;
        }).toList();
        if (activeTrips.isNotEmpty && !driverLocationService.isTracking) {
          final activeTrip = activeTrips.first;
          WidgetsBinding.instance.addPostFrameCallback((_) async {
            if (!context.mounted || driverLocationService.isTracking) return;
            try {
              await driverLocationService.startForBooking(
                bookingId: activeTrip.id,
                driverUid: user.uid,
              );
            } catch (error) {
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('Live Location सुरू झाले नाही: $error')),
                );
              }
            }
          });
        } else if (activeTrips.isEmpty && driverLocationService.isTracking) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            driverLocationService.stop();
          });
        }
      }
      if (docs.isEmpty) return Center(child: Text(
        GoVehicleStrings(Localizations.localeOf(context).languageCode).text(available ? 'no_new_bookings' : 'no_accepted_bookings'),
      ));
      return ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: docs.length,
        itemBuilder: (context, index) {
          final doc = docs[index];
          final booking = doc.data();
          final status = (booking['status'] ?? 'pending').toString();
          return Card(
            margin: const EdgeInsets.only(bottom: 12),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${booking['pickup'] ?? ''} → ${booking['drop'] ?? ''}',
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
                const SizedBox(height: 6),
                Text('${booking['vehicle'] ?? 'Vehicle'} · ${booking['date'] ?? ''} · ${booking['time'] ?? ''}'),
                const SizedBox(height: 8),
                Row(children: [
                  Chip(label: Text(status.toUpperCase())),
                  const Spacer(),
                  if (available)
                    FilledButton(
                      onPressed: () async {
                        try {
                          await DriverBookingRepository().acceptRideBooking(bookingId: doc.id, driver: user);
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('बुकिंग स्वीकारली. ती My Trips मध्ये दिसेल.')),
                          );
                        } catch (e) {
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('बुकिंग स्वीकारता आली नाही: $e')),
                          );
                        }
                      },
                      child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('accept')),
                    )
                  else if (status == 'accepted' && booking['customerStartDecision'] == 'confirmed')
                    FilledButton(
                      onPressed: () async {
                        try {
                          await DriverBookingRepository().startTrip(bookingId: doc.id);
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('ग्राहकाच्या पुष्टीनंतर Trip सुरू झाली.')),
                          );
                        } catch (e) {
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Trip सुरू करता आली नाही: $e')),
                          );
                        }
                      },
                      child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('start_trip')),
                    )
                  else if (status == 'accepted' && booking['customerStartDecision'] != 'pending')
                    FilledButton.tonal(
                      onPressed: () async {
                        try {
                          await DriverBookingRepository().requestTripStart(bookingId: doc.id, driver: user);
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Trip सुरू करण्याची विनंती ग्राहकाकडे पाठवली.')),
                          );
                        } catch (e) {
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('विनंती पाठवता आली नाही: $e')),
                          );
                        }
                      },
                      child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('request_start')),
                    )
                  else if (status == 'accepted')
                    const Text('ग्राहकाच्या Trip Start पुष्टीची वाट पाहत आहात.')
                  else if (status == 'started' && booking['serviceType'] == 'goods' && booking['deliveryStatus'] != 'awaiting_customer_confirmation')
                    FilledButton(
                      onPressed: () async {
                        try {
                          await DriverBookingRepository().markGoodsDelivered(bookingId: doc.id, driver: user);
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('माल पोहोचल्याची पुष्टी ग्राहकाकडे पाठवली.')),
                          );
                        } catch (e) {
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('स्थिती बदलता आली नाही: $e')));
                        }
                      },
                      child: const Text('Mark delivered'),
                    )
                  else if (status == 'started' && booking['serviceType'] != 'goods')
                    FilledButton(
                      onPressed: () async {
                        try {
                          await DriverBookingRepository().completeTrip(bookingId: doc.id);
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Trip पूर्ण झाली.')),
                          );
                        } catch (e) {
                          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Trip पूर्ण करता आली नाही: $e')),
                          );
                        }
                      },
                      child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('complete_trip')),
                    )
                  else if (status == 'started' && booking['serviceType'] == 'goods')
                    const Text('ग्राहकाकडून माल मिळाल्याची पुष्टी अपेक्षित आहे.'),
                ]),
              ]),
            ),
          );
        },
      );
    },
  );
}


class MyBookingsScreen extends StatelessWidget {
  const MyBookingsScreen({super.key, required this.user, this.onLanguageChanged});
  final User user;
  final ValueChanged<String>? onLanguageChanged;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('my_bookings')),
        actions: onLanguageChanged == null ? [] : [_LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: onLanguageChanged!)],
      ),
      body: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: PassengerBookingRepository().watchMyBookings(user.uid),
        builder: (context, snapshot) {
          if (snapshot.hasError) return Center(child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text('बुकिंग लोड झाल्या नाहीत: ${snapshot.error}', textAlign: TextAlign.center),
          ));
          if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
          final docs = [...snapshot.data!.docs];
          docs.sort((a, b) {
            final at = a.data()['createdAt'];
            final bt = b.data()['createdAt'];
            final aTime = at is Timestamp ? at.millisecondsSinceEpoch : 0;
            final bTime = bt is Timestamp ? bt.millisecondsSinceEpoch : 0;
            return bTime.compareTo(aTime);
          });
          if (docs.isEmpty) return Center(child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('no_bookings')));
          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: docs.length,
            itemBuilder: (context, index) {
              final doc = docs[index];
              final booking = doc.data();
              final status = (booking['status'] ?? 'pending').toString();
              final decision = booking['customerStartDecision']?.toString();
              final requestId = booking['startRequestId']?.toString();
              final waitingForCustomer = status == 'accepted' && decision == 'pending' && requestId != null;
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const CircleAvatar(child: Icon(Icons.directions_car_rounded)),
                      title: Text('${booking['pickup'] ?? ''} → ${booking['drop'] ?? ''}',
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('${booking['vehicle'] ?? ''} · ${booking['date'] ?? ''} ${booking['time'] ?? ''}\\n${GoVehicleStrings(Localizations.localeOf(context).languageCode).text('payment')}: ${booking['paymentStatus'] ?? 'unpaid'}'),
                      isThreeLine: true,
                      trailing: Chip(label: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(status))),
                    ),
                    if (status == 'started') ...[
                      const SizedBox(height: 8),
                      Builder(builder: (context) {
                        final rawLocation = booking['driverLocation'];
                        final lat = rawLocation is Map ? (rawLocation['lat'] as num?)?.toDouble() : null;
                        final lng = rawLocation is Map ? (rawLocation['lng'] as num?)?.toDouble() : null;
                        final rawUpdatedAt = booking['driverLocationUpdatedAt'];
                        final updatedAt = rawUpdatedAt is Timestamp ? rawUpdatedAt.toDate() : null;
                        final point = lat != null && lng != null
                            ? LatLng(lat, lng)
                            : null;
                        return LiveTripTrackingCard(
                          driverLocation: point,
                          updatedAt: updatedAt,
                        );
                      }),
                    ],
                    if (status == 'pending' && booking['paymentRequired'] == true && booking['paymentStatus'] != 'paid')
                      Align(alignment: Alignment.centerRight, child: PayForBookingButton(user: user, bookingId: doc.id)),
                    if (waitingForCustomer)
                      Wrap(spacing: 8, children: [
                        FilledButton(
                          onPressed: () async {
                            try {
                              await PassengerBookingRepository().respondToTripStart(bookingId: doc.id, requestId: requestId!, confirm: true);
                            } catch (e) {
                              if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('पुष्टी करता आली नाही: $e')));
                            }
                          },
                          child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('start_trip')),
                        ),
                        OutlinedButton(
                          onPressed: () async {
                            try {
                              await PassengerBookingRepository().respondToTripStart(bookingId: doc.id, requestId: requestId!, confirm: false);
                            } catch (e) {
                              if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('नकार देता आला नाही: $e')));
                            }
                          },
                          child: const Text('Decline'),
                        ),
                      ]),
                    if (booking['serviceType'] == 'goods' && status == 'started' && booking['deliveryStatus'] == 'awaiting_customer_confirmation')
                      FilledButton(
                        onPressed: () async {
                          try {
                            await PassengerBookingRepository().confirmGoodsDelivery(bookingId: doc.id);
                            if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('माल मिळाल्याची पुष्टी झाली. बुकिंग पूर्ण.')));
                          } catch (e) {
                            if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('पुष्टी करता आली नाही: $e')));
                          }
                        },
                        child: const Text('Confirm goods received'),
                      ),
                    if (status == 'accepted' && decision == 'confirmed')
                      const Text('ग्राहकाने Trip Start मंजूर केले. Driver सुरू करत आहे.', style: TextStyle(color: Color(0xFF1570EF))),
                    if (status == 'accepted' && decision == 'pending')
                      const Text('Driver ने Trip Start विनंती पाठवली आहे. कृपया पुष्टी करा.'),
                  ]),
                ),
              );
            },
          );
        },
      ),
    );
  }
}

class _LocationField extends StatelessWidget {
  const _LocationField({required this.controller, required this.label, required this.icon, this.onChanged});
  final TextEditingController controller;
  final String label;
  final IconData icon;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) => TextField(
    controller: controller,
    onChanged: onChanged,
    decoration: InputDecoration(
      labelText: label,
      prefixIcon: Icon(icon),
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
    ),
  );
}


class AdminDashboardScreen extends StatelessWidget {
  const AdminDashboardScreen({super.key, required this.user, this.initialTab = 0, this.onLanguageChanged});
  final User user;
  final int initialTab;
  final ValueChanged<String>? onLanguageChanged;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 4,
      initialIndex: initialTab < 0 ? 0 : (initialTab > 3 ? 3 : initialTab),
      child: Scaffold(
        appBar: AppBar(
          title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('manage_govehicle'), style: const TextStyle(fontWeight: FontWeight.w800)),
          actions: onLanguageChanged == null ? [] : [_LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: onLanguageChanged!)],
          bottom: TabBar(tabs: [
            Tab(icon: const Icon(Icons.receipt_long_rounded), text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('bookings')),
            Tab(icon: const Icon(Icons.verified_user_rounded), text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('driver_approvals')),
            Tab(icon: const Icon(Icons.local_shipping_rounded), text: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_vehicles')),
            const Tab(icon: Icon(Icons.payments_rounded), text: 'भाडेदर'),
          ]),
        ),
        body: FutureBuilder<bool>(
          future: user.getIdTokenResult(true).then((token) => token.claims?['admin'] == true),
          builder: (context, claim) {
            if (claim.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (claim.data != true) {
              return Center(child: Padding(
                padding: const EdgeInsets.all(24),
                child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('admin_claim_missing'), textAlign: TextAlign.center),
              ));
            }
            return const TabBarView(children: [_AdminBookingsTab(), _DriverApprovalsTab(), _GoodsVehicleApprovalsTab(), AdminFareSettingsTab()]);
          },
        ),
      ),
    );
  }
}


class GoodsVehicleRegistrationScreen extends StatefulWidget {
  const GoodsVehicleRegistrationScreen({super.key, required this.user, this.onLanguageChanged});
  final User user;
  final ValueChanged<String>? onLanguageChanged;
  @override
  State<GoodsVehicleRegistrationScreen> createState() => _GoodsVehicleRegistrationScreenState();
}

class _GoodsVehicleRegistrationScreenState extends State<GoodsVehicleRegistrationScreen> {
  final registration = TextEditingController();
  final capacity = TextEditingController();
  String vehicleType = 'Pickup';
  bool saving = false;

  @override
  void dispose() {
    registration.dispose();
    capacity.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('register_goods_vehicle')),
      actions: widget.onLanguageChanged == null ? [] : [_LanguageMenu(languageCode: Localizations.localeOf(context).languageCode, onChanged: widget.onLanguageChanged!)],
    ),
    body: ListView(padding: const EdgeInsets.all(20), children: [
      Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('goods_vehicle_intro'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
      const SizedBox(height: 18),
      DropdownButtonFormField<String>(
        value: vehicleType,
        decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('vehicle_type'), border: const OutlineInputBorder()),
        items: ['Pickup', 'Mini Truck', 'Truck'].map((v) => DropdownMenuItem(value: v, child: Text(v))).toList(),
        onChanged: (v) => setState(() => vehicleType = v ?? vehicleType),
      ),
      const SizedBox(height: 12),
      TextField(controller: registration, textCapitalization: TextCapitalization.characters, decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('vehicle_registration'), hintText: 'MH34AB1234', border: const OutlineInputBorder())),
      const SizedBox(height: 12),
      TextField(controller: capacity, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('load_capacity'), border: const OutlineInputBorder())),
      const SizedBox(height: 18),
      FilledButton(
        onPressed: saving ? null : () async {
          final kg = double.tryParse(capacity.text.trim());
          if (registration.text.trim().isEmpty || kg == null || kg <= 0) {
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('वैध वाहन क्रमांक आणि क्षमता भरा.')));
            return;
          }
          setState(() => saving = true);
          try {
            await DriverBookingRepository().registerGoodsVehicle(ownerUid: widget.user.uid, vehicleType: vehicleType, capacityKg: kg, registration: registration.text);
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('वाहन नोंदणी झाली. Admin मंजुरीची प्रतीक्षा करा.')));
              Navigator.pop(context);
            }
          } catch (e) {
            if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('नोंदणी अयशस्वी: $e')));
          } finally {
            if (mounted) setState(() => saving = false);
          }
        },
        child: Text(saving ? GoVehicleStrings(Localizations.localeOf(context).languageCode).text('saving') : GoVehicleStrings(Localizations.localeOf(context).languageCode).text('submit')),
      ),
      const SizedBox(height: 20),
      StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: DriverBookingRepository().watchMyGoodsVehicles(widget.user.uid),
        builder: (context, snapshot) {
          if (snapshot.hasError) return Text('नोंदणीकृत वाहने लोड झाली नाहीत: ${snapshot.error}');
          if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('my_goods_vehicles'), style: const TextStyle(fontWeight: FontWeight.w800)),
            for (final doc in snapshot.data!.docs)
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('${doc.data()['vehicleType']} • ${doc.data()['registration']}'),
                subtitle: Text('${doc.data()['capacityKg']} kg • ${(doc.data()['approvalStatus'] ?? '').toString()}'),
                value: doc.data()['availability'] == 'online',
                onChanged: doc.data()['approvalStatus'] == 'approved' ? (online) async {
                  try {
                    await DriverBookingRepository().setGoodsVehicleAvailability(vehicleId: doc.id, online: online);
                  } catch (e) {
                    if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('वाहनाची उपलब्धता बदलता आली नाही: $e')));
                  }
                } : null,
              ),
          ]);
        },
      ),
    ]),
  );
}

class _AdminBookingsTab extends StatelessWidget {
  const _AdminBookingsTab();

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance.collection('bookings').orderBy('createdAt', descending: true).limit(100).snapshots(),
      builder: (context, snapshot) {
        if (snapshot.hasError) return Center(child: Text('बुकिंग लोड झाली नाही: ${snapshot.error}'));
        if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
        final docs = snapshot.data!.docs;
        final pending = docs.where((d) => d.data()['status'] == 'pending').length;
        final active = docs.where((d) => ['accepted', 'started'].contains(d.data()['status'])).length;
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Row(children: [
              Expanded(child: _AdminMetric(title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('total_bookings'), value: '${docs.length}', icon: Icons.receipt_long_rounded)),
              const SizedBox(width: 10),
              Expanded(child: _AdminMetric(title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('pending'), value: '$pending', icon: Icons.hourglass_top_rounded)),
              const SizedBox(width: 10),
              Expanded(child: _AdminMetric(title: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('active'), value: '$active', icon: Icons.route_rounded)),
            ]),
            const SizedBox(height: 16),
            for (final doc in docs)
              Card(child: ListTile(
                title: Text('${doc.data()['pickup'] ?? 'Pickup'} → ${doc.data()['drop'] ?? 'Drop'}'),
                subtitle: Text('${doc.data()['serviceType'] ?? 'ride'} • ${doc.data()['vehicle'] ?? 'Vehicle'} • ${doc.data()['status'] ?? 'unknown'} • Payment: ${doc.data()['paymentStatus'] ?? 'unpaid'}'),
                trailing: const Icon(Icons.chevron_right_rounded),
              )),
            if (docs.isEmpty) Padding(padding: const EdgeInsets.all(24), child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('no_bookings_yet'), textAlign: TextAlign.center)),
          ],
        );
      },
    );
  }
}

class _DriverApprovalsTab extends StatelessWidget {
  const _DriverApprovalsTab();

  Future<void> _review(BuildContext context, QueryDocumentSnapshot<Map<String, dynamic>> application, bool approve, String adminUid) async {
    final data = application.data();
    final uid = data['ownerUid'] as String?;
    if (uid == null || uid.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('application_uid_missing'))));
      return;
    }
    try {
      final db = FirebaseFirestore.instance;
      final batch = db.batch();
      batch.update(application.reference, {
        'status': approve ? 'approved' : 'rejected',
        'reviewedBy': adminUid,
        'reviewedAt': FieldValue.serverTimestamp(),
      });
      if (approve) {
        batch.set(db.collection('users').doc(uid), {
          'uid': uid,
          'email': data['applicantEmail'],
          'role': 'driver',
          'driverApproved': true,
          'isOnline': false,
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));
      }
      await batch.commit();
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(approve ? 'driver_application_approved' : 'driver_application_rejected'))));
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${GoVehicleStrings(Localizations.localeOf(context).languageCode).text('action_failed')}: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final adminUid = FirebaseAuth.instance.currentUser?.uid ?? '';
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance.collection('driverApplications').where('status', isEqualTo: 'pending').snapshots(),
      builder: (context, snapshot) {
        if (snapshot.hasError) return Center(child: Text('अर्ज लोड झाले नाहीत: ${snapshot.error}'));
        if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
        final docs = snapshot.data!.docs;
        if (docs.isEmpty) return Center(child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('no_driver_applications')));
        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: docs.length,
          itemBuilder: (context, index) {
            final doc = docs[index];
            final d = doc.data();
            return Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(d['name']?.toString() ?? 'Driver', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 5),
                  Text('${d['applicantEmail'] ?? ''} • ${d['phone'] ?? ''}'),
                  Text('${d['vehicleType'] ?? ''} • ${d['registration'] ?? ''} • Capacity: ${d['capacity'] ?? '-'}'),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(child: OutlinedButton(onPressed: () => _review(context, doc, false, adminUid), child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('reject')))),
                    const SizedBox(width: 10),
                    Expanded(child: FilledButton(onPressed: () => _review(context, doc, true, adminUid), child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('approve_driver')))),
                  ]),
                ]),
              ),
            );
          },
        );
      },
    );
  }
}


class _GoodsVehicleApprovalsTab extends StatelessWidget {
  const _GoodsVehicleApprovalsTab();

  @override
  Widget build(BuildContext context) {
    final adminUid = FirebaseAuth.instance.currentUser?.uid ?? '';
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance.collection('goodsVehicles').where('approvalStatus', isEqualTo: 'pending').snapshots(),
      builder: (context, snapshot) {
        if (snapshot.hasError) return Center(child: Text('मालवाहू वाहन अर्ज लोड झाले नाहीत: ${snapshot.error}'));
        if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
        final docs = snapshot.data!.docs;
        if (docs.isEmpty) return Center(child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('no_goods_vehicle_applications')));
        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: docs.length,
          itemBuilder: (context, index) {
            final doc = docs[index];
            final d = doc.data();
            Future<void> review(bool approve) async {
              try {
                await doc.reference.update({
                  'approvalStatus': approve ? 'approved' : 'rejected',
                  'reviewedBy': adminUid,
                  'reviewedAt': FieldValue.serverTimestamp(),
                });
                if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text(approve ? 'goods_vehicle_approved' : 'vehicle_application_rejected'))));
              } catch (e) {
                if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('कारवाई अयशस्वी: $e')));
              }
            }
            return Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${d['vehicleType'] ?? 'Goods vehicle'} • ${d['registration'] ?? ''}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  Text('मालक UID: ${d['ownerUid'] ?? ''}'),
                  Text('क्षमता: ${d['capacityKg'] ?? '-'} kg'),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(child: OutlinedButton(onPressed: () => review(false), child: const Text('Reject'))),
                    const SizedBox(width: 10),
                    Expanded(child: FilledButton(onPressed: () => review(true), child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('approve_vehicle')))),
                  ]),
                ]),
              ),
            );
          },
        );
      },
    );
  }
}

class _AdminMetric extends StatelessWidget {
  const _AdminMetric({required this.title, required this.value, required this.icon});
  final String title;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, color: const Color(0xFF155EEF)),
        const SizedBox(height: 8),
        Text(value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
        Text(title, style: const TextStyle(fontSize: 11, color: Color(0xFF667085))),
      ]),
    ),
  );
}

class _ServiceTile extends StatelessWidget {
  const _ServiceTile({required this.icon, required this.title, required this.subtitle, this.onTap});
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Card(
    margin: const EdgeInsets.only(bottom: 10),
    child: ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      leading: Container(
        width: 48, height: 48,
        decoration: BoxDecoration(color: const Color(0xFFEAF0FF), borderRadius: BorderRadius.circular(15)),
        child: Icon(icon, color: const Color(0xFF155EEF)),
      ),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      subtitle: Text(subtitle),
      trailing: const Icon(Icons.chevron_right_rounded),
      onTap: onTap,
    ),
  );
}

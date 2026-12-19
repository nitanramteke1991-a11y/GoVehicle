import 'dart:math';
import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:google_sign_in/google_sign_in.dart';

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
  required DateTime now,
}) {
  final date = '${now.year.toString().padLeft(4, '0')}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
  final time = '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}';
  return {
    'customerId': customerId,
    'customerEmail': customerEmail,
    'status': 'pending',
    'assignedDriverId': null,
    'service': 'ride',
    'serviceType': 'ride',
    'tripType': 'local',
    'bookingMode': 'now',
    'scheduleAt': null,
    'tripPlan': 'one_way',
    'returnAt': null,
    'stops': <String>[],
    'goodsDetails': null,
    'paymentRequired': true,
    'paymentStatus': 'unpaid',
    'pickup': pickup.trim(),
    'drop': drop.trim(),
    'vehicle': vehicle,
    'date': date,
    'time': time,
  };
}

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

  Future<String> createBooking({
    required User user,
    required String pickup,
    required String drop,
    required String vehicle,
  }) async {
    final email = user.email;
    if (email == null || email.isEmpty) {
      throw StateError('Google खात्याचा Gmail उपलब्ध नाही. पुन्हा Login करा.');
    }
    final profile = _firestore.collection('users').doc(user.uid);
    final profileSnapshot = await profile.get();
    if (!profileSnapshot.exists) {
      await profile.set({
        'uid': user.uid,
        'email': email,
        'role': 'customer',
      });
    } else if (profileSnapshot.data()?['role'] != 'customer') {
      throw StateError('या खात्याचे Customer प्रोफाइल उपलब्ध नाही.');
    }

    final data = buildPassengerBookingData(
      customerId: user.uid,
      customerEmail: email,
      pickup: pickup,
      drop: drop,
      vehicle: vehicle,
      now: DateTime.now(),
    );
    data['createdAt'] = FieldValue.serverTimestamp();
    final ref = await _firestore.collection('bookings').add(data);
    return ref.id;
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

class GoVehicleApp extends StatelessWidget {
  const GoVehicleApp({super.key, required this.role, this.firebaseEnabled = false});
  final String role;
  final bool firebaseEnabled;

  @override
  Widget build(BuildContext context) {
    final title = role == 'admin' ? 'GoVehicle Admin' : role == 'driver' ? 'GoVehicle Partner' : 'GoVehicle';
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: title,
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
      home: firebaseEnabled
          ? GoogleLoginGate(childBuilder: (context, user) => HomeScreen(role: role, title: title, user: user))
          : HomeScreen(role: role, title: title),
    );
  }
}

class GoogleLoginGate extends StatelessWidget {
  const GoogleLoginGate({super.key, required this.childBuilder});
  final Widget Function(BuildContext, User) childBuilder;

  Future<void> _signIn(BuildContext context) async {
    try {
      final googleUser = await GoogleSignIn().signIn();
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
                  const Text('Welcome to GoVehicle', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  const Text('Continue securely with your Google account', textAlign: TextAlign.center),
                  const SizedBox(height: 24),
                  FilledButton.icon(
                    onPressed: () => _signIn(context),
                    icon: const Icon(Icons.login),
                    label: const Text('Continue with Google'),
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
  const HomeScreen({super.key, required this.role, required this.title, this.user});
  final String role;
  final String title;
  final User? user;

  void _open(BuildContext context, String service) {
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => BookingScreen(goods: service == 'Goods transport'),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final isDriver = role == 'driver';
    final isAdmin = role == 'admin';
    return Scaffold(
      appBar: AppBar(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(onPressed: () {}, icon: const Icon(Icons.notifications_none_rounded)),
          if (user != null) IconButton(
            tooltip: 'Logout',
            onPressed: () async {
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
                gradient: const LinearGradient(colors: [Color(0xFF155EEF), Color(0xFF477BFA)]),
                borderRadius: BorderRadius.circular(24),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(isAdmin ? 'Platform overview' : isDriver ? 'Your next trip starts here' : 'Where would you like to go?',
                    style: const TextStyle(color: Colors.white70, fontSize: 14)),
                const SizedBox(height: 8),
                Text(isAdmin ? 'Manage GoVehicle' : isDriver ? 'Drive. Earn. Grow.' : 'Every journey, made easier.',
                    style: const TextStyle(color: Colors.white, fontSize: 25, height: 1.15, fontWeight: FontWeight.w800)),
                const SizedBox(height: 18),
                Text(isAdmin ? 'Bookings • Partners • Payments' : isDriver ? 'Passenger rides • Goods • Outstation' : 'Rides • Goods • Outstation • Scheduled',
                    style: const TextStyle(color: Colors.white, fontSize: 13)),
              ]),
            ),
            const SizedBox(height: 22),
            Text(isAdmin ? 'Admin tools' : isDriver ? 'Partner services' : 'Choose a service',
                style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            if (!isDriver && !isAdmin) ...[
              _ServiceTile(icon: Icons.directions_car_rounded, title: 'Passenger ride', subtitle: 'Book a car for your journey', onTap: () => _open(context, 'Passenger ride')),
              _ServiceTile(icon: Icons.local_shipping_rounded, title: 'Goods transport', subtitle: 'Move parcels and heavy loads', onTap: () => _open(context, 'Goods transport')),
              _ServiceTile(icon: Icons.route_rounded, title: 'Outstation & scheduled', subtitle: 'Plan trips in advance', onTap: () => _open(context, 'Passenger ride')),
            ] else if (isDriver) ...[
              _ServiceTile(icon: Icons.assignment_rounded, title: 'Available bookings', subtitle: 'View and accept trip requests', onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DriverBookingsScreen(user: user!)))),
              const _ServiceTile(icon: Icons.navigation_rounded, title: 'Live trip & navigation', subtitle: 'Manage your active journey'),
              const _ServiceTile(icon: Icons.account_balance_wallet_rounded, title: 'Earnings & reports', subtitle: 'Track trips and settlements'),
              const _ServiceTile(icon: Icons.verified_user_rounded, title: 'Vehicle & documents', subtitle: 'Manage your partner profile'),
            ] else ...[
              _ServiceTile(icon: Icons.dashboard_rounded, title: 'Dashboard & bookings', subtitle: 'View platform bookings and status', onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AdminDashboardScreen(user: user!)))),
              _ServiceTile(icon: Icons.people_alt_rounded, title: 'Driver approvals', subtitle: 'Review and approve partner applications', onTap: user == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AdminDashboardScreen(user: user!, initialTab: 1)))),
              const _ServiceTile(icon: Icons.payments_rounded, title: 'Payments & commission', subtitle: 'Payment reporting will be enabled after gateway verification'),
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
            Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => MyBookingsScreen(user: currentUser)));
          } else if (index == 1 && role == 'customer') {
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('बुकिंग पाहण्यासाठी Google Login करा.')));
          }
        },
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_rounded), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.receipt_long_rounded), label: 'Bookings'),
          NavigationDestination(icon: Icon(Icons.account_balance_wallet_rounded), label: 'Wallet'),
          NavigationDestination(icon: Icon(Icons.person_outline_rounded), label: 'Profile'),
        ],
      ),
    );
  }
}

class BookingScreen extends StatefulWidget {
  const BookingScreen({super.key, required this.goods});
  final bool goods;

  @override
  State<BookingScreen> createState() => _BookingScreenState();
}

class _BookingScreenState extends State<BookingScreen> {
  final pickup = TextEditingController();
  final drop = TextEditingController();
  String vehicle = 'Mini';
  bool saving = false;

  @override
  void initState() {
    super.initState();
    if (widget.goods) vehicle = 'Pickup';
  }

  @override
  void dispose() {
    pickup.dispose();
    drop.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (pickup.text.trim().isEmpty || drop.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Pickup आणि Drop ठिकाण भरा.')));
      return;
    }
    if (widget.goods) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Goods booking पुढील टप्प्यात जोडले जाईल.')));
      return;
    }
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('बुकिंगसाठी Google Login आवश्यक आहे.')));
      return;
    }
    setState(() => saving = true);
    try {
      await PassengerBookingRepository().createBooking(
        user: user,
        pickup: pickup.text,
        drop: drop.text,
        vehicle: vehicle,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('बुकिंग विनंती सेव्ह झाली. Driver मिळेपर्यंत स्थिती Pending राहील.')));
      Navigator.of(context).pushReplacement(MaterialPageRoute<void>(builder: (_) => MyBookingsScreen(user: user)));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('बुकिंग सेव्ह झाली नाही: $e')));
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final goods = widget.goods;
    return Scaffold(
      appBar: AppBar(title: Text(goods ? 'Book goods transport' : 'Book your ride')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(goods ? 'Move anything, with a trusted vehicle.' : 'Your journey starts with two locations.',
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
          const SizedBox(height: 20),
          _LocationField(controller: pickup, label: 'Pickup location', icon: Icons.my_location_rounded),
          const SizedBox(height: 12),
          _LocationField(controller: drop, label: 'Drop location', icon: Icons.location_on_outlined),
          const SizedBox(height: 20),
          const Text('Choose vehicle', style: TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            value: vehicle,
            decoration: const InputDecoration(border: OutlineInputBorder(), filled: true, fillColor: Colors.white),
            items: (goods ? ['Pickup', 'Mini truck', 'Tempo', 'Truck'] : ['Mini', 'Sedan', 'SUV'])
                .map((v) => DropdownMenuItem(value: v, child: Text(v))).toList(),
            onChanged: (v) => setState(() => vehicle = v ?? vehicle),
          ),
          const SizedBox(height: 20),
          SizedBox(
            height: 52,
            child: FilledButton(
              onPressed: saving ? null : _submit,
              child: saving
                  ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Text('Continue', style: TextStyle(fontWeight: FontWeight.w700)),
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
  const DriverBookingsScreen({super.key, required this.user});
  final User user;

  @override
  Widget build(BuildContext context) {
    final repository = DriverBookingRepository();
    return Scaffold(
      appBar: AppBar(title: const Text('Driver Partner')),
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
                title: Text(online ? 'तुम्ही Online आहात' : 'तुम्ही Offline आहात'),
                subtitle: Text(online ? 'नवीन Passenger बुकिंग दिसतील.' : 'बुकिंग पाहण्यासाठी Online व्हा.'),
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
                const Expanded(child: Center(child: Text('बुकिंग मिळवण्यासाठी Online स्विच सुरू करा.')))
              else
                Expanded(child: DefaultTabController(
                  length: 2,
                  child: Column(
                    children: [
                      const TabBar(tabs: [
                        Tab(text: 'Available'),
                        Tab(text: 'My Trips'),
                      ]),
                      Expanded(child: TabBarView(children: [
                        _DriverBookingList(user: user, stream: repository.watchAvailableRideBookings(), available: true),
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
      if (docs.isEmpty) return Center(child: Text(
        available ? 'सध्या नवीन Passenger बुकिंग उपलब्ध नाही.' : 'तुम्ही अजून कोणतीही बुकिंग स्वीकारलेली नाही.',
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
                      child: const Text('Accept'),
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
                      child: const Text('Start trip'),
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
                      child: const Text('Request start'),
                    )
                  else if (status == 'accepted')
                    const Text('ग्राहकाच्या Trip Start पुष्टीची वाट पाहत आहात.')
                  else if (status == 'started')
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
                      child: const Text('Complete trip'),
                    ),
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
  const MyBookingsScreen({super.key, required this.user});
  final User user;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Bookings')),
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
          if (docs.isEmpty) return const Center(child: Text('अजून कोणतीही बुकिंग नाही.'));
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
                      subtitle: Text('${booking['vehicle'] ?? ''} · ${booking['date'] ?? ''} ${booking['time'] ?? ''}\\nPayment: ${booking['paymentStatus'] ?? 'unpaid'}'),
                      isThreeLine: true,
                      trailing: Chip(label: Text(status.toUpperCase())),
                    ),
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
                          child: const Text('Confirm trip start'),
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
  const _LocationField({required this.controller, required this.label, required this.icon});
  final TextEditingController controller;
  final String label;
  final IconData icon;

  @override
  Widget build(BuildContext context) => TextField(
    controller: controller,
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
  const AdminDashboardScreen({super.key, required this.user, this.initialTab = 0});
  final User user;
  final int initialTab;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      initialIndex: initialTab,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Admin Control Centre', style: TextStyle(fontWeight: FontWeight.w800)),
          bottom: const TabBar(tabs: [
            Tab(icon: Icon(Icons.receipt_long_rounded), text: 'Bookings'),
            Tab(icon: Icon(Icons.verified_user_rounded), text: 'Driver approvals'),
          ]),
        ),
        body: FutureBuilder<bool>(
          future: user.getIdTokenResult(true).then((token) => token.claims?['admin'] == true),
          builder: (context, claim) {
            if (claim.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (claim.data != true) {
              return const Center(child: Padding(
                padding: EdgeInsets.all(24),
                child: Text('या Gmail खात्याला Firebase Admin custom claim दिलेला नाही. सुरक्षा कारणास्तव Admin माहिती दाखवता येणार नाही. Firebase Admin SDK मधून admin=true claim दिल्यानंतर पुन्हा Login करा.', textAlign: TextAlign.center),
              ));
            }
            return const TabBarView(children: [_AdminBookingsTab(), _DriverApprovalsTab()]);
          },
        ),
      ),
    );
  }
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
              Expanded(child: _AdminMetric(title: 'एकूण बुकिंग', value: '${docs.length}', icon: Icons.receipt_long_rounded)),
              const SizedBox(width: 10),
              Expanded(child: _AdminMetric(title: 'Pending', value: '$pending', icon: Icons.hourglass_top_rounded)),
              const SizedBox(width: 10),
              Expanded(child: _AdminMetric(title: 'Active', value: '$active', icon: Icons.route_rounded)),
            ]),
            const SizedBox(height: 16),
            for (final doc in docs)
              Card(child: ListTile(
                title: Text('${doc.data()['pickup'] ?? 'Pickup'} → ${doc.data()['drop'] ?? 'Drop'}'),
                subtitle: Text('${doc.data()['serviceType'] ?? 'ride'} • ${doc.data()['vehicle'] ?? 'Vehicle'} • ${doc.data()['status'] ?? 'unknown'}'),
                trailing: const Icon(Icons.chevron_right_rounded),
              )),
            if (docs.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Text('अद्याप बुकिंग उपलब्ध नाही.', textAlign: TextAlign.center)),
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
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('अर्जामध्ये User UID उपलब्ध नाही.')));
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
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(approve ? 'Driver अर्ज मंजूर केला.' : 'Driver अर्ज नाकारला.')));
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('कारवाई अयशस्वी: $e')));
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
        if (docs.isEmpty) return const Center(child: Text('सध्या मंजुरीसाठी Driver अर्ज नाहीत.'));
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
                    Expanded(child: OutlinedButton(onPressed: () => _review(context, doc, false, adminUid), child: const Text('Reject'))),
                    const SizedBox(width: 10),
                    Expanded(child: FilledButton(onPressed: () => _review(context, doc, true, adminUid), child: const Text('Approve driver'))),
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

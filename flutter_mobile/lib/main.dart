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

  Stream<QuerySnapshot<Map<String, dynamic>>> watchMyBookings(String uid) {
    return _firestore.collection('bookings').where('customerId', isEqualTo: uid).snapshots();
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
              const _ServiceTile(icon: Icons.assignment_rounded, title: 'Available bookings', subtitle: 'View and accept trip requests'),
              const _ServiceTile(icon: Icons.navigation_rounded, title: 'Live trip & navigation', subtitle: 'Manage your active journey'),
              const _ServiceTile(icon: Icons.account_balance_wallet_rounded, title: 'Earnings & reports', subtitle: 'Track trips and settlements'),
              const _ServiceTile(icon: Icons.verified_user_rounded, title: 'Vehicle & documents', subtitle: 'Manage your partner profile'),
            ] else ...[
              const _ServiceTile(icon: Icons.dashboard_rounded, title: 'Dashboard', subtitle: 'Bookings, users and activity'),
              const _ServiceTile(icon: Icons.people_alt_rounded, title: 'Customers & partners', subtitle: 'Review accounts and vehicles'),
              const _ServiceTile(icon: Icons.payments_rounded, title: 'Payments & commission', subtitle: 'Monitor collections and platform fees'),
              const _ServiceTile(icon: Icons.analytics_rounded, title: 'Reports', subtitle: 'Daily operational summaries'),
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
              final booking = docs[index].data();
              final status = (booking['status'] ?? 'pending').toString();
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: ListTile(
                  leading: const CircleAvatar(child: Icon(Icons.directions_car_rounded)),
                  title: Text('${booking['pickup'] ?? ''} → ${booking['drop'] ?? ''}',
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text('${booking['vehicle'] ?? ''} · ${booking['date'] ?? ''} ${booking['time'] ?? ''}\nPayment: ${booking['paymentStatus'] ?? 'unpaid'}'),
                  isThreeLine: true,
                  trailing: Chip(label: Text(status.toUpperCase())),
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

import 'package:flutter/material.dart';

void main() {
  const role = String.fromEnvironment('APP_ROLE', defaultValue: 'customer');
  runApp(GoVehicleApp(role: role));
}

class GoVehicleApp extends StatelessWidget {
  const GoVehicleApp({super.key, required this.role});
  final String role;

  @override
  Widget build(BuildContext context) {
    final isDriver = role == 'driver';
    final isAdmin = role == 'admin';
    final title = isAdmin ? 'GoVehicle Admin' : isDriver ? 'GoVehicle Partner' : 'GoVehicle';
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: title,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF155EEF)),
        scaffoldBackgroundColor: const Color(0xFFF5F7FB),
        cardTheme: CardThemeData(
          color: Colors.white,
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        ),
      ),
      home: HomeScreen(role: role, title: title),
    );
  }
}

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.role, required this.title});
  final String role;
  final String title;

  @override
  Widget build(BuildContext context) {
    final isDriver = role == 'driver';
    final isAdmin = role == 'admin';
    return Scaffold(
      appBar: AppBar(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
        backgroundColor: const Color(0xFFF5F7FB),
        actions: [
          IconButton(onPressed: () {}, icon: const Icon(Icons.notifications_none_rounded)),
          const SizedBox(width: 8),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
          children: [
            Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF155EEF), Color(0xFF477BFA)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(24),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    isAdmin ? 'Platform overview' : isDriver ? 'Your next trip starts here' : 'Where would you like to go?',
                    style: const TextStyle(color: Colors.white70, fontSize: 14),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    isAdmin ? 'Manage GoVehicle' : isDriver ? 'Drive. Earn. Grow.' : 'Every journey, made easier.',
                    style: const TextStyle(color: Colors.white, fontSize: 25, height: 1.15, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    isAdmin ? 'Bookings • Partners • Payments' : isDriver ? 'Passenger rides • Goods • Outstation' : 'Rides • Goods • Outstation • Scheduled',
                    style: const TextStyle(color: Colors.white, fontSize: 13),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 22),
            Text(isAdmin ? 'Admin tools' : isDriver ? 'Partner services' : 'Choose a service',
                style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            if (!isDriver && !isAdmin) ...[
              const _ServiceTile(icon: Icons.directions_car_rounded, title: 'Passenger ride', subtitle: 'Book a car for your journey'),
              const _ServiceTile(icon: Icons.local_shipping_rounded, title: 'Goods transport', subtitle: 'Move parcels and heavy loads'),
              const _ServiceTile(icon: Icons.route_rounded, title: 'Outstation & scheduled', subtitle: 'Plan trips in advance'),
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

class _ServiceTile extends StatelessWidget {
  const _ServiceTile({required this.icon, required this.title, required this.subtitle});
  final IconData icon;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) => Card(
    margin: const EdgeInsets.only(bottom: 10),
    child: ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      leading: Container(
        width: 48,
        height: 48,
        decoration: BoxDecoration(color: const Color(0xFFEAF0FF), borderRadius: BorderRadius.circular(15)),
        child: Icon(icon, color: const Color(0xFF155EEF)),
      ),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      subtitle: Text(subtitle),
      trailing: const Icon(Icons.chevron_right_rounded),
      onTap: () {},
    ),
  );
}

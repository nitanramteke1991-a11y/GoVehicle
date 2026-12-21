import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

Map<String, dynamic> createDefaultMobileFareSettings() => {
  'currency': 'INR',
  'version': 1,
  'rates': {
    'ride': {
      'Auto': {'baseFare': 30, 'perKm': 12, 'minimumFare': 50},
      'Hatchback': {'baseFare': 50, 'perKm': 13, 'minimumFare': 80},
      'Sedan': {'baseFare': 70, 'perKm': 16, 'minimumFare': 100},
      'SUV': {'baseFare': 100, 'perKm': 20, 'minimumFare': 150},
      'Premium': {'baseFare': 150, 'perKm': 25, 'minimumFare': 200},
    },
    'goods': {
      'Pickup': {'baseFare': 80, 'perKm': 18, 'minimumFare': 150},
      'Mini Truck': {'baseFare': 150, 'perKm': 24, 'minimumFare': 250},
      'Truck': {'baseFare': 250, 'perKm': 32, 'minimumFare': 400},
    },
  },
  'multipliers': {'outstation': 1.2, 'roundTrip': 2},
  'fees': {'scheduled': 0, 'loading': 100, 'unloading': 100, 'waitingPerMinute': 0},
};

class FareSettingsRepository {
  FareSettingsRepository({FirebaseFirestore? firestore})
      : _firestore = firestore ?? FirebaseFirestore.instance;

  final FirebaseFirestore _firestore;

  Future<Map<String, dynamic>> load() async {
    final defaults = createDefaultMobileFareSettings();
    final snapshot = await _firestore.collection('fareSettings').doc('default').get();
    if (!snapshot.exists) return defaults;
    final saved = snapshot.data() ?? {};
    final savedRates = saved['rates'];
    if (savedRates is Map) {
      for (final serviceEntry in defaults['rates'].entries) {
        final serviceRates = savedRates[serviceEntry.key];
        if (serviceRates is! Map) continue;
        for (final vehicleEntry in (serviceEntry.value as Map).entries) {
          final savedRate = serviceRates[vehicleEntry.key];
          if (savedRate is Map) {
            (vehicleEntry.value as Map).addAll(Map<String, dynamic>.from(savedRate));
          }
        }
      }
    }
    for (final key in ['multipliers', 'fees']) {
      final value = saved[key];
      if (value is Map) {
        (defaults[key] as Map).addAll(Map<String, dynamic>.from(value));
      }
    }
    defaults['version'] = saved['version'] is num ? (saved['version'] as num).toInt() : 1;
    return defaults;
  }

  Future<void> save({
    required User admin,
    required Map<String, dynamic> settings,
  }) async {
    final token = await admin.getIdTokenResult(true);
    if (token.claims?['admin'] != true) {
      throw StateError('फक्त अधिकृत Admin खातेच भाडेदर बदलू शकते.');
    }
    final ref = _firestore.collection('fareSettings').doc('default');
    final current = await ref.get();
    final version = current.data()?['version'];
    final nextVersion = version is num ? version.toInt() + 1 : 1;
    await ref.set({
      ...settings,
      'version': nextVersion,
      'updatedAt': FieldValue.serverTimestamp(),
      'updatedBy': admin.uid,
    });
  }
}

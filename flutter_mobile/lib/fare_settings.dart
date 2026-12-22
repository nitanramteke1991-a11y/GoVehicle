import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

const rideFareVehicles = ['Auto', 'Hatchback', 'Sedan', 'SUV', 'Premium'];
const goodsFareVehicles = ['Pickup', 'Mini Truck', 'Truck'];

Map<String, dynamic> createDefaultFareSettings() => {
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

String _fareDraftKey(String service, String vehicle, String field) =>
    '$service.$vehicle.$field';

Map<String, String> createDefaultFareDraft() {
  final settings = createDefaultFareSettings();
  final result = <String, String>{};
  for (final service in ['ride', 'goods']) {
    final vehicles = settings['rates'][service] as Map<String, dynamic>;
    for (final entry in vehicles.entries) {
      final rate = entry.value as Map<String, dynamic>;
      for (final field in ['baseFare', 'perKm', 'minimumFare']) {
        result[_fareDraftKey(service, entry.key, field)] = rate[field].toString();
      }
      result[_fareDraftKey(service, entry.key, 'outstationPerKm')] = '';
    }
  }
  for (final section in ['multipliers', 'fees']) {
    final values = settings[section] as Map<String, dynamic>;
    for (final entry in values.entries) {
      result['$section.${entry.key}'] = entry.value.toString();
    }
  }
  return result;
}

Map<String, String> fareSettingsToDraft(Map<String, dynamic> settings) {
  final draft = createDefaultFareDraft();
  final rates = settings['rates'];
  if (rates is Map) {
    for (final service in ['ride', 'goods']) {
      final serviceRates = rates[service];
      if (serviceRates is! Map) continue;
      for (final vehicle in service == 'ride' ? rideFareVehicles : goodsFareVehicles) {
        final rate = serviceRates[vehicle];
        if (rate is! Map) continue;
        for (final field in ['baseFare', 'perKm', 'minimumFare', 'outstationPerKm']) {
          final value = rate[field];
          if (value is num) draft[_fareDraftKey(service, vehicle, field)] = value.toString();
        }
      }
    }
  }
  for (final section in ['multipliers', 'fees']) {
    final values = settings[section];
    if (values is! Map) continue;
    for (final entry in values.entries) {
      if (entry.value is num) draft['$section.${entry.key}'] = entry.value.toString();
    }
  }
  return draft;
}

Map<String, dynamic> buildFareSettingsFromDraft(Map<String, String> draft) {
  double readValue(String key) {
    final value = double.tryParse((draft[key] ?? '').trim());
    if (value == null || !value.isFinite || value < 0) {
      throw FormatException('योग्य शून्य किंवा सकारात्मक दर भरा: $key');
    }
    return value;
  }

  final rates = <String, dynamic>{};
  for (final service in ['ride', 'goods']) {
    final vehicles = service == 'ride' ? rideFareVehicles : goodsFareVehicles;
    rates[service] = {
      for (final vehicle in vehicles)
        vehicle: {
          'baseFare': readValue(_fareDraftKey(service, vehicle, 'baseFare')),
          'perKm': readValue(_fareDraftKey(service, vehicle, 'perKm')),
          'minimumFare': readValue(_fareDraftKey(service, vehicle, 'minimumFare')),
          if ((draft[_fareDraftKey(service, vehicle, 'outstationPerKm')] ?? '').trim().isNotEmpty)
            'outstationPerKm': readValue(_fareDraftKey(service, vehicle, 'outstationPerKm')),
        },
    };
  }
  final defaults = createDefaultFareSettings();
  final multipliers = defaults['multipliers'] as Map<String, dynamic>;
  final fees = defaults['fees'] as Map<String, dynamic>;
  return {
    'currency': 'INR',
    'rates': rates,
    'multipliers': {
      for (final key in multipliers.keys) key: readValue('multipliers.$key'),
    },
    'fees': {
      for (final key in fees.keys) key: readValue('fees.$key'),
    },
  };
}

class FareSettingsRepository {
  FareSettingsRepository({
    FirebaseFirestore? firestore,
    FirebaseAuth? auth,
  })  : _firestore = firestore ?? FirebaseFirestore.instance,
        _auth = auth ?? FirebaseAuth.instance;

  final FirebaseFirestore _firestore;
  final FirebaseAuth _auth;

  Stream<DocumentSnapshot<Map<String, dynamic>>> watchDefaultSettings() =>
      _firestore.collection('fareSettings').doc('default').snapshots();

  Future<void> saveSettings(Map<String, dynamic> settings) async {
    final user = _auth.currentUser;
    if (user == null) throw StateError('Admin Google Login आवश्यक आहे.');
    final token = await user.getIdTokenResult(true);
    if (token.claims?['admin'] != true) {
      throw StateError('फक्त Admin खाते भाडेदर बदलू शकते.');
    }
    final ref = _firestore.collection('fareSettings').doc('default');
    final current = await ref.get();
    final currentVersion = (current.data()?['version'] as num?)?.toInt() ?? 1;
    await ref.set({
      ...settings,
      'version': currentVersion + 1,
      'updatedBy': user.uid,
      'updatedAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }
}

class AdminFareSettingsTab extends StatefulWidget {
  const AdminFareSettingsTab({super.key, this.repository});

  final FareSettingsRepository? repository;

  @override
  State<AdminFareSettingsTab> createState() => _AdminFareSettingsTabState();
}

class _AdminFareSettingsTabState extends State<AdminFareSettingsTab> {
  late final FareSettingsRepository _repository =
      widget.repository ?? FareSettingsRepository();
  late final Stream<DocumentSnapshot<Map<String, dynamic>>> _settingsStream =
      _repository.watchDefaultSettings();
  final Map<String, TextEditingController> _controllers = {
    for (final entry in createDefaultFareDraft().entries)
      entry.key: TextEditingController(text: entry.value),
  };
  bool _loaded = false;
  bool _saving = false;

  @override
  void dispose() {
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  void _load(Map<String, dynamic> settings) {
    final draft = fareSettingsToDraft(settings);
    for (final entry in draft.entries) {
      _controllers[entry.key]?.text = entry.value;
    }
    _loaded = true;
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      final settings = buildFareSettingsFromDraft({
        for (final entry in _controllers.entries) entry.key: entry.value.text,
      });
      await _repository.saveSettings(settings);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('भाडेदर सुरक्षित झाले.')),
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('भाडेदर सेव्ह झाले नाहीत: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Widget _rateField(String service, String vehicle, String field, String label) {
    final controller = _controllers[_fareDraftKey(service, vehicle, field)]!;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: TextField(
        controller: controller,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: InputDecoration(
          labelText: label,
          prefixText: '₹ ',
          border: const OutlineInputBorder(),
          isDense: true,
        ),
      ),
    );
  }

  Widget _vehicleRates(String service, String vehicle) => ExpansionTile(
    title: Text(vehicle, style: const TextStyle(fontWeight: FontWeight.w700)),
    childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
    children: [
      _rateField(service, vehicle, 'baseFare', 'Base fare'),
      _rateField(service, vehicle, 'perKm', 'प्रति km दर'),
      _rateField(service, vehicle, 'minimumFare', 'किमान भाडे'),
      _rateField(service, vehicle, 'outstationPerKm', 'Outstation प्रति km (ऐच्छिक)'),
    ],
  );

  Widget _generalField(String section, String key, String label, {String prefix = '₹ '}) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: TextField(
          controller: _controllers['$section.$key'],
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(
            labelText: label,
            prefixText: prefix,
            border: const OutlineInputBorder(),
            isDense: true,
          ),
        ),
      );

  @override
  Widget build(BuildContext context) => StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
    stream: _settingsStream,
    builder: (context, snapshot) {
      if (snapshot.hasError) {
        return Center(child: Text('भाडेदर लोड झाले नाहीत: ${snapshot.error}'));
      }
      if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
      if (!_loaded) _load(snapshot.data!.data() ?? createDefaultFareSettings());

      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Text(
            'GoVehicle भाडेदर व्यवस्थापन',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 6),
          const Text('येथील बदल सर्व नवीन बुकिंगच्या सर्व्हर-गणनेत लागू होतील.'),
          const SizedBox(height: 12),
          const Text('प्रवासी वाहने', style: TextStyle(fontWeight: FontWeight.w800)),
          for (final vehicle in rideFareVehicles) _vehicleRates('ride', vehicle),
          const Divider(),
          const Text('मालवाहू वाहने', style: TextStyle(fontWeight: FontWeight.w800)),
          for (final vehicle in goodsFareVehicles) _vehicleRates('goods', vehicle),
          const Divider(),
          const Text('Trip गुणक', style: TextStyle(fontWeight: FontWeight.w800)),
          _generalField('multipliers', 'outstation', 'Outstation multiplier', prefix: '× '),
          _generalField('multipliers', 'roundTrip', 'Round trip multiplier', prefix: '× '),
          const Divider(),
          const Text('अतिरिक्त शुल्क', style: TextStyle(fontWeight: FontWeight.w800)),
          _generalField('fees', 'scheduled', 'Scheduled booking fee'),
          _generalField('fees', 'loading', 'Goods loading fee'),
          _generalField('fees', 'unloading', 'Goods unloading fee'),
          _generalField('fees', 'waitingPerMinute', 'Waiting fee per minute'),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: _saving ? null : _save,
            icon: _saving
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.save_rounded),
            label: Text(_saving ? 'सेव्ह करत आहे...' : 'भाडेदर सेव्ह करा'),
          ),
        ],
      );
    },
  );
}

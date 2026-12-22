import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';

class FareSettingsScreen extends StatefulWidget {
  const FareSettingsScreen({super.key});

  @override
  State<FareSettingsScreen> createState() => _FareSettingsScreenState();
}

class _FareSettingsScreenState extends State<FareSettingsScreen> {
  static const _vehicles = <String, List<String>>{
    'ride': ['Auto', 'Hatchback', 'Sedan', 'SUV', 'Premium'],
    'goods': ['Pickup', 'Mini Truck', 'Truck'],
  };

  static const _defaults = <String, dynamic>{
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
    'fees': {'scheduled': 0, 'loading': 100, 'unloading': 100},
  };

  final _db = FirebaseFirestore.instance;
  final _controllers = <String, TextEditingController>{};
  bool _loading = true;
  bool _saving = false;
  String? _error;
  int _version = 1;

  DocumentReference<Map<String, dynamic>> get _settingsRef =>
      _db.collection('fareSettings').doc('default');

  String _key(String service, String vehicle, String field) =>
      '$service::$vehicle::$field';

  TextEditingController _controller(String key, Object? value) =>
      _controllers.putIfAbsent(
        key,
        () => TextEditingController(text: value.toString()),
      );

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final snapshot = await _settingsRef.get();
      final data = snapshot.data() ?? _defaults;
      _version = (data['version'] as num?)?.toInt() ?? 1;
      final rates = data['rates'] as Map? ?? _defaults['rates'] as Map;
      for (final service in _vehicles.keys) {
        final serviceRates = rates[service] as Map? ?? {};
        for (final vehicle in _vehicles[service]!) {
          final rate = serviceRates[vehicle] as Map? ??
              ((_defaults['rates'] as Map)[service] as Map)[vehicle] as Map;
          for (final field in ['baseFare', 'perKm', 'minimumFare']) {
            _controller(_key(service, vehicle, field), rate[field] ?? 0);
          }
        }
      }
      final multipliers = data['multipliers'] as Map? ?? _defaults['multipliers'] as Map;
      final fees = data['fees'] as Map? ?? _defaults['fees'] as Map;
      for (final field in ['outstation', 'roundTrip']) {
        _controller('multipliers::$field', multipliers[field] ?? 1);
      }
      for (final field in ['scheduled', 'loading', 'unloading']) {
        _controller('fees::$field', fees[field] ?? 0);
      }
    } catch (error) {
      _error = 'भाडेदर लोड झाले नाहीत: $error';
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  double? _number(String key) {
    final value = double.tryParse(_controllers[key]?.text.trim() ?? '');
    if (value == null || !value.isFinite || value < 0) return null;
    return value;
  }

  Future<void> _save() async {
    final values = <String, double>{};
    for (final service in _vehicles.keys) {
      for (final vehicle in _vehicles[service]!) {
        for (final field in ['baseFare', 'perKm', 'minimumFare']) {
          final key = _key(service, vehicle, field);
          final value = _number(key);
          if (value == null) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('सर्व भाडेदर शून्य किंवा त्यापेक्षा जास्त वैध संख्या भरा.')),
            );
            return;
          }
          values[key] = value;
        }
      }
    }
    for (final field in ['outstation', 'roundTrip', 'scheduled', 'loading', 'unloading']) {
      final value = _number(field == 'outstation' || field == 'roundTrip'
          ? 'multipliers::$field' : 'fees::$field');
      if (value == null || ((field == 'outstation' || field == 'roundTrip') && value == 0)) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('गुणक शून्यापेक्षा जास्त आणि शुल्क वैध भरा.')),
        );
        return;
      }
    }

    setState(() => _saving = true);
    try {
      final rates = <String, dynamic>{};
      for (final service in _vehicles.keys) {
        rates[service] = <String, dynamic>{};
        for (final vehicle in _vehicles[service]!) {
          rates[service][vehicle] = {
            'baseFare': values[_key(service, vehicle, 'baseFare')],
            'perKm': values[_key(service, vehicle, 'perKm')],
            'minimumFare': values[_key(service, vehicle, 'minimumFare')],
          };
        }
      }
      await _settingsRef.set({
        'currency': 'INR',
        'version': _version + 1,
        'rates': rates,
        'multipliers': {
          'outstation': _number('multipliers::outstation'),
          'roundTrip': _number('multipliers::roundTrip'),
        },
        'fees': {
          'scheduled': _number('fees::scheduled'),
          'loading': _number('fees::loading'),
          'unloading': _number('fees::unloading'),
        },
        'updatedAt': FieldValue.serverTimestamp(),
        'updatedBy': 'admin',
      });
      _version++;
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('भाडेदर यशस्वीरीत्या सेव्ह झाले. आवृत्ती $_version')),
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
    final key = _key(service, vehicle, field);
    return Expanded(
      child: TextField(
        controller: _controllers[key],
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: InputDecoration(labelText: label, prefixText: '₹ ', border: const OutlineInputBorder()),
      ),
    );
  }

  Widget _numberField(String key, String label, {String suffix = ''}) => TextField(
    controller: _controllers[key],
    keyboardType: const TextInputType.numberWithOptions(decimal: true),
    decoration: InputDecoration(labelText: label, suffixText: suffix, border: const OutlineInputBorder()),
  );

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) return Center(child: Text(_error!));
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text('प्रत्येक वाहनाचे Base Fare, प्रति किलोमीटर दर आणि Minimum Fare सेट करा. बदल फक्त Admin करू शकतो.',
          style: TextStyle(fontSize: 14)),
        const SizedBox(height: 16),
        for (final service in _vehicles.keys) ...[
          Text(service == 'ride' ? 'प्रवासी वाहने' : 'मालवाहू वाहने',
            style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          for (final vehicle in _vehicles[service]!) Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(vehicle, style: const TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 10),
                Row(children: [
                  _rateField(service, vehicle, 'baseFare', 'Base'),
                  const SizedBox(width: 8),
                  _rateField(service, vehicle, 'perKm', 'प्रति km'),
                  const SizedBox(width: 8),
                  _rateField(service, vehicle, 'minimumFare', 'किमान'),
                ]),
              ]),
            ),
          ),
          const SizedBox(height: 12),
        ],
        Text('अतिरिक्त गुणक व शुल्क', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 10),
        _numberField('multipliers::outstation', 'Outstation गुणक', suffix: '×'),
        const SizedBox(height: 10),
        _numberField('multipliers::roundTrip', 'Round Trip गुणक', suffix: '×'),
        const SizedBox(height: 10),
        _numberField('fees::scheduled', 'Scheduled Booking शुल्क'),
        const SizedBox(height: 10),
        _numberField('fees::loading', 'Loading मदत शुल्क'),
        const SizedBox(height: 10),
        _numberField('fees::unloading', 'Unloading मदत शुल्क'),
        const SizedBox(height: 18),
        FilledButton.icon(
          onPressed: _saving ? null : _save,
          icon: _saving
              ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.save_rounded),
          label: Text(_saving ? 'सेव्ह होत आहे...' : 'भाडेदर सेव्ह करा'),
        ),
        const SizedBox(height: 12),
        Text('Settings आवृत्ती: $_version', textAlign: TextAlign.center,
          style: const TextStyle(color: Colors.grey)),
      ],
    );
  }
}

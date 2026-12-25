import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

const String adminBookingUnavailableValue = 'माहिती उपलब्ध नाही';
const String adminGpsUnavailableMessage = 'GPS Location उपलब्ध नाही';

String _firstAvailable(Map<String, dynamic>? data, List<String> keys) {
  if (data == null) return adminBookingUnavailableValue;
  for (final key in keys) {
    final value = data[key];
    if (value != null && value.toString().trim().isNotEmpty) return value.toString().trim();
  }
  return adminBookingUnavailableValue;
}

String adminProfileName(Map<String, dynamic>? profile) =>
    _firstAvailable(profile, ['fullName', 'name', 'displayName', 'username']);

String adminProfilePhone(Map<String, dynamic>? profile) =>
    _firstAvailable(profile, ['mobileNumber', 'mobile', 'phoneNumber', 'phone']);

LatLng? adminGpsPoint(Map<String, dynamic>? location) {
  if (location == null) return null;
  final lat = (location['lat'] as num?)?.toDouble();
  final lng = (location['lng'] as num?)?.toDouble();
  if (lat == null || lng == null || !lat.isFinite || !lng.isFinite) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return LatLng(lat, lng);
}

String adminGpsAccuracyLabel(Map<String, dynamic>? location) {
  final accuracy = (location?['accuracy'] as num?)?.toDouble();
  if (accuracy == null || !accuracy.isFinite || accuracy < 0) return adminBookingUnavailableValue;
  return '${accuracy.toStringAsFixed(1)} मी.';
}

String adminGpsUpdatedAtLabel(Map<String, dynamic>? location) {
  final raw = location?['updatedAt'];
  final date = raw is Timestamp ? raw.toDate() : raw is DateTime ? raw : null;
  if (date == null) return adminBookingUnavailableValue;
  final local = date.toLocal();
  String two(int value) => value.toString().padLeft(2, '0');
  return '${two(local.day)}/${two(local.month)}/${local.year} ${two(local.hour)}:${two(local.minute)}';
}

class AdminBookingDetailsPanel extends StatelessWidget {
  const AdminBookingDetailsPanel({
    super.key, required this.bookingId, required this.booking,
    required this.customerProfile, required this.driverProfile, required this.gpsLocation,
  });

  final String bookingId;
  final Map<String, dynamic> booking;
  final Map<String, dynamic>? customerProfile;
  final Map<String, dynamic>? driverProfile;
  final Map<String, dynamic>? gpsLocation;

  String _value(String key, [String fallback = adminBookingUnavailableValue]) {
    final value = booking[key];
    if (value == null || value.toString().trim().isEmpty) return fallback;
    return value.toString();
  }

  Widget _section(String title, List<Widget> children) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
      const Divider(height: 12),
      ...children,
    ]),
  );

  Widget _row(String label, String value, {bool selectable = false}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Expanded(flex: 4, child: Text(label, style: const TextStyle(fontWeight: FontWeight.w600))),
      const SizedBox(width: 8),
      Expanded(flex: 6, child: selectable
        ? SelectableText(value, textAlign: TextAlign.end)
        : Text(value, textAlign: TextAlign.end)),
    ]),
  );

  @override
  Widget build(BuildContext context) {
    final point = adminGpsPoint(gpsLocation);
    return SingleChildScrollView(child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min,
      children: [
        _section('ग्राहक माहिती', [
          _row('नाव', adminProfileName(customerProfile)),
          _row('मोबाईल', adminProfilePhone(customerProfile), selectable: true),
          _row('Gmail', _value('customerEmail')),
          _row('Customer ID', _value('customerId'), selectable: true),
        ]),
        _section('ड्रायव्हर माहिती', [
          _row('नाव', adminProfileName(driverProfile)),
          _row('मोबाईल', adminProfilePhone(driverProfile), selectable: true),
          _row('Gmail', _value('driverEmail')),
          _row('Driver ID', _value('assignedDriverId'), selectable: true),
          _row('वाहन माहिती', _value('driverVehicle')),
        ]),
        _section('बुकिंग माहिती', [
          _row('Booking ID', bookingId, selectable: true),
          _row('Pickup', _value('pickup')),
          _row('Drop', _value('drop')),
          _row('सेवा', _value('serviceType', 'ride')),
          _row('वाहन', _value('vehicle')),
          _row('अंदाजे भाडे', _value('estimatedFare', '₹—')),
          _row('अंतर', booking['distanceKm'] == null ? adminBookingUnavailableValue : '${booking['distanceKm']} km'),
          _row('तारीख', _value('date')),
          _row('वेळ', _value('time')),
          _row('स्थिती', _value('status')),
          _row('पेमेंट स्थिती', _value('paymentStatus', 'unpaid')),
          _row('Razorpay Order ID', _value('razorpayOrderId'), selectable: true),
          _row('Payment ID', _value('razorpayPaymentId', _value('paymentId')), selectable: true),
        ]),
        _section('GPS लोकेशन', [
          if (point == null)
            const Padding(padding: EdgeInsets.symmetric(vertical: 8),
              child: Text(adminGpsUnavailableMessage, textAlign: TextAlign.center))
          else ...[
            _row('Latitude', point.latitude.toStringAsFixed(6), selectable: true),
            _row('Longitude', point.longitude.toStringAsFixed(6), selectable: true),
            _row('GPS Accuracy', adminGpsAccuracyLabel(gpsLocation)),
            _row('शेवटचे अपडेट', adminGpsUpdatedAtLabel(gpsLocation)),
            const SizedBox(height: 8),
            AdminDriverLocationMap(point: point),
          ],
        ]),
      ],
    ));
  }
}

class AdminDriverLocationMap extends StatelessWidget {
  const AdminDriverLocationMap({super.key, required this.point});
  final LatLng point;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      SizedBox(height: 220, child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: FlutterMap(
          options: MapOptions(initialCenter: point, initialZoom: 15),
          children: [
            TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
              userAgentPackageName: 'in.govehicle.mobile'),
            MarkerLayer(markers: [Marker(point: point, width: 48, height: 52,
              child: const Icon(Icons.directions_car_filled, color: Colors.blue, size: 38))]),
          ],
        ),
      )),
      const Padding(padding: EdgeInsets.only(top: 5),
        child: Text('© OpenStreetMap contributors', textAlign: TextAlign.end,
          style: TextStyle(fontSize: 11, color: Color(0xFF667085)))),
    ],
  );
}

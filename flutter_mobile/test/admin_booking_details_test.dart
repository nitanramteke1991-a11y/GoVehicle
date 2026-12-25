import 'package:flutter_test/flutter_test.dart';
import 'package:latlong2/latlong.dart';
import 'package:govehicle_mobile/admin_booking_details.dart';

void main() {
  test('Admin details resolve a customer profile name and phone from available fields', () {
    expect(adminProfileName({'fullName': 'Asha Patil', 'name': 'Asha'}), 'Asha Patil');
    expect(adminProfilePhone({'mobileNumber': '9876543210'}), '9876543210');
  });

  test('Admin details show a clear fallback when profile fields are missing', () {
    expect(adminProfileName({}), 'माहिती उपलब्ध नाही');
    expect(adminProfilePhone(null), 'माहिती उपलब्ध नाही');
  });

  test('Admin GPS details accept valid coordinates and reject invalid coordinates', () {
    expect(adminGpsPoint({'lat': 19.9, 'lng': 79.1}), const LatLng(19.9, 79.1));
    expect(adminGpsPoint({'lat': 190, 'lng': 79.1}), isNull);
    expect(adminGpsPoint({'lat': 19.9}), isNull);
  });

  test('Admin GPS accuracy and unavailable state are displayed without inventing data', () {
    expect(adminGpsAccuracyLabel({'accuracy': 12.5}), '12.5 मी.');
    expect(adminGpsAccuracyLabel({}), 'माहिती उपलब्ध नाही');
    expect(adminGpsUnavailableMessage, 'GPS Location उपलब्ध नाही');
  });
}

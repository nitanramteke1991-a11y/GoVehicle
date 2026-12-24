import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/app_strings.dart';

void main() {
  test('Marathi is the default language and all ten Indian languages are available', () {
    expect(supportedLanguageCodes, ['mr', 'hi', 'en', 'gu', 'bn', 'pa', 'ta', 'te', 'kn', 'ml']);
    expect(GoVehicleStrings('mr').text('choose_service'), 'सेवा निवडा');
  });

  test('home and booking labels are translated for every selectable language', () {
    for (final language in supportedLanguageCodes) {
      expect(GoVehicleStrings(language).text('choose_service'), isNotEmpty);
      expect(GoVehicleStrings(language).text('passenger_ride'), isNotEmpty);
      expect(GoVehicleStrings(language).text('goods_transport'), isNotEmpty);
      expect(GoVehicleStrings(language).text('pickup_location'), isNotEmpty);
      expect(GoVehicleStrings(language).text('drop_location'), isNotEmpty);
      expect(GoVehicleStrings(language).text('continue'), isNotEmpty);
    }
  });

  test('driver, admin and goods vehicle labels exist in all ten languages', () {
    const keys = [
      'driver_partner', 'available_bookings', 'view_accept_requests',
      'live_trip_navigation', 'earnings_reports', 'vehicle_documents',
      'admin_tools', 'manage_govehicle', 'driver_approvals', 'goods_vehicles',
      'total_bookings', 'no_driver_applications', 'no_goods_vehicle_applications',
      'fare_rates', 'sos_alerts', 'base_fare', 'per_km', 'minimum_fare',
      'extra_multipliers_fees', 'outstation_multiplier', 'round_trip_multiplier',
      'scheduled_booking_fee', 'loading_fee', 'unloading_fee', 'save_fare_rates',
      'emergency_sos_alert', 'open_alerts', 'resolve_alert', 'acknowledge',
      'booking_id', 'booking_status', 'service', 'vehicle', 'date', 'time',
      'estimated_fare', 'payment_status', 'payment_required', 'customer_email',
      'customer_uid', 'driver_email', 'driver_uid', 'trip_started', 'trip_completed',
      'close', 'owner_uid', 'capacity', 'reject', 'loading_error', 'fare_validation', 'fee_validation', 'fare_saved', 'fare_save_failed',
      'fare_settings_intro', 'passenger_vehicles', 'settings_version', 'no_sos_alerts',
      'phone', 'user', 'accepted_at',
      'approve_driver', 'approve_vehicle', 'reject', 'goods_vehicle_intro',
      'vehicle_type', 'vehicle_registration', 'load_capacity', 'my_goods_vehicles',
    ];
    for (final language in supportedLanguageCodes) {
      for (final key in keys) {
        expect(GoVehicleStrings(language).text(key), isNotEmpty, reason: '$key missing for $language');
      }
    }
  });

  test('unknown language falls back to Marathi', () {
    expect(GoVehicleStrings('xx').text('choose_service'), 'सेवा निवडा');
  });
}

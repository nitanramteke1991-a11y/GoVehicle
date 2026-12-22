import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/fare_settings.dart';

void main() {
  test('default Admin fare draft matches the existing GoVehicle fare table', () {
    final draft = createDefaultFareDraft();
    expect(draft['ride.Sedan.baseFare'], '70');
    expect(draft['ride.Sedan.perKm'], '16');
    expect(draft['goods.Truck.minimumFare'], '400');
    expect(draft['multipliers.outstation'], '1.2');
    expect(draft['fees.loading'], '100');
  });

  test('builds a complete INR fare settings document from Admin values', () {
    final settings = buildFareSettingsFromDraft(createDefaultFareDraft());
    expect(settings['currency'], 'INR');
    expect(settings['rates']['ride']['Sedan']['perKm'], 16);
    expect(settings['rates']['goods']['Pickup']['baseFare'], 80);
    expect(settings['multipliers']['roundTrip'], 2);
    expect(settings['fees']['unloading'], 100);
  });

  test('rejects invalid or negative Admin fare values', () {
    final draft = createDefaultFareDraft()..['ride.Sedan.perKm'] = '-2';
    expect(() => buildFareSettingsFromDraft(draft), throwsA(isA<FormatException>()));
    draft['ride.Sedan.perKm'] = 'not-a-number';
    expect(() => buildFareSettingsFromDraft(draft), throwsA(isA<FormatException>()));
  });
  test('supports optional per-vehicle outstation rates without changing local rates', () {
    final draft = createDefaultFareDraft()
      ..['ride.Sedan.outstationPerKm'] = '20';
    final settings = buildFareSettingsFromDraft(draft);
    expect(settings['rates']['ride']['Sedan']['perKm'], 16);
    expect(settings['rates']['ride']['Sedan']['outstationPerKm'], 20);
    expect(settings['rates']['ride']['Hatchback'].containsKey('outstationPerKm'), isFalse);
  });

}

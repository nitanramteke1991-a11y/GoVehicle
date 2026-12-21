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

  test('unknown language falls back to Marathi', () {
    expect(GoVehicleStrings('xx').text('choose_service'), 'सेवा निवडा');
  });
}

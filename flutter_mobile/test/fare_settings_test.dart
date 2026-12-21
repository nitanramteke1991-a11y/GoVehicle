import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/fare_settings.dart';

void main() {
  test('default Admin fare settings cover passenger and goods vehicle classes', () {
    final settings = createDefaultMobileFareSettings();
    final rates = settings['rates'] as Map;
    expect((rates['ride'] as Map).keys, containsAll(['Auto', 'Hatchback', 'Sedan', 'SUV', 'Premium']));
    expect((rates['goods'] as Map).keys, containsAll(['Pickup', 'Mini Truck', 'Truck']));
    expect((settings['fees'] as Map)['waitingPerMinute'], 0);
    expect((settings['multipliers'] as Map)['outstation'], 1.2);
  });
}

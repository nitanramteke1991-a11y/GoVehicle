import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/main.dart';

void main() {
  test('offline driver retains access to My Trips without booking discovery tabs', () {
    expect(driverBookingTabKeys(false), ['my_trips']);
  });

  test('online driver can access passenger, goods, and My Trips tabs', () {
    expect(driverBookingTabKeys(true), ['passenger', 'goods', 'my_trips']);
  });
}

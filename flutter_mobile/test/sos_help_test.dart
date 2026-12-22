import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/sos_help.dart';

void main() {
  test('emergency call action targets the Indian emergency number through the dialer', () {
    expect(emergencyCallUri(), Uri(scheme: 'tel', path: '112'));
  });
}

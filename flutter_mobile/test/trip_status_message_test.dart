import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/trip_status_message.dart';

void main() {
  test('completed booking shows a completion confirmation, not a start message', () {
    expect(
      customerTripStatusMessage('completed'),
      'प्रवास यशस्वीरित्या पूर्ण झाला! ग्राहकाने प्रवासाची पुष्टी केली आहे.',
    );
  });

  test('started booking shows the live trip message', () {
    expect(customerTripStatusMessage('started'), 'तुमचा प्रवास सुरू झाला आहे.');
  });

  test('other statuses do not show a trip completion message', () {
    expect(customerTripStatusMessage('accepted'), isNull);
  });
}

import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/main.dart';

void main() {
  testWidgets('customer can open passenger ride booking', (tester) async {
    await tester.pumpWidget(const GoVehicleApp(role: 'customer'));
    await tester.tap(find.text('Passenger ride'));
    await tester.pumpAndSettle();
    expect(find.text('Book your ride'), findsOneWidget);
    expect(find.text('Pickup location'), findsOneWidget);
    expect(find.text('Drop location'), findsOneWidget);
  });
}

import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/main.dart';

void main() {
  test('passenger booking payload follows the Firestore customer-create contract', () {
    final payload = buildPassengerBookingData(
      customerId: 'customer-123',
      customerEmail: 'customer@example.com',
      pickup: ' Gondpipari ',
      drop: ' Chandrapur ',
      vehicle: 'Sedan',
      now: DateTime(2026, 12, 19, 14, 5),
    );
    expect(payload['customerId'], 'customer-123');
    expect(payload['customerEmail'], 'customer@example.com');
    expect(payload['status'], 'pending');
    expect(payload['assignedDriverId'], isNull);
    expect(payload['service'], 'ride');
    expect(payload['serviceType'], 'ride');
    expect(payload['tripType'], 'local');
    expect(payload['bookingMode'], 'now');
    expect(payload['scheduleAt'], isNull);
    expect(payload['tripPlan'], 'one_way');
    expect(payload['returnAt'], isNull);
    expect(payload['stops'], isEmpty);
    expect(payload['goodsDetails'], isNull);
    expect(payload['paymentRequired'], isTrue);
    expect(payload['paymentStatus'], 'unpaid');
    expect(payload['pickup'], 'Gondpipari');
    expect(payload['drop'], 'Chandrapur');
    expect(payload['vehicle'], 'Sedan');
    expect(payload['date'], '2026-12-19');
    expect(payload['time'], '14:05');
  });

  test('driver acceptance updates only the Firestore-approved ownership fields', () {
    final acceptedAt = DateTime(2026, 12, 19, 15, 30);
    final update = buildDriverAcceptBookingUpdate(
      driverId: 'driver-123',
      driverEmail: 'driver@example.com',
      acceptedAt: acceptedAt,
    );
    expect(update, {
      'status': 'accepted',
      'assignedDriverId': 'driver-123',
      'driverEmail': 'driver@example.com',
      'acceptedAt': acceptedAt,
    });
  });

  testWidgets('customer can open passenger ride booking', (tester) async {
    await tester.pumpWidget(const GoVehicleApp(role: 'customer'));
    await tester.tap(find.text('Passenger ride'));
    await tester.pumpAndSettle();
    expect(find.text('Book your ride'), findsOneWidget);
    expect(find.text('Pickup location'), findsOneWidget);
    expect(find.text('Drop location'), findsOneWidget);
  });
}

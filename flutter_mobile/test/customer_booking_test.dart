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


  test('driver start request asks customer to confirm the trip start', () {
    final at = DateTime(2026, 12, 19, 16, 0);
    expect(buildDriverStartRequestUpdate(
      requestId: '0123456789abcdef0123456789abcdef',
      driverId: 'driver-123',
      requestedAt: at,
    ), {
      'startRequestId': '0123456789abcdef0123456789abcdef',
      'startRequestAt': at,
      'startRequestBy': 'driver-123',
      'customerStartDecision': 'pending',
      'customerStartRespondedAt': null,
    });
  });

  test('customer decision is tied to the exact pending start request', () {
    final at = DateTime(2026, 12, 19, 16, 2);
    expect(buildCustomerStartDecisionUpdate(
      requestId: '0123456789abcdef0123456789abcdef',
      decision: 'confirmed',
      respondedAt: at,
    ), {
      'startRequestId': '0123456789abcdef0123456789abcdef',
      'customerStartDecision': 'confirmed',
      'customerStartRespondedAt': at,
    });
  });

  test('driver starts a trip only after customer confirmation', () {
    final at = DateTime(2026, 12, 19, 16, 5);
    expect(buildDriverStartTripUpdate(at: at), {
      'status': 'started',
      'startedAt': at,
      'updatedAt': at,
    });
  });

  test('driver completes a started passenger trip', () {
    final at = DateTime(2026, 12, 19, 17, 10);
    expect(buildDriverCompleteTripUpdate(at: at), {
      'status': 'completed',
      'updatedAt': at,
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

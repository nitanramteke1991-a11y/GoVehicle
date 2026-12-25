import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/main.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('passenger booking payload follows the Firestore customer-create contract', () {
    final payload = buildPassengerBookingData(
      customerId: 'customer-123',
      customerEmail: 'customer@example.com',
      pickup: ' Gondpipari ',
      drop: ' Chandrapur ',
      vehicle: 'Sedan',
      distanceKm: 12.5,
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
    expect(payload['distanceKm'], 12.5);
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
      'completedAt': at,
      'updatedAt': at,
    });
  });


  test('goods booking payload links the approved vehicle and cargo details', () {
    final payload = buildGoodsBookingData(
      customerId: 'customer-1',
      customerEmail: 'customer@example.com',
      pickup: 'Gondpipari',
      drop: 'Chandrapur',
      vehicle: 'Pickup',
      distanceKm: 24.0,
      goodsVehicleId: 'vehicle-1',
      goodsVehicleOwnerUid: 'driver-1',
      category: 'Furniture',
      weightKg: 450,
      dimensions: '2m x 1m',
      loadingHelp: true,
      unloadingHelp: false,
      now: DateTime(2026, 12, 19, 18, 20),
    );
    expect(payload['service'], 'goods');
    expect(payload['serviceType'], 'goods');
    expect(payload['goodsVehicleId'], 'vehicle-1');
    expect(payload['distanceKm'], 24.0);
    expect(payload['goodsVehicleOwnerUid'], 'driver-1');
    expect(payload['goodsDetails'], {
      'category': 'Furniture',
      'weight': '450',
      'weightKg': 450,
      'dimensions': '2m x 1m',
      'loadingHelp': true,
      'unloadingHelp': false,
    });
    expect(payload['paymentRequired'], true);
    expect(payload['paymentStatus'], 'unpaid');
  });

  test('goods vehicle registration starts pending and offline', () {
    expect(buildGoodsVehicleRegistrationData(
      ownerUid: 'driver-1',
      vehicleType: 'Pickup',
      capacityKg: 750,
      registration: 'MH34AB1234',
    ), {
      'ownerUid': 'driver-1',
      'vehicleType': 'Pickup',
      'capacityKg': 750,
      'registration': 'MH34AB1234',
      'approvalStatus': 'pending',
      'availability': 'offline',
    });
  });


  test('goods delivery marking waits for customer confirmation', () {
    final at = DateTime(2026, 12, 19, 19, 0);
    expect(buildGoodsDeliveryMarkedUpdate(at: at, driverId: 'driver-1'), {
      'deliveryStatus': 'awaiting_customer_confirmation',
      'deliveryMarkedBy': 'driver-1',
      'deliveryMarkedAt': at,
      'updatedAt': at,
    });
  });

  test('customer goods receipt confirmation completes the booking', () {
    final at = DateTime(2026, 12, 19, 19, 15);
    expect(buildGoodsDeliveryConfirmedUpdate(at: at, customerId: 'customer-1'), {
      'deliveryStatus': 'confirmed',
      'deliveryConfirmedBy': 'customer-1',
      'deliveryConfirmedAt': at,
      'status': 'completed',
      'updatedAt': at,
    });
  });

  test('SOS emergency contact validation accepts only a name and 10-digit phone', () {
    expect(isValidEmergencyContact(' Family ', '9876543210'), isTrue);
    expect(isValidEmergencyContact('', '9876543210'), isFalse);
    expect(isValidEmergencyContact('Family', '98765'), isFalse);
    expect(isValidEmergencyContact('Family', '987654321a'), isFalse);
    expect(isValidEmergencyContact('Family', ' 9876543210 '), isTrue);
  });

  test('SOS alert statuses have clear Marathi labels for Admin', () {
    expect(sosAlertStatusLabel('open'), 'नवीन');
    expect(sosAlertStatusLabel('acknowledged'), 'स्वीकारले');
    expect(sosAlertStatusLabel('resolved'), 'निराकरण झाले');
    expect(sosAlertStatusLabel('unexpected'), 'अज्ञात स्थिती');
  });

  test('trip share text contains booking reference and only useful trip details', () {
    final text = buildTripShareText(
      bookingId: 'booking-123',
      booking: {
        'pickup': 'Gondpipari',
        'drop': 'Chandrapur',
        'vehicle': 'Sedan',
        'serviceType': 'ride',
        'date': '2026-12-21',
        'time': '15:30',
        'status': 'started',
        'driverLocation': {'lat': 19.9, 'lng': 79.1},
        'paymentStatus': 'paid',
      },
    );
    expect(text, contains('booking-123'));
    expect(text, contains('Gondpipari'));
    expect(text, contains('Chandrapur'));
    expect(text, contains('Sedan'));
    expect(text, contains('प्रवास सुरू'));
    expect(text, isNot(contains('19.9')));
    expect(text, isNot(contains('paid')));
  });

  test('trip share text handles missing optional booking details safely', () {
    final text = buildTripShareText(
      bookingId: 'booking-456',
      booking: {'pickup': 'Nagpur', 'drop': 'Wardha'},
    );
    expect(text, contains('booking-456'));
    expect(text, contains('Nagpur'));
    expect(text, contains('Wardha'));
  });

  testWidgets('customer can open passenger ride booking in default Marathi', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const GoVehicleApp(role: 'customer'));
    await tester.pumpAndSettle(); // Wait for the saved-language preference to load.
    final passengerCard = find.text('प्रवासी प्रवास').last;
    await tester.scrollUntilVisible(passengerCard, 300, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
    await tester.tap(passengerCard, warnIfMissed: false);
    await tester.pumpAndSettle();
    expect(find.text('प्रवासी गाडी बुक करा'), findsOneWidget);
    expect(find.text('गाडी कुठून घ्यायची?'), findsOneWidget);
    expect(find.text('कुठे जायचे आहे?'), findsOneWidget);
  });

  testWidgets('customer can change the app language and see Hindi labels', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const GoVehicleApp(role: 'customer'));
    await tester.pumpAndSettle(); // Wait for the saved-language preference to load.
    await tester.tap(find.byTooltip('भाषा निवडा'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('हिन्दी').last);
    await tester.pumpAndSettle();
    final chooseService = find.text('सेवा चुनें');
    await tester.scrollUntilVisible(chooseService, 300, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
    expect(chooseService, findsOneWidget);
    expect(find.text('यात्री यात्रा'), findsWidgets);
  });
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:latlong2/latlong.dart';

import 'package:govehicle_mobile/booking_map.dart';

void main() {
  testWidgets('booking map shows pickup, drop and OpenStreetMap attribution', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(
        body: BookingMap(
          pickup: LatLng(19.9, 79.1),
          drop: LatLng(20.1, 79.3),
          routeGeometry: [
            LatLng(19.9, 79.1),
            LatLng(20.0, 79.2),
            LatLng(20.1, 79.3),
          ],
        ),
      ),
    ));

    expect(find.text('© OpenStreetMap contributors'), findsOneWidget);
    expect(find.byTooltip('Pickup'), findsOneWidget);
    expect(find.byTooltip('Drop'), findsOneWidget);
  });
}

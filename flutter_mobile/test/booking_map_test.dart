import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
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
    expect(find.text('Pickup'), findsOneWidget);
    expect(find.text('Drop'), findsOneWidget);
  });

  testWidgets('live tracking recenters the map when a new GPS point arrives', (tester) async {
    final controller = MapController();
    const first = LatLng(19.9, 79.1);
    const second = LatLng(20.0, 79.2);
    const key = ValueKey('live-tracking');

    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: LiveTripTrackingCard(
          key: key,
          driverLocation: first,
          updatedAt: DateTime(2026, 12, 27, 8),
          now: DateTime(2026, 12, 27, 8, 1),
          mapController: controller,
        ),
      ),
    ));
    await tester.pump();

    expect(controller.camera.center.latitude, closeTo(first.latitude, 0.0001));
    expect(controller.camera.center.longitude, closeTo(first.longitude, 0.0001));

    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: LiveTripTrackingCard(
          key: key,
          driverLocation: second,
          updatedAt: DateTime(2026, 12, 27, 8, 1),
          now: DateTime(2026, 12, 27, 8, 1, 1),
          mapController: controller,
        ),
      ),
    ));
    await tester.pump();

    expect(controller.camera.center.latitude, closeTo(second.latitude, 0.0001));
    expect(controller.camera.center.longitude, closeTo(second.longitude, 0.0001));
    expect(find.textContaining('GPS अचूकता'), findsNothing);
  });

}

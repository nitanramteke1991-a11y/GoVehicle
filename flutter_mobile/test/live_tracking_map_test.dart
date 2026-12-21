import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/live_tracking_map.dart';
import 'package:latlong2/latlong.dart';

void main() {
  testWidgets('customer live map shows the driver marker and OSM attribution', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(
        body: SizedBox(
          height: 300,
          child: LiveTrackingMap(
            driverLocation: LatLng(19.6615, 79.7292),
            showTiles: false,
          ),
        ),
      ),
    ));
    expect(find.text('© OpenStreetMap contributors'), findsOneWidget);
    expect(find.byIcon(Icons.directions_car_rounded), findsOneWidget);
  });
}

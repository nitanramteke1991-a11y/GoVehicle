import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/booking_map.dart';
import 'package:latlong2/latlong.dart';

void main() {
  testWidgets('booking map shows pickup, drop and required OpenStreetMap attribution', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(body: SizedBox(height: 320, child: BookingMap(
        pickup: LatLng(19.6615, 79.7292),
        drop: LatLng(19.7, 79.8),
        showTiles: false,
      ))),
    ));
    expect(find.text('© OpenStreetMap contributors'), findsOneWidget);
    expect(find.byIcon(Icons.trip_origin), findsOneWidget);
    expect(find.byIcon(Icons.location_on), findsOneWidget);
  });
}

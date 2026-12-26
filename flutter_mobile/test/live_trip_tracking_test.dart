import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import 'package:govehicle_mobile/booking_map.dart';

void main() {
  testWidgets('shows the driver marker and OpenStreetMap attribution for fresh location', (tester) async {
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: LiveTripTrackingCard(
          driverLocation: LatLng(19.9, 79.1),
          updatedAt: DateTime(2026, 12, 21, 12),
          accuracyMeters: 7.5,
          now: DateTime(2026, 12, 21, 12, 1),
        ),
      ),
    ));

    expect(find.byType(FlutterMap), findsOneWidget);
    expect(find.text('© OpenStreetMap contributors'), findsOneWidget);
    expect(find.textContaining('Live Location'), findsOneWidget);
    expect(find.text('GPS अचूकता: ±7.5 मीटर'), findsOneWidget);
  });

  testWidgets('shows a stale-location warning when updates are old', (tester) async {
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: LiveTripTrackingCard(
          driverLocation: LatLng(19.9, 79.1),
          updatedAt: DateTime(2026, 12, 21, 11, 50),
          now: DateTime(2026, 12, 21, 12),
        ),
      ),
    ));

    expect(find.textContaining('अपडेट होत नाही'), findsOneWidget);
    expect(find.byType(FlutterMap), findsNothing);
  });

  testWidgets('shows an unavailable message before the first driver location arrives', (tester) async {
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: LiveTripTrackingCard(
          driverLocation: null,
          updatedAt: null,
          now: DateTime(2026, 12, 21, 12),
        ),
      ),
    ));

    expect(find.textContaining('अजून उपलब्ध नाही'), findsOneWidget);
  });

  testWidgets('automatically changes to a stale warning when location updates stop', (tester) async {
    var currentTime = DateTime(2026, 12, 21, 12);
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: LiveTripTrackingCard(
          driverLocation: LatLng(19.9, 79.1),
          updatedAt: currentTime,
          clock: () => currentTime,
        ),
      ),
    ));

    expect(find.byType(FlutterMap), findsOneWidget);
    currentTime = currentTime.add(const Duration(minutes: 3));
    await tester.pump(const Duration(seconds: 15));
    expect(find.textContaining('अपडेट होत नाही'), findsOneWidget);
    expect(find.byType(FlutterMap), findsNothing);
  });
}

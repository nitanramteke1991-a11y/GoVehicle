import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/main.dart';

void main() {
  testWidgets('Customer, Driver and Admin use the same uncropped home banner', (tester) async {
    for (final role in ['customer', 'driver', 'admin']) {
      await tester.pumpWidget(MaterialApp(
        home: HomeScreen(role: role, title: 'GoVehicle'),
      ));
      await tester.pump();

      final banner = tester.widget<Image>(find.byWidgetPredicate(
        (widget) =>
            widget is Image &&
            widget.image is AssetImage &&
            (widget.image as AssetImage).assetName == 'assets/govehicle_home_banner.png',
      ));

      expect(banner.fit, BoxFit.contain, reason: '$role banner must not be cropped');
    }
  });
}

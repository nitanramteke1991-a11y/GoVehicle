import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/payment_checkout.dart';

void main() {
  testWidgets('shows a centered success confirmation after verified payment', (tester) async {
    await tester.pumpWidget(MaterialApp(
      home: Builder(
        builder: (context) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () => showPaymentSuccessDialog(context),
              child: const Text('Show success'),
            ),
          ),
        ),
      ),
    ));

    await tester.tap(find.text('Show success'));
    await tester.pumpAndSettle();

    expect(find.text('पेमेंट यशस्वी झाले!'), findsOneWidget);
    expect(find.text('तुमचे पेमेंट सुरक्षितपणे प्राप्त झाले आहे.'), findsOneWidget);
    expect(find.text('ठीक आहे'), findsOneWidget);
    expect(find.byIcon(Icons.check_circle_rounded), findsOneWidget);
  });
}

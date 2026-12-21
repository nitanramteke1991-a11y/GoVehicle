import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';

import 'payment_api.dart';

class RazorpayCheckout {
  String _fareLineLabel(String key) => switch (key) {
    'baseFare' => 'बेस भाडे',
    'distanceFare' => 'अंतराचे भाडे',
    'minimumFareAdjustment' => 'किमान भाडे समायोजन',
    'scheduledFee' => 'नियोजित बुकिंग शुल्क',
    'loadingFee' => 'लोडिंग शुल्क',
    'unloadingFee' => 'अनलोडिंग शुल्क',
    'waitingFee' => 'प्रतीक्षा शुल्क',
    _ => key,
  };

  Future<bool> pay({
    required BuildContext context,
    required User user,
    required String bookingId,
  }) async {
    final api = PaymentApi();
    final order = await api.createOrder(bookingId);
    if (!context.mounted) return false;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('पेमेंटपूर्वी भाडे तपासा'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('एकूण भाडे: ₹${order.quote?.totalFare ?? (order.amount / 100).round()}',
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
            if (order.quote != null) ...[
              const SizedBox(height: 8),
              Text('अंतर: ${order.quote!.distanceKm.toStringAsFixed(1)} km'),
              Text('दर आवृत्ती: ${order.quote!.settingsVersion}'),
              for (final entry in order.quote!.breakdown.entries)
                if (entry.value is num && (entry.value as num) > 0)
                  Text('${_fareLineLabel(entry.key)}: ₹${(entry.value as num).round()}'),
            ],
            const SizedBox(height: 8),
            const Text('ही रक्कम सर्व्हरने पुन्हा तपासली आहे. पुढे गेल्यावर Razorpay पेमेंट उघडेल.'),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('आता नको')),
          FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: const Text('पेमेंट सुरू करा')),
        ],
      ),
    );
    if (confirmed != true) return false;
    final razorpay = Razorpay();
    final completer = Completer<void>();

    razorpay.on(Razorpay.EVENT_PAYMENT_SUCCESS, (PaymentSuccessResponse response) async {
      if (completer.isCompleted) return;
      try {
        final paymentId = response.paymentId;
        final responseOrderId = response.orderId;
        final signature = response.signature;
        if (paymentId == null || responseOrderId == null || signature == null) {
          throw const PaymentApiException('Razorpay कडून अपूर्ण पेमेंट प्रतिसाद मिळाला.');
        }
        if (responseOrderId != order.orderId) {
          throw const PaymentApiException('पेमेंट ऑर्डर जुळत नाही.');
        }
        await api.verifyPayment(
          bookingId: bookingId,
          orderId: responseOrderId,
          paymentId: paymentId,
          signature: signature,
        );
        if (!completer.isCompleted) completer.complete();
      } catch (error) {
        if (!completer.isCompleted) completer.completeError(error);
      }
    });

    razorpay.on(Razorpay.EVENT_PAYMENT_ERROR, (PaymentFailureResponse response) {
      if (!completer.isCompleted) {
        completer.completeError(
          StateError(response.message ?? 'पेमेंट पूर्ण झाले नाही. पुन्हा प्रयत्न करा.'),
        );
      }
    });

    try {
      razorpay.open({
        'key': order.keyId,
        'amount': order.amount,
        'currency': order.currency,
        'order_id': order.orderId,
        'name': 'GoVehicle',
        'description': 'Booking $bookingId',
        'prefill': {
          'name': order.customerName,
          'email': order.customerEmail.isNotEmpty ? order.customerEmail : user.email ?? '',
          'contact': order.customerPhone,
        },
        'theme': {'color': '#155EEF'},
      });
      await completer.future;
      return true;
    } finally {
      razorpay.clear();
    }
  }
}

class PayForBookingButton extends StatefulWidget {
  const PayForBookingButton({
    super.key,
    required this.user,
    required this.bookingId,
  });

  final User user;
  final String bookingId;

  @override
  State<PayForBookingButton> createState() => _PayForBookingButtonState();
}

class _PayForBookingButtonState extends State<PayForBookingButton> {
  bool paying = false;

  @override
  Widget build(BuildContext context) {
    return FilledButton.icon(
      onPressed: paying ? null : () async {
        setState(() => paying = true);
        try {
          final paid = await RazorpayCheckout().pay(context: context, user: widget.user, bookingId: widget.bookingId);
          if (mounted && paid) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('पेमेंट यशस्वी! सर्व्हरकडून पडताळणी पूर्ण झाली.')),
            );
          } else if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('पेमेंट सुरू केलेले नाही.')));
          }
        } catch (error) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text('पेमेंट पूर्ण झाले नाही: $error')),
            );
          }
        } finally {
          if (mounted) setState(() => paying = false);
        }
      },
      icon: paying
          ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
          : const Icon(Icons.lock_rounded),
      label: Text(paying ? 'पेमेंट सुरू आहे...' : 'Pay now'),
    );
  }
}

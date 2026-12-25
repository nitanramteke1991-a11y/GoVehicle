import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';

import 'payment_api.dart';

/// Shows a clear, centered confirmation only after the backend verifies payment.
Future<void> showPaymentSuccessDialog(BuildContext context) {
  return showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (dialogContext) => AlertDialog(
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.check_circle_rounded, color: Color(0xFF16A34A), size: 68),
          const SizedBox(height: 16),
          const Text(
            'पेमेंट यशस्वी झाले!',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 10),
          const Text(
            'तुमचे पेमेंट सुरक्षितपणे प्राप्त झाले आहे.',
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 4),
          const Text(
            'बुकिंगची माहिती My Bookings मध्ये पाहू शकता.',
            textAlign: TextAlign.center,
          ),
        ],
      ),
      actionsAlignment: MainAxisAlignment.center,
      actions: [
        FilledButton(
          onPressed: () => Navigator.of(dialogContext).pop(),
          child: const Text('ठीक आहे'),
        ),
      ],
    ),
  );
}

class RazorpayCheckout {
  Future<void> pay({
    required BuildContext context,
    required User user,
    required String bookingId,
  }) async {
    final api = PaymentApi();
    final order = await api.createOrder(bookingId);
    if (!context.mounted) throw StateError('पेमेंट स्क्रीन उपलब्ध नाही.');
    final confirmed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) => AlertDialog(
        title: const Text('अंतिम भाडे पुष्टी करा'),
        content: Text('या बुकिंगसाठी सर्व्हरने निश्चित केलेले भाडे ₹${(order.amount / 100).toStringAsFixed(2)} आहे. पुढे जाऊन Razorpay पेमेंट करायचे आहे का?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('रद्द करा'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('पेमेंट करा'),
          ),
        ],
      ),
    );
    if (confirmed != true) throw StateError('तुम्ही पेमेंट सुरू करण्यापूर्वी रद्द केले.');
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
        try {
          await api.verifyPayment(
            bookingId: bookingId,
            orderId: responseOrderId,
            paymentId: paymentId,
            signature: signature,
          );
        } catch (verifyError) {
          // Razorpay can capture the payment even when the checkout verification
          // callback races with a booking/order update. Reconcile only through
          // the authenticated server endpoint, which checks ownership, captured
          // status, amount, currency, and the Razorpay order's booking notes.
          try {
            await api.reconcileCapturedPayment(bookingId, paymentId);
          } catch (reconcileError) {
            throw PaymentApiException(
              'पेमेंट Razorpay मध्ये Captured आहे; पण GoVehicle पडताळणी पूर्ण झाली नाही. Verify: $verifyError; Reconcile: $reconcileError',
            );
          }
        }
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
        // Keep the root navigator alive as the booking stream can remove this
        // button immediately after the backend marks the payment as paid.
        final rootNavigator = Navigator.of(context, rootNavigator: true);
        setState(() => paying = true);
        try {
          await RazorpayCheckout().pay(context: context, user: widget.user, bookingId: widget.bookingId);
          if (rootNavigator.mounted) {
            await showPaymentSuccessDialog(rootNavigator.context);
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


class ReconcileCapturedPaymentButton extends StatefulWidget {
  const ReconcileCapturedPaymentButton({
    super.key,
    required this.bookingId,
  });

  final String bookingId;

  @override
  State<ReconcileCapturedPaymentButton> createState() => _ReconcileCapturedPaymentButtonState();
}

class _ReconcileCapturedPaymentButtonState extends State<ReconcileCapturedPaymentButton> {
  bool checking = false;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: checking ? null : () async {
        final rootNavigator = Navigator.of(context, rootNavigator: true);
        setState(() => checking = true);
        try {
          final controller = TextEditingController();
          final paymentId = await showDialog<String>(
            context: context,
            builder: (dialogContext) => AlertDialog(
              title: const Text('आधीचे पेमेंट तपासा'),
              content: TextField(
                controller: controller,
                autofocus: true,
                decoration: const InputDecoration(
                  labelText: 'Razorpay Payment ID',
                  hintText: 'pay_...',
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(dialogContext).pop(),
                  child: const Text('रद्द करा'),
                ),
                FilledButton(
                  onPressed: () => Navigator.of(dialogContext).pop(controller.text.trim()),
                  child: const Text('पडताळणी करा'),
                ),
              ],
            ),
          );
          controller.dispose();
          if (paymentId == null || paymentId.isEmpty) return;
          await PaymentApi().reconcileCapturedPayment(widget.bookingId, paymentId);
          if (rootNavigator.mounted) {
            await showPaymentSuccessDialog(rootNavigator.context);
          }
        } catch (error) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text('पेमेंट पडताळता आले नाही: $error')),
            );
          }
        } finally {
          if (mounted) setState(() => checking = false);
        }
      },
      icon: checking
          ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
          : const Icon(Icons.verified_user_outlined),
      label: Text(checking ? 'पेमेंट तपासत आहे...' : 'आधीचे पेमेंट तपासा'),
    );
  }
}

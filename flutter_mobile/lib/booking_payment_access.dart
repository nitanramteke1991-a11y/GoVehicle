/// A booking is visible/claimable by a driver only after required payment is verified.
/// Legacy bookings that did not require in-app payment remain eligible.
bool isDriverBookableBooking(Map<String, dynamic> booking) {
  if (booking['status'] != 'pending') return false;
  if (booking['assignedDriverId'] != null) return false;
  return booking['paymentRequired'] != true || booking['paymentStatus'] == 'paid';
}


/// Customers can retry payment for pending bookings and reconcile a captured
/// payment after a trip completes before the payment callback is recorded.
bool canCustomerPayForBooking(Map<String, dynamic> booking) {
  final status = booking['status'];
  final paymentStatus = booking['paymentStatus'] ?? 'unpaid';
  return booking['paymentRequired'] == true
      && (status == 'pending' || status == 'completed')
      && (paymentStatus == 'unpaid' || paymentStatus == 'created');
}

/// A captured-payment reconciliation action is shown only when the server-side
/// Razorpay order reference is available for the booking.
bool canCustomerReconcilePayment(Map<String, dynamic> booking) {
  final orderId = booking['razorpayOrderId'];
  final amount = booking['paymentAmountPaise'];
  return canCustomerPayForBooking(booking)
      && orderId is String
      && orderId.isNotEmpty
      && amount is num
      && amount > 0;
}

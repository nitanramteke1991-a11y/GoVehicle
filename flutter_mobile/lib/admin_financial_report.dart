class AdminFinancialSummary {
  const AdminFinancialSummary({
    required this.bookingCount,
    required this.paidBookingCount,
    required this.pendingPaymentCount,
    required this.paidAmountRupees,
    required this.refundedAmountRupees,
    required this.pendingRefundAmountRupees,
    required this.netReceivedAmountRupees,
    required this.platformCommissionRupees,
    required this.ownerPayableRupees,
  });

  final int bookingCount;
  final int paidBookingCount;
  final int pendingPaymentCount;
  final double paidAmountRupees;
  final double refundedAmountRupees;
  final double pendingRefundAmountRupees;
  final double netReceivedAmountRupees;
  final double platformCommissionRupees;
  final double ownerPayableRupees;

  factory AdminFinancialSummary.fromBookings(
    Iterable<Map<String, dynamic>> bookings,
  ) {
    var bookingCount = 0;
    var paidBookingCount = 0;
    var pendingPaymentCount = 0;
    var paidAmountPaise = 0;
    var refundedAmountPaise = 0;
    var pendingRefundAmountPaise = 0;
    var commission = 0.0;
    var ownerPayable = 0.0;

    for (final booking in bookings) {
      bookingCount++;
      final status = booking['paymentStatus']?.toString() ?? 'unpaid';
      if (status == 'paid') {
        paidBookingCount++;
        final amount = booking['paymentAmountPaise'];
        final validAmount = amount is num && amount >= 0 ? amount.round() : 0;
        paidAmountPaise += validAmount;
        final refundStatus = booking['refundStatus']?.toString() ?? '';
        if (refundStatus == 'refunded') {
          refundedAmountPaise += validAmount;
        } else if (refundStatus == 'processing' || refundStatus == 'needs_reconciliation') {
          pendingRefundAmountPaise += validAmount;
        } else {
          final commissionAmount = booking['commissionAmount'];
          if (commissionAmount is num && commissionAmount >= 0) {
            commission += commissionAmount.toDouble();
          }
          final payable = booking['ownerPayableAmount'];
          if (payable is num && payable >= 0) {
            ownerPayable += payable.toDouble();
          }
        }
      } else if (status == 'unpaid' || status == 'created') {
        pendingPaymentCount++;
      }
    }

    final netReceivedPaise = paidAmountPaise - refundedAmountPaise;
    return AdminFinancialSummary(
      bookingCount: bookingCount,
      paidBookingCount: paidBookingCount,
      pendingPaymentCount: pendingPaymentCount,
      paidAmountRupees: paidAmountPaise / 100,
      refundedAmountRupees: refundedAmountPaise / 100,
      pendingRefundAmountRupees: pendingRefundAmountPaise / 100,
      netReceivedAmountRupees: netReceivedPaise / 100,
      platformCommissionRupees: commission,
      ownerPayableRupees: ownerPayable,
    );
  }
}

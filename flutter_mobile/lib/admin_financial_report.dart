class AdminFinancialSummary {
  const AdminFinancialSummary({
    required this.bookingCount,
    required this.paidBookingCount,
    required this.pendingPaymentCount,
    required this.paidAmountRupees,
    required this.refundedBookingCount,
    required this.refundedAmountRupees,
    required this.netReceivedRupees,
    required this.platformCommissionRupees,
    required this.ownerPayableRupees,
  });

  final int bookingCount;
  final int paidBookingCount;
  final int pendingPaymentCount;
  final double paidAmountRupees;
  final int refundedBookingCount;
  final double refundedAmountRupees;
  final double netReceivedRupees;
  final double platformCommissionRupees;
  final double ownerPayableRupees;

  factory AdminFinancialSummary.fromBookings(
    Iterable<Map<String, dynamic>> bookings,
  ) {
    var bookingCount = 0;
    var paidBookingCount = 0;
    var pendingPaymentCount = 0;
    var paidAmountPaise = 0;
    var refundedBookingCount = 0;
    var refundedAmountPaise = 0;
    var commission = 0.0;
    var ownerPayable = 0.0;

    for (final booking in bookings) {
      bookingCount++;
      final status = booking['paymentStatus']?.toString() ?? 'unpaid';
      if (status == 'paid') {
        paidBookingCount++;
        final amount = booking['paymentAmountPaise'];
        final capturedAmount = booking['capturedAmountPaise'] ?? amount;
        if (capturedAmount is num && capturedAmount >= 0) {
          paidAmountPaise += capturedAmount.round();
        }
        final isRefunded = booking['refundStatus'] == 'refunded';
        if (isRefunded) {
          refundedBookingCount++;
          final refundAmount = booking['refundedAmountPaise'] ?? amount;
          if (refundAmount is num && refundAmount >= 0) {
            refundedAmountPaise += refundAmount.round();
          }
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

    return AdminFinancialSummary(
      bookingCount: bookingCount,
      paidBookingCount: paidBookingCount,
      pendingPaymentCount: pendingPaymentCount,
      paidAmountRupees: paidAmountPaise / 100,
      refundedBookingCount: refundedBookingCount,
      refundedAmountRupees: refundedAmountPaise / 100,
      netReceivedRupees: (paidAmountPaise - refundedAmountPaise) / 100,
      platformCommissionRupees: commission,
      ownerPayableRupees: ownerPayable,
    );
  }
}

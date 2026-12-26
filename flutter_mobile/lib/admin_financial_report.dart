class AdminFinancialSummary {
  const AdminFinancialSummary({
    required this.bookingCount,
    required this.paidBookingCount,
    required this.pendingPaymentCount,
    required this.paidAmountRupees,
    required this.platformCommissionRupees,
    required this.ownerPayableRupees,
  });

  final int bookingCount;
  final int paidBookingCount;
  final int pendingPaymentCount;
  final double paidAmountRupees;
  final double platformCommissionRupees;
  final double ownerPayableRupees;

  factory AdminFinancialSummary.fromBookings(
    Iterable<Map<String, dynamic>> bookings,
  ) {
    var bookingCount = 0;
    var paidBookingCount = 0;
    var pendingPaymentCount = 0;
    var paidAmountPaise = 0;
    var commission = 0.0;
    var ownerPayable = 0.0;

    for (final booking in bookings) {
      bookingCount++;
      final status = booking['paymentStatus']?.toString() ?? 'unpaid';
      if (status == 'paid') {
        paidBookingCount++;
        final amount = booking['paymentAmountPaise'];
        if (amount is num && amount >= 0) {
          paidAmountPaise += amount.round();
        }
        final commissionAmount = booking['commissionAmount'];
        if (commissionAmount is num && commissionAmount >= 0) {
          commission += commissionAmount.toDouble();
        }
        final payable = booking['ownerPayableAmount'];
        if (payable is num && payable >= 0) {
          ownerPayable += payable.toDouble();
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
      platformCommissionRupees: commission,
      ownerPayableRupees: ownerPayable,
    );
  }
}

import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/admin_financial_report.dart';

void main() {
  group('AdminFinancialSummary.fromBookings', () {
    test('counts only captured payments in received, commission and payable totals', () {
      final summary = AdminFinancialSummary.fromBookings([
        {
          'paymentStatus': 'paid',
          'paymentAmountPaise': 25000,
          'commissionAmount': 25.0,
          'ownerPayableAmount': 225.0,
        },
        {
          'paymentStatus': 'created',
          'paymentAmountPaise': 10000,
          'commissionAmount': 10.0,
          'ownerPayableAmount': 90.0,
        },
        {'paymentStatus': 'unpaid'},
      ]);

      expect(summary.bookingCount, 3);
      expect(summary.paidBookingCount, 1);
      expect(summary.pendingPaymentCount, 2);
      expect(summary.paidAmountRupees, 250.0);
      expect(summary.refundedAmountRupees, 0);
      expect(summary.pendingRefundAmountRupees, 0);
      expect(summary.netReceivedAmountRupees, 250.0);
      expect(summary.platformCommissionRupees, 25.0);
      expect(summary.ownerPayableRupees, 225.0);
    });

    test('deducts completed full refunds and excludes them from commission and owner payable', () {
      final summary = AdminFinancialSummary.fromBookings([
        {
          'paymentStatus': 'paid',
          'paymentAmountPaise': 25000,
          'commissionAmount': 25.0,
          'ownerPayableAmount': 225.0,
          'refundStatus': 'refunded',
        },
        {
          'paymentStatus': 'paid',
          'paymentAmountPaise': 10000,
          'commissionAmount': 10.0,
          'ownerPayableAmount': 90.0,
          'refundStatus': 'processing',
        },
        {
          'paymentStatus': 'paid',
          'paymentAmountPaise': 5000,
          'commissionAmount': 5.0,
          'ownerPayableAmount': 45.0,
        },
      ]);

      expect(summary.paidAmountRupees, 400.0);
      expect(summary.refundedAmountRupees, 250.0);
      expect(summary.pendingRefundAmountRupees, 100.0);
      expect(summary.netReceivedAmountRupees, 150.0);
      expect(summary.platformCommissionRupees, 5.0);
      expect(summary.ownerPayableRupees, 45.0);
    });

    test('does not add missing or invalid financial fields', () {
      final summary = AdminFinancialSummary.fromBookings([
        {
          'paymentStatus': 'paid',
          'paymentAmountPaise': -100,
          'commissionAmount': 'not-a-number',
          'ownerPayableAmount': null,
        },
        {'paymentStatus': 'failed', 'paymentAmountPaise': 99900},
      ]);

      expect(summary.paidBookingCount, 1);
      expect(summary.paidAmountRupees, 0);
      expect(summary.refundedAmountRupees, 0);
      expect(summary.pendingRefundAmountRupees, 0);
      expect(summary.netReceivedAmountRupees, 0);
      expect(summary.platformCommissionRupees, 0);
      expect(summary.ownerPayableRupees, 0);
      expect(summary.pendingPaymentCount, 0);
    });
  });
}

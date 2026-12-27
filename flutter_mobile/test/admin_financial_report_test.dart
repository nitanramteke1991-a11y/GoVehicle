import 'package:flutter_test/flutter_test.dart';
import 'package:govehicle_mobile/admin_financial_report.dart';

void main() {
  group('AdminFinancialSummary.fromBookings', () {
    test('counts only captured payments in received, commission and payable totals', () {
      final summary = AdminFinancialSummary.fromBookings([
        {
          'paymentStatus': 'paid',
          'paymentAmountPaise': 25000,
          'capturedAmountPaise': 26250,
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
      expect(summary.paidAmountRupees, 262.5);
      expect(summary.platformCommissionRupees, 25.0);
      expect(summary.ownerPayableRupees, 225.0);
    });

    test('reconciles full refunds and removes refunded commission and owner payable', () {
      final summary = AdminFinancialSummary.fromBookings([
        {
          'paymentStatus': 'paid',
          'paymentAmountPaise': 25000,
          'capturedAmountPaise': 26250,
          'commissionAmount': 25.0,
          'ownerPayableAmount': 225.0,
          'refundStatus': 'refunded',
          'refundedAmountPaise': 26250,
        },
        {
          'paymentStatus': 'paid',
          'paymentAmountPaise': 40000,
          'capturedAmountPaise': 42000,
          'commissionAmount': 40.0,
          'ownerPayableAmount': 360.0,
          'refundStatus': 'not_requested',
        },
      ]);

      expect(summary.paidBookingCount, 2);
      expect(summary.refundedBookingCount, 1);
      expect(summary.paidAmountRupees, 682.5);
      expect(summary.refundedAmountRupees, 262.5);
      expect(summary.netReceivedRupees, 420.0);
      expect(summary.platformCommissionRupees, 40.0);
      expect(summary.ownerPayableRupees, 360.0);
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
      expect(summary.platformCommissionRupees, 0);
      expect(summary.ownerPayableRupees, 0);
      expect(summary.pendingPaymentCount, 0);
    });
  });
}

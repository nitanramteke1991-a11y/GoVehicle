'use strict';

function getRefundEligibility(booking) {
  if (!booking || booking.paymentStatus !== 'paid') return { eligible: false, reason: 'payment_not_paid' };
  if (typeof booking.razorpayPaymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(booking.razorpayPaymentId)) {
    return { eligible: false, reason: 'payment_id_missing' };
  }
  if (booking.refundStatus === 'refunded' || booking.refundStatus === 'processing' ||
      booking.refundStatus === 'needs_reconciliation') {
    return { eligible: false, reason: 'refund_already_started' };
  }
  return { eligible: true, reason: null };
}

function buildRefundRecord({ bookingId, paymentId, adminUid, createdAt }) {
  if (![bookingId, paymentId, adminUid].every(value => typeof value === 'string' && value.trim())) {
    throw new TypeError('bookingId, paymentId and adminUid are required.');
  }
  return {
    bookingId,
    paymentId,
    requestedBy: adminUid,
    status: 'processing',
    createdAt
  };
}

module.exports = { getRefundEligibility, buildRefundRecord };

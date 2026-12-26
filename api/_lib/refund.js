'use strict';

function getRefundEligibility(booking) {
  if (!booking || booking.paymentStatus !== 'paid') return { eligible: false, reason: 'payment_not_paid' };
  if (typeof booking.razorpayPaymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(booking.razorpayPaymentId) ||
      typeof booking.razorpayOrderId !== 'string' || !/^order_[A-Za-z0-9]+$/.test(booking.razorpayOrderId) ||
      !Number.isSafeInteger(booking.paymentAmountPaise) || booking.paymentAmountPaise < 1) {
    return { eligible: false, reason: 'payment_reference_invalid' };
  }
  if (booking.refundStatus === 'refunded' || booking.refundStatus === 'processing' ||
      booking.refundStatus === 'failed' || booking.refundStatus === 'needs_reconciliation') {
    return { eligible: false, reason: 'refund_already_started' };
  }
  return { eligible: true, reason: null };
}

function mapRazorpayRefundStatus(status) {
  if (status === 'processed') return 'refunded';
  if (status === 'pending') return 'processing';
  if (status === 'failed') return 'failed';
  return null;
}

function resolveRefundStatus(currentStatus, incomingStatus) {
  const incoming = mapRazorpayRefundStatus(incomingStatus) || incomingStatus;
  if (!['processing', 'refunded', 'failed', 'needs_reconciliation'].includes(incoming)) return null;
  if (currentStatus === 'refunded' || currentStatus === 'failed') return currentStatus;
  return incoming;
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

module.exports = { getRefundEligibility, mapRazorpayRefundStatus, resolveRefundStatus, buildRefundRecord };

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getRefundEligibility, mapRazorpayRefundStatus, resolveRefundStatus, buildRefundRecord } = require('../api/_lib/refund');

test('refunds require a paid booking and a valid Razorpay payment ID', () => {
  assert.deepEqual(getRefundEligibility({ paymentStatus: 'created' }), {
    eligible: false, reason: 'payment_not_paid'
  });
  assert.deepEqual(getRefundEligibility({ paymentStatus: 'paid' }), {
    eligible: false, reason: 'payment_reference_invalid'
  });
  assert.deepEqual(getRefundEligibility({ paymentStatus: 'paid', razorpayPaymentId: 'pay_123' }), {
    eligible: false, reason: 'payment_reference_invalid'
  });
  assert.deepEqual(getRefundEligibility({ paymentStatus: 'paid', razorpayPaymentId: 'pay_123', razorpayOrderId: 'order_123', paymentAmountPaise: 10000 }), {
    eligible: true, reason: null
  });
});

test('processing, refunded and uncertain refunds cannot be automatically repeated', () => {
  for (const refundStatus of ['processing', 'refunded', 'failed', 'needs_reconciliation']) {
    assert.deepEqual(getRefundEligibility({
      paymentStatus: 'paid', razorpayPaymentId: 'pay_123', razorpayOrderId: 'order_123', paymentAmountPaise: 10000, refundStatus
    }), { eligible: false, reason: 'refund_already_started' });
  }
});

test('Razorpay pending refunds remain processing until a final webhook state', () => {
  assert.equal(mapRazorpayRefundStatus('pending'), 'processing');
  assert.equal(mapRazorpayRefundStatus('processed'), 'refunded');
  assert.equal(mapRazorpayRefundStatus('failed'), 'failed');
  assert.equal(mapRazorpayRefundStatus('unknown'), null);
  assert.equal(resolveRefundStatus('processing', 'pending'), 'processing');
  assert.equal(resolveRefundStatus('processing', 'processed'), 'refunded');
  assert.equal(resolveRefundStatus('processing', 'failed'), 'failed');
  assert.equal(resolveRefundStatus('refunded', 'pending'), 'refunded');
  assert.equal(resolveRefundStatus('failed', 'processed'), 'failed');
  assert.equal(resolveRefundStatus('needs_reconciliation', 'processed'), 'refunded');
  assert.equal(resolveRefundStatus('processing', 'unknown'), null);
});

test('refund records retain the booking, payment and initiating admin', () => {
  assert.deepEqual(buildRefundRecord({
    bookingId: 'booking-1', paymentId: 'pay_123', adminUid: 'admin-1', createdAt: 'server-time'
  }), {
    bookingId: 'booking-1', paymentId: 'pay_123', requestedBy: 'admin-1',
    status: 'processing', createdAt: 'server-time'
  });
  assert.throws(() => buildRefundRecord({ bookingId: '', paymentId: 'pay_123', adminUid: 'admin-1' }), TypeError);
});

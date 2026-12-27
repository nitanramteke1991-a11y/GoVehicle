'use strict';

const { json, getAdmin, authenticate, getRazorpayCredentials, fetchCapturedPayment, verifyCheckoutSignature } = require('../_lib/razorpay');

function isSameRecordedPayment(booking, paymentId) {
  return Boolean(booking && booking.paymentStatus === 'paid' &&
    typeof paymentId === 'string' && paymentId.length > 0 &&
    booking.razorpayPaymentId === paymentId);
}

function isConflictingRecordedPayment(booking, paymentId) {
  return Boolean(booking && booking.paymentStatus === 'paid' &&
    !isSameRecordedPayment(booking, paymentId));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  try {
    const user = await authenticate(req);
    const { bookingId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
    if (![bookingId, orderId, paymentId, signature].every(value => typeof value === 'string' && value.length)) {
      return json(res, 400, { error: 'Payment verification fields are required.' });
    }
    const { keySecret } = getRazorpayCredentials();
    if (!verifyCheckoutSignature(orderId, paymentId, signature, keySecret)) {
      return json(res, 400, { error: 'Payment signature verification failed.' });
    }
    const admin = getAdmin(), db = admin.firestore(), ref = db.collection('bookings').doc(bookingId);
    const before = await ref.get();
    if (!before.exists) return json(res, 404, { error: 'Booking not found.' });
    const beforeData = before.data();
    if (beforeData.customerId !== user.uid) return json(res, 403, { error: 'You cannot verify this booking.' });
    if (beforeData.razorpayOrderId !== orderId) return json(res, 409, { error: 'Payment order does not match this booking.' });
    if (isConflictingRecordedPayment(beforeData, paymentId)) {
      return json(res, 409, { error: 'A different payment is already recorded for this booking.' });
    }
    const verifiedPayment = beforeData.paymentStatus === 'paid'
      ? null
      : await fetchCapturedPayment(paymentId, orderId, beforeData.paymentAmountPaise);
    await db.runTransaction(async transaction => {
      const snap = await transaction.get(ref);
      if (!snap.exists) throw Object.assign(new Error('Booking not found.'), { status: 404 });
      const booking = snap.data();
      if (booking.customerId !== user.uid) throw Object.assign(new Error('You cannot verify this booking.'), { status: 403 });
      if (booking.razorpayOrderId !== orderId) throw Object.assign(new Error('Payment order does not match this booking.'), { status: 409 });
      if (isConflictingRecordedPayment(booking, paymentId)) {
        throw Object.assign(new Error('A different payment is already recorded for this booking.'), { status: 409 });
      }
      if (isSameRecordedPayment(booking, paymentId)) return;
      if (booking.paymentStatus !== 'created') throw Object.assign(new Error('Booking is not awaiting payment.'), { status: 409 });
      transaction.update(ref, {
        paymentStatus: 'paid',
        razorpayPaymentId: paymentId,
        capturedAmountPaise: verifiedPayment?.amount ?? booking.capturedAmountPaise ?? booking.paymentAmountPaise,
        razorpaySignatureVerified: true,
        paidAt: admin.firestore.FieldValue.serverTimestamp(),
        paymentUpdatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    });
    return json(res, 200, { verified: true, bookingId, paymentId });
  } catch (error) {
    console.error('Razorpay verify-payment failed:', error.message);
    return json(res, error.status || 500, { error: error.status ? error.message : 'Payment verification could not be completed.' });
  }
};

module.exports.isSameRecordedPayment = isSameRecordedPayment;
module.exports.isConflictingRecordedPayment = isConflictingRecordedPayment;

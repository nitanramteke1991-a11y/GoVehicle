'use strict';

const { json, getAdmin, authenticate, fetchCapturedPayment, fetchCapturedPaymentForOrder } = require('../_lib/razorpay');

function isAlreadyPaidPaymentMatch(booking, paymentId) {
  return Boolean(booking && booking.paymentStatus === 'paid' &&
    (!paymentId || booking.razorpayPaymentId === paymentId));
}

async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  try {
    const user = await authenticate(req);
    const bookingId = String(req.body?.bookingId || '').trim();
    const paymentId = String(req.body?.paymentId || '').trim();
    if (!bookingId || bookingId.length > 128) return json(res, 400, { error: 'Valid bookingId is required.' });

    const admin = getAdmin();
    const db = admin.firestore();
    const bookingRef = db.collection('bookings').doc(bookingId);
    const before = await bookingRef.get();
    if (!before.exists) return json(res, 404, { error: 'Booking not found.' });
    const booking = before.data();
    if (booking.customerId !== user.uid) return json(res, 403, { error: 'You cannot verify this booking.' });
    if (booking.paymentStatus === 'paid') {
      if (!isAlreadyPaidPaymentMatch(booking, paymentId)) {
        return json(res, 409, { error: 'A different payment is already recorded for this booking.' });
      }
      return json(res, 200, { verified: true, alreadyPaid: true, bookingId });
    }
    if (!['created', 'unpaid'].includes(booking.paymentStatus) ||
        typeof booking.razorpayOrderId !== 'string' ||
        !Number.isSafeInteger(booking.paymentAmountPaise) || booking.paymentAmountPaise < 1) {
      return json(res, 409, { error: 'Booking is not eligible for payment reconciliation.' });
    }

    const payment = paymentId
      ? await fetchCapturedPayment(paymentId, booking.razorpayOrderId, booking.paymentAmountPaise)
      : await fetchCapturedPaymentForOrder(booking.razorpayOrderId, booking.paymentAmountPaise);
    await db.runTransaction(async transaction => {
      const snap = await transaction.get(bookingRef);
      if (!snap.exists) throw Object.assign(new Error('Booking not found.'), { status: 404 });
      const current = snap.data();
      if (current.customerId !== user.uid || current.razorpayOrderId !== payment.order_id ||
          current.paymentAmountPaise !== booking.paymentAmountPaise ||
          (current.paymentCurrency && current.paymentCurrency !== payment.currency)) {
        throw Object.assign(new Error('Payment does not match the booking.'), { status: 409 });
      }
      if (current.paymentStatus === 'paid') {
        if (current.razorpayPaymentId !== payment.id) {
          throw Object.assign(new Error('A different payment is already recorded.'), { status: 409 });
        }
        return;
      }
      if (!['created', 'unpaid'].includes(current.paymentStatus)) {
        throw Object.assign(new Error('Booking is not awaiting payment.'), { status: 409 });
      }
      const now = admin.firestore.FieldValue.serverTimestamp();
      transaction.update(bookingRef, {
        paymentRequired: true,
        paymentStatus: 'paid',
        paymentProvider: 'razorpay',
        paymentCurrency: payment.currency,
        razorpayOrderId: payment.order_id,
        razorpayPaymentId: payment.id,
        capturedAmountPaise: payment.amount,
        razorpayReconciled: true,
        paidAt: now,
        paymentUpdatedAt: now,
        status: current.status || 'pending'
      });
    });
    return json(res, 200, { verified: true, bookingId, paymentId: payment.id });
  } catch (error) {
    console.error('Razorpay reconciliation failed:', error.message);
    return json(res, error.status || 500, { error: error.status ? error.message : 'Payment reconciliation could not be completed.' });
  }
}

module.exports = handler;
module.exports.isAlreadyPaidPaymentMatch = isAlreadyPaidPaymentMatch;

'use strict';

const { json, getAdmin, authenticate, getRazorpayCredentials, createOrder, fetchRazorpayOrder } = require('../_lib/razorpay');
const { claimPaymentOrderCreation } = require('../_lib/payment-order-lock');

function isBookingPayable(booking) {
  if (!booking || !['unpaid', 'created'].includes(booking.paymentStatus || 'unpaid')) return false;
  if (booking.paymentStatus === 'paid') return false;
  if (booking.status === 'pending') return true;
  // Trips can finish before the payment callback is received. Keep completed
  // trips payable only when this booking was explicitly marked payment-required.
  return booking.status === 'completed' && booking.paymentRequired === true;
}

async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  let db;
  let ref;
  let claimToken;
  try {
    const user = await authenticate(req);
    const bookingId = String(req.body?.bookingId || '').trim();
    if (!bookingId || bookingId.length > 128) return json(res, 400, { error: 'Valid bookingId is required.' });
    const admin = getAdmin();
    db = admin.firestore();
    ref = db.collection('bookings').doc(bookingId);

    // Claim creation atomically so two simultaneous requests cannot both call
    // Razorpay for the same unpaid booking.
    const claim = await claimPaymentOrderCreation(db, ref, user.uid);
    if (claim.kind === 'missing') return json(res, 404, { error: 'Booking not found.' });
    if (claim.kind === 'forbidden') return json(res, 403, { error: 'You cannot pay for this booking.' });
    if (claim.kind === 'already_paid') return json(res, 409, { error: 'This booking is already paid.' });
    if (claim.kind === 'not_payable') return json(res, 409, { error: 'This booking is not eligible for payment.' });
    if (claim.kind === 'busy') {
      return json(res, 409, { error: 'Payment order is currently being prepared. Please retry shortly.' });
    }

    if (claim.kind === 'existing') {
      const booking = claim.booking;
      if (typeof booking.razorpayOrderId !== 'string' ||
          !Number.isSafeInteger(booking.paymentAmountPaise) ||
          booking.paymentCurrency !== 'INR') {
        return json(res, 409, { error: 'Existing payment order details are incomplete. Support review is required.' });
      }
      const existingOrder = await fetchRazorpayOrder(booking.razorpayOrderId, booking.paymentAmountPaise);
      const { keyId } = getRazorpayCredentials();
      return json(res, 200, {
        keyId, orderId: existingOrder.id, amount: existingOrder.amount,
        currency: existingOrder.currency, bookingId,
        customerName: booking.customerName || '',
        customerEmail: booking.customerEmail || '',
        customerPhone: booking.customerPhone || ''
      });
    }

    claimToken = claim.token;
    const booking = claim.booking;
    const order = await createOrder({ bookingId, booking, db });
    await db.runTransaction(async transaction => {
      const latest = await transaction.get(ref);
      if (!latest.exists || latest.data().paymentOrderCreationToken !== claimToken) {
        throw Object.assign(new Error('Payment order claim expired. Please retry payment.'), { status: 409 });
      }
      transaction.update(ref, {
        paymentRequired: true,
        paymentStatus: 'created',
        paymentProvider: 'razorpay',
        razorpayOrderId: order.orderId,
        paymentAmountPaise: order.amount,
        paymentCurrency: order.currency,
        paymentQuote: order.quote,
        commissionPercent: order.commissionPercent,
        commissionAmount: order.commissionAmount,
        ownerPayableAmount: order.ownerPayableAmount,
        paymentUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
        paymentOrderCreationStatus: admin.firestore.FieldValue.delete(),
        paymentOrderCreationToken: admin.firestore.FieldValue.delete(),
        paymentOrderCreationLeaseUntilMs: admin.firestore.FieldValue.delete()
      });
    });
    claimToken = null;
    return json(res, 200, {
      keyId: order.keyId, orderId: order.orderId, amount: order.amount,
      currency: order.currency, bookingId, customerName: booking.customerName || '',
      customerEmail: booking.customerEmail || '', customerPhone: booking.customerPhone || ''
    });
  } catch (error) {
    // Release a failed request's claim. A later retry can then proceed without
    // waiting for the lease to expire.
    if (claimToken && db && ref) {
      try {
        await db.runTransaction(async transaction => {
          const latest = await transaction.get(ref);
          if (latest.exists && latest.data().paymentOrderCreationToken === claimToken) {
            transaction.update(ref, {
              paymentOrderCreationStatus: getAdmin().firestore.FieldValue.delete(),
              paymentOrderCreationToken: getAdmin().firestore.FieldValue.delete(),
              paymentOrderCreationLeaseUntilMs: getAdmin().firestore.FieldValue.delete()
            });
          }
        });
      } catch (releaseError) {
        console.error('Razorpay order claim release failed:', releaseError.message);
      }
    }
    console.error('Razorpay create-order failed:', error.message);
    return json(res, error.status || 500, { error: error.status ? error.message : 'Payment service is not configured or temporarily unavailable.' });
  }
};


module.exports = handler;
module.exports.isBookingPayable = isBookingPayable;

'use strict';

const { json, getAdmin, authenticate, getRazorpayCredentials, createOrder, fetchRazorpayOrder } = require('../_lib/razorpay');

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
  try {
    const user = await authenticate(req);
    const bookingId = String(req.body?.bookingId || '').trim();
    if (!bookingId || bookingId.length > 128) return json(res, 400, { error: 'Valid bookingId is required.' });
    const db = getAdmin().firestore();
    const ref = db.collection('bookings').doc(bookingId);
    const snap = await ref.get();
    if (!snap.exists) return json(res, 404, { error: 'Booking not found.' });
    const booking = snap.data();
    if (booking.customerId !== user.uid) return json(res, 403, { error: 'You cannot pay for this booking.' });
    if (!isBookingPayable(booking)) {
      if (booking.paymentStatus === 'paid') return json(res, 409, { error: 'This booking is already paid.' });
      return json(res, 409, { error: 'This booking is not eligible for payment.' });
    }
    // Reuse the same server-created Razorpay order on retries. Creating a
    // second order here would orphan a late capture against the first order.
    if (booking.paymentStatus === 'created') {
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
    const order = await createOrder({ bookingId, booking, db });
    await ref.update({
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
      paymentUpdatedAt: getAdmin().firestore.FieldValue.serverTimestamp()
    });
    return json(res, 200, {
      keyId: order.keyId, orderId: order.orderId, amount: order.amount,
      currency: order.currency, bookingId, customerName: booking.customerName || '',
      customerEmail: booking.customerEmail || '', customerPhone: booking.customerPhone || ''
    });
  } catch (error) {
    console.error('Razorpay create-order failed:', error.message);
    return json(res, error.status || 500, { error: error.status ? error.message : 'Payment service is not configured or temporarily unavailable.' });
  }
};


module.exports = handler;
module.exports.isBookingPayable = isBookingPayable;

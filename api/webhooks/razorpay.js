'use strict';

const crypto = require('node:crypto');
const { json, getAdmin, fetchCapturedPayment, paymentMatchesOrderAmount, verifyWebhookSignature } = require('../_lib/razorpay');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) throw Object.assign(new Error('Webhook is not configured.'), { status: 503 });
    const rawBody = Buffer.isBuffer(req.rawBody) ? req.rawBody : null;
    const signature = req.headers['x-razorpay-signature'];
    if (!rawBody || !verifyWebhookSignature(rawBody, signature, secret)) {
      return json(res, 400, { error: 'Invalid webhook signature.' });
    }

    let event;
    try { event = JSON.parse(rawBody.toString('utf8')); }
    catch (_) { return json(res, 400, { error: 'Invalid webhook JSON.' }); }

    const eventId = String(req.headers['x-razorpay-event-id'] || '').trim();
    if (!eventId || eventId.length > 200) {
      return json(res, 400, { error: 'Missing or invalid webhook event ID.' });
    }

    // Only captured/paid events can settle a customer booking. Other Razorpay
    // events are acknowledged without changing payment state.
    if (!['payment.captured', 'order.paid'].includes(event.event)) {
      return json(res, 200, { received: true, ignored: true });
    }

    const payment = event.payload?.payment?.entity;
    if (!payment || payment.status !== 'captured' || !payment.id ||
        !payment.order_id || !Number.isSafeInteger(payment.amount) ||
        payment.amount < 1 || payment.currency !== 'INR') {
      return json(res, 400, { error: 'Captured payment details are incomplete.' });
    }

    const admin = getAdmin();
    const db = admin.firestore();
    const matches = await db.collection('bookings')
      .where('razorpayOrderId', '==', payment.order_id).limit(2).get();
    if (matches.empty) return json(res, 200, { received: true, unmatched: true });
    if (matches.size !== 1) return json(res, 409, { error: 'Payment order is linked to multiple bookings.' });

    const bookingRef = matches.docs[0].ref;
    const initialBookingSnap = await bookingRef.get();
    if (!initialBookingSnap.exists) return json(res, 404, { error: 'Booking not found.' });
    const initialBooking = initialBookingSnap.data();
    // Razorpay webhook payloads may omit fee/tax even when the payment record
    // contains them. Fetch the canonical captured payment before amount checks.
    const verifiedPayment = await fetchCapturedPayment(
      payment.id, payment.order_id, initialBooking.paymentAmountPaise
    );
    const eventRef = db.collection('razorpayWebhookEvents')
      .doc(crypto.createHash('sha256').update(eventId).digest('hex'));
    const now = admin.firestore.FieldValue.serverTimestamp();

    await db.runTransaction(async transaction => {
      const eventSnap = await transaction.get(eventRef);
      if (eventSnap.exists) return;
      const bookingSnap = await transaction.get(bookingRef);
      if (!bookingSnap.exists) throw Object.assign(new Error('Booking not found.'), { status: 404 });
      const booking = bookingSnap.data();
      if (booking.razorpayOrderId !== verifiedPayment.order_id ||
          !paymentMatchesOrderAmount(verifiedPayment, booking.paymentAmountPaise) ||
          booking.paymentCurrency !== verifiedPayment.currency) {
        throw Object.assign(new Error('Payment does not match the booking.'), { status: 409 });
      }
      if (booking.paymentStatus === 'paid') {
        if (booking.razorpayPaymentId !== payment.id) {
          throw Object.assign(new Error('A different payment is already recorded.'), { status: 409 });
        }
      } else {
        if (!['created', 'unpaid'].includes(booking.paymentStatus)) {
          throw Object.assign(new Error('Booking is not awaiting payment.'), { status: 409 });
        }
        transaction.update(bookingRef, {
          paymentRequired: true,
          paymentStatus: 'paid',
          paymentProvider: 'razorpay',
          razorpayPaymentId: verifiedPayment.id,
          razorpayWebhookVerified: true,
          paidAt: now,
          paymentUpdatedAt: now
        });
      }
      transaction.create(eventRef, {
        eventId,
        event: event.event,
        paymentId: verifiedPayment.id,
        orderId: verifiedPayment.order_id,
        processedAt: now
      });
    });

    return json(res, 200, { received: true, processed: true });
  } catch (error) {
    console.error('Razorpay webhook failed:', error.message);
    return json(res, error.status || 500, {
      error: error.status ? error.message : 'Webhook could not be processed.'
    });
  }
};

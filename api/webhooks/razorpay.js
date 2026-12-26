'use strict';

const crypto = require('node:crypto');
const { json, getAdmin, fetchCapturedPayment, verifyWebhookSignature } = require('../_lib/razorpay');
const { mapRazorpayRefundStatus, resolveRefundStatus } = require('../_lib/refund');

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

    // Refund events must settle the same booking refund record created by the
    // Admin refund endpoint. A pending API response is not a completed refund.
    if (['refund.created', 'refund.processed', 'refund.failed'].includes(event.event)) {
      const refund = event.payload?.refund?.entity;
      const bookingId = String(refund?.notes?.bookingId || '').trim();
      const refundStatus = mapRazorpayRefundStatus(refund?.status);
      if (!refund || typeof refund.id !== 'string' || !refund.id ||
          typeof refund.payment_id !== 'string' || !refund.payment_id ||
          !Number.isSafeInteger(refund.amount) || refund.amount < 1 ||
          refund.currency !== 'INR' || !refundStatus) {
        return json(res, 400, { error: 'Refund webhook details are incomplete.' });
      }
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(bookingId)) {
        return json(res, 200, { received: true, ignored: true, reason: 'refund_not_linked_to_booking' });
      }

      const admin = getAdmin();
      const db = admin.firestore();
      const bookingRef = db.collection('bookings').doc(bookingId);
      const refundRef = db.collection('bookingRefunds').doc(bookingId);
      const eventRef = db.collection('razorpayWebhookEvents')
        .doc(crypto.createHash('sha256').update(eventId).digest('hex'));
      const now = admin.firestore.FieldValue.serverTimestamp();

      await db.runTransaction(async transaction => {
        const [eventSnap, bookingSnap, refundSnap] = await Promise.all([
          transaction.get(eventRef), transaction.get(bookingRef), transaction.get(refundRef)
        ]);
        if (eventSnap.exists) return;
        if (!bookingSnap.exists || !refundSnap.exists) {
          throw Object.assign(new Error('Refund is not linked to an existing GoVehicle booking.'), { status: 409 });
        }
        const booking = bookingSnap.data();
        const record = refundSnap.data();
        if (record.paymentId !== refund.payment_id ||
            booking.razorpayPaymentId !== refund.payment_id ||
            !Number.isSafeInteger(booking.paymentAmountPaise) ||
            refund.amount !== booking.paymentAmountPaise ||
            record.razorpayRefundId && record.razorpayRefundId !== refund.id) {
          throw Object.assign(new Error('Refund does not match the recorded booking payment.'), { status: 409 });
        }
        const finalStatus = resolveRefundStatus(record.status, refund.status);
        if (!finalStatus) throw Object.assign(new Error('Unsupported Razorpay refund status.'), { status: 400 });
        transaction.update(refundRef, {
          status: finalStatus,
          razorpayRefundId: refund.id,
          amountPaise: refund.amount,
          currency: refund.currency,
          providerStatus: refund.status,
          updatedAt: now,
          ...(finalStatus === 'refunded' ? { processedAt: now } : {}),
          ...(finalStatus === 'failed' ? { lastError: 'Razorpay reported that the refund failed.' } : {})
        });
        transaction.update(bookingRef, {
          refundStatus: finalStatus,
          ...(finalStatus === 'refunded'
            ? { razorpayRefundId: refund.id, refundedAt: now }
            : { refundUpdatedAt: now })
        });
        transaction.create(eventRef, {
          eventId, event: event.event, refundId: refund.id, bookingId, processedAt: now
        });
      });
      return json(res, 200, { received: true, processed: true, refundStatus });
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
          (booking.paymentCurrency && booking.paymentCurrency !== verifiedPayment.currency)) {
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

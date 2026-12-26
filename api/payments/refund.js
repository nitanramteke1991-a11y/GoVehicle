'use strict';

const { json, getAdmin, authenticate, getRazorpayCredentials, fetchCapturedPayment } = require('../_lib/razorpay');
const { getRefundEligibility, mapRazorpayRefundStatus, resolveRefundStatus, buildRefundRecord } = require('../_lib/refund');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  let refundRef;
  let db;
  try {
    const adminUser = await authenticate(req);
    if (adminUser.admin !== true) return json(res, 403, { error: 'Admin access required.' });

    const bookingId = String(req.body?.bookingId || '').trim();
    if (!bookingId || bookingId.length > 128) return json(res, 400, { error: 'Valid bookingId is required.' });

    const admin = getAdmin();
    db = admin.firestore();
    const bookingRef = db.collection('bookings').doc(bookingId);
    refundRef = db.collection('bookingRefunds').doc(bookingId);

    const reservation = await db.runTransaction(async transaction => {
      const bookingSnap = await transaction.get(bookingRef);
      const refundSnap = await transaction.get(refundRef);
      if (!bookingSnap.exists) throw Object.assign(new Error('Booking not found.'), { status: 404 });
      const booking = bookingSnap.data();
      const eligibility = getRefundEligibility(booking);
      if (!eligibility.eligible || refundSnap.exists) {
        throw Object.assign(new Error('Refund is unavailable or has already been initiated. Manual reconciliation may be required.'), { status: 409 });
      }
      const record = buildRefundRecord({
        bookingId, paymentId: booking.razorpayPaymentId, adminUid: adminUser.uid,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });
      transaction.create(refundRef, record);
      transaction.update(bookingRef, { refundStatus: 'processing', refundRequestedAt: record.createdAt });
      return { paymentId: booking.razorpayPaymentId, orderId: booking.razorpayOrderId, expectedAmount: booking.paymentAmountPaise };
    });

    const payment = await fetchCapturedPayment(reservation.paymentId, reservation.orderId, reservation.expectedAmount);
    const { keyId, keySecret } = getRazorpayCredentials();
    const response = await fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(payment.id) + '/refund', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64'),
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        amount: payment.amount,
        notes: { bookingId, platform: 'GoVehicle', initiatedBy: adminUser.uid }
      })
    });
    const result = await response.json().catch(() => ({}));
    const providerStatus = mapRazorpayRefundStatus(result.status);
    if (!response.ok || !result.id || result.payment_id !== payment.id ||
        result.amount !== payment.amount || result.currency !== 'INR' || !providerStatus) {
      throw Object.assign(new Error(result.error?.description || 'Razorpay refund result could not be verified.'), { status: 502, uncertain: true });
    }

    const now = admin.firestore.FieldValue.serverTimestamp();
    const finalStatus = await db.runTransaction(async transaction => {
      const [bookingSnap, refundSnap] = await Promise.all([
        transaction.get(bookingRef), transaction.get(refundRef)
      ]);
      if (!bookingSnap.exists || !refundSnap.exists) throw new Error('Refund record disappeared during processing.');
      const status = resolveRefundStatus(refundSnap.data().status, result.status);
      if (!status) throw new Error('Razorpay returned an unsupported refund status.');
      transaction.update(refundRef, {
        status, razorpayRefundId: result.id, amountPaise: result.amount,
        currency: result.currency, providerStatus: result.status, updatedAt: now,
        ...(status === 'refunded' ? { processedAt: now } : {}),
        ...(status === 'failed' ? { lastError: 'Razorpay reported that the refund failed.' } : {})
      });
      transaction.update(bookingRef, {
        refundStatus: status,
        ...(status === 'refunded' ? { razorpayRefundId: result.id, refundedAt: now } : { refundUpdatedAt: now })
      });
      return status;
    });
    return json(res, 200, {
      refunded: finalStatus === 'refunded', refundStatus: finalStatus,
      bookingId, refundId: result.id, amountPaise: result.amount
    });
  } catch (error) {
    if (refundRef && db) {
      try {
        const admin = getAdmin();
        const now = admin.firestore.FieldValue.serverTimestamp();
        await db.runTransaction(async transaction => {
          const refundSnap = await transaction.get(refundRef);
          if (!refundSnap.exists || refundSnap.data().status !== 'processing') return;
          transaction.update(refundRef, {
            status: 'needs_reconciliation',
            lastError: 'Provider refund result could not be confirmed.',
            updatedAt: now
          });
          const bookingRef = db.collection('bookings').doc(refundRef.id);
          transaction.update(bookingRef, { refundStatus: 'needs_reconciliation', refundUpdatedAt: now });
        });
      } catch (recordError) {
        console.error('Could not record refund reconciliation state:', recordError.message);
      }
    }
    console.error('GoVehicle refund failed:', error.message);
    return json(res, error.status || 500, {
      error: error.status ? error.message : 'Refund result could not be confirmed. Check Razorpay before retrying.',
      reconciliationRequired: true
    });
  }
};

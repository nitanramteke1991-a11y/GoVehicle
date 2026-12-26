'use strict';

const { json, getAdmin, authenticate } = require('../_lib/razorpay');
const {
  validBookingId,
  validBookingEvent,
  bookingNotificationEventId,
  isNotificationClaimActive,
  getBookingEventEligibility,
  getBookingNotificationTargets,
  buildBookingPushMessage,
} = require('../_lib/booking-notifications');

module.exports = async function notifyBookingStatus(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  let admin;
  let eventRef;
  let claimed = false;
  try {
    const user = await authenticate(req);
    const bookingId = String(req.body?.bookingId || '').trim();
    const event = String(req.body?.event || '').trim();
    if (!validBookingId(bookingId)) return json(res, 400, { error: 'Valid booking ID is required.' });
    if (!validBookingEvent(event)) return json(res, 400, { error: 'Unsupported booking notification event.' });
    admin = getAdmin();
    const db = admin.firestore();
    const bookingRef = db.collection('bookings').doc(bookingId);
    const claim = await db.runTransaction(async transaction => {
      const bookingSnapshot = await transaction.get(bookingRef);
      if (!bookingSnapshot.exists) throw Object.assign(new Error('Booking not found.'), { status: 404 });
      const booking = { id: bookingId, ...bookingSnapshot.data() };
      const eligibility = getBookingEventEligibility(user, booking, event);
      if (!eligibility.allowed) throw Object.assign(new Error('This account cannot notify for the current booking state.'), { status: 403 });
      eventRef = db.collection('bookingNotificationEvents').doc(bookingNotificationEventId(bookingId, booking, event));
      const eventSnapshot = await transaction.get(eventRef);
      if (eventSnapshot.exists && isNotificationClaimActive(eventSnapshot.data())) return 'duplicate';
      transaction.set(eventRef, {
        bookingId, event, actorUid: user.uid, status: 'sending',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      return 'claimed';
    });

    if (claim === 'duplicate') return json(res, 200, { queued: true, alreadyProcessed: true, notifiedDevices: 0 });
    claimed = true;

    const bookingSnapshot = await bookingRef.get();
    const booking = { id: bookingId, ...bookingSnapshot.data() };
    const targets = getBookingNotificationTargets(user, booking, event);
    const tokenDocs = [];
    for (const uid of targets.userIds.slice(0, 30)) {
      const users = await db.collection('userDeviceTokens')
        .where('ownerUid', '==', uid).limit(100).get();
      tokenDocs.push(...users.docs.filter(doc => doc.data().active === true));
    }
    if (targets.notifyAdmins) {
      const admins = await db.collection('adminDeviceTokens')
        .where('active', '==', true).limit(500).get();
      tokenDocs.push(...admins.docs);
    }
    const unique = new Map();
    for (const doc of tokenDocs) {
      const data = doc.data();
      if (typeof data.token === 'string' && data.token.length > 0) unique.set(data.token, doc);
    }
    const docs = [...unique.values()].slice(0, 500);
    if (!docs.length) {
      await eventRef.update({ status: 'failed', failure: 'no_recipient_devices', updatedAt: admin.firestore.FieldValue.serverTimestamp() });
      return json(res, 200, { queued: false, notifiedDevices: 0, reason: 'no_recipient_devices' });
    }

    const result = await admin.messaging().sendEachForMulticast({
      ...buildBookingPushMessage(event, bookingId),
      tokens: docs.map(doc => doc.data().token),
    });
    const stale = [];
    result.responses.forEach((response, index) => {
      const code = response.error?.code || '';
      if (!response.success && ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(code)) {
        stale.push(docs[index].ref.update({ active: false, updatedAt: admin.firestore.FieldValue.serverTimestamp() }));
      }
    });
    await Promise.all(stale);
    await eventRef.update({
      status: result.successCount > 0 ? 'sent' : 'failed',
      notifiedDevices: result.successCount,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return json(res, 200, { queued: result.successCount > 0, notifiedDevices: result.successCount });
  } catch (error) {
    if (claimed && eventRef && admin) {
      try { await eventRef.update({ status: 'failed', failure: 'dispatch_error', updatedAt: admin.firestore.FieldValue.serverTimestamp() }); } catch (_) {}
    }
    console.error('Booking notification dispatch failed:', error.message);
    return json(res, error.status || 503, {
      error: error.status ? error.message : 'Booking notification service is temporarily unavailable.',
    });
  }
};

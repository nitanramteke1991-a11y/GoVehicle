'use strict';

const { json, getAdmin, authenticate } = require('../_lib/razorpay');
const {
  buildSosPushMessage,
  isSosAlertOwner,
  canDispatchSosPush,
} = require('../_lib/sos-notifications');

module.exports = async function notifySos(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  let alertRef;
  let admin;
  let dispatchClaimed = false;
  try {
    const user = await authenticate(req);
    const alertId = String(req.body?.alertId || '').trim();
    const message = buildSosPushMessage(alertId);
    admin = getAdmin();
    const db = admin.firestore();
    alertRef = db.collection('sosAlerts').doc(alertId);

    const claim = await db.runTransaction(async transaction => {
      const snapshot = await transaction.get(alertRef);
      if (!snapshot.exists) throw Object.assign(new Error('SOS alert not found.'), { status: 404 });
      const alert = snapshot.data();
      if (!isSosAlertOwner(user, alert)) {
        throw Object.assign(new Error('You cannot notify Admin about another account’s SOS alert.'), { status: 403 });
      }
      if (alert.status !== 'open') {
        throw Object.assign(new Error('Only a new SOS alert can trigger a notification.'), { status: 409 });
      }
      if (!canDispatchSosPush(alert.pushNotificationState)) {
        const attempt = alert.pushNotificationAttemptAt;
        const staleSending = alert.pushNotificationState === 'sending' &&
          typeof attempt?.toMillis === 'function' &&
          attempt.toMillis() < Date.now() - 60000;
        if (!staleSending) return 'already_processing';
      }
      transaction.update(alertRef, {
        pushNotificationState: 'sending',
        pushNotificationAttemptAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return 'claimed';
    });

    if (claim !== 'claimed') {
      return json(res, 200, { queued: claim === 'already_processing', alreadyProcessed: true, notifiedDevices: 0 });
    }
    dispatchClaimed = true;

    const tokenSnapshot = await db.collection('adminDeviceTokens')
      .where('active', '==', true)
      .limit(500)
      .get();
    const tokenDocs = tokenSnapshot.docs.filter(doc => {
      const data = doc.data();
      return typeof data.ownerUid === 'string' && typeof data.token === 'string' && data.token.length > 0;
    });

    if (tokenDocs.length === 0) {
      await alertRef.update({
        pushNotificationState: 'failed',
        pushNotificationFailure: 'no_admin_devices',
      });
      return json(res, 200, { queued: false, notifiedDevices: 0, reason: 'no_admin_devices' });
    }

    const tokens = tokenDocs.map(doc => doc.data().token);
    const result = await admin.messaging().sendEachForMulticast({ ...message, tokens });
    const staleTokenUpdates = [];
    result.responses.forEach((response, index) => {
      const code = response.error?.code || '';
      if (!response.success && [
        'messaging/registration-token-not-registered',
        'messaging/invalid-registration-token',
      ].includes(code)) {
        staleTokenUpdates.push(tokenDocs[index].ref.update({
          active: false,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }));
      }
    });
    await Promise.all(staleTokenUpdates);

    await alertRef.update({
      pushNotificationState: result.successCount > 0 ? 'sent' : 'failed',
      pushNotificationSentAt: result.successCount > 0
        ? admin.firestore.FieldValue.serverTimestamp()
        : null,
      pushNotificationFailure: result.successCount > 0 ? null : 'fcm_delivery_failed',
    });
    return json(res, 200, {
      queued: result.successCount > 0,
      notifiedDevices: result.successCount,
    });
  } catch (error) {
    if (dispatchClaimed && alertRef && admin) {
      try {
        await alertRef.update({
          pushNotificationState: 'failed',
          pushNotificationFailure: 'dispatch_error',
        });
      } catch (_) {
        // Keep the original error; the SOS Firestore record remains intact.
      }
    }
    console.error('SOS notification dispatch failed:', error.message);
    return json(res, error.status || 503, {
      error: error.status ? error.message : 'SOS notification service is temporarily unavailable.',
    });
  }
};

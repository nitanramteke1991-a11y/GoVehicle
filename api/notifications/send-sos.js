'use strict';

const { json, getAdmin, authenticate } = require('../_lib/razorpay');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  try {
    const requester = await authenticate(req);
    const sosId = String(req.body?.sosId || '').trim();
    if (!sosId || sosId.length > 128) return json(res, 400, { error: 'Valid sosId is required.' });

    const admin = getAdmin();
    const db = admin.firestore();
    const sosRef = db.collection('sosAlerts').doc(sosId);
    const sosSnap = await sosRef.get();
    if (!sosSnap.exists) return json(res, 404, { error: 'SOS alert not found.' });
    const sos = sosSnap.data();
    if (sos.ownerUid !== requester.uid || !['customer', 'driver'].includes(sos.userRole)) {
      return json(res, 403, { error: 'You cannot notify Admin about this SOS alert.' });
    }
    if (sos.status !== 'open') return json(res, 409, { error: 'Only open SOS alerts can trigger a notification.' });

    const tokenDocs = await db.collection('adminNotificationTokens').get();
    const targets = [];
    tokenDocs.forEach(doc => {
      const tokens = Array.isArray(doc.data().tokens) ? doc.data().tokens : [];
      for (const token of tokens) {
        if (typeof token === 'string' && token.length >= 20 && token.length <= 4096) {
          targets.push({ uid: doc.id, token });
        }
      }
    });
    if (!targets.length) return json(res, 200, { sent: 0, message: 'No Admin device has enabled push notifications yet.' });

    let sent = 0;
    for (let offset = 0; offset < targets.length; offset += 500) {
      const batch = targets.slice(offset, offset + 500);
      const response = await admin.messaging().sendEachForMulticast({
        tokens: batch.map(item => item.token),
        data: {
          title: 'GoVehicle · नवीन SOS अलर्ट',
          body: (sos.userRole === 'driver' ? 'Driver' : 'Customer') + ' कडून तातडीचा SOS अलर्ट आला आहे. Admin Panel मध्ये तपासा.',
          tag: 'govehicle-sos-' + sosId,
          url: '/admin.html#safety'
        },
        webpush: { headers: { Urgency: 'high' } }
      });
      sent += response.successCount;
      const removals = new Map();
      response.responses.forEach((item, index) => {
        const code = item.error && item.error.code || '';
        if (!item.success && (code.includes('registration-token-not-registered') || code.includes('invalid-registration-token'))) {
          const uid = batch[index].uid;
          if (!removals.has(uid)) removals.set(uid, []);
          removals.get(uid).push(batch[index].token);
        }
      });
      for (const [uid, invalidTokens] of removals) {
        await db.collection('adminNotificationTokens').doc(uid).update({
          tokens: admin.firestore.FieldValue.arrayRemove(...invalidTokens)
        }).catch(() => {});
      }
    }
    await sosRef.update({ pushNotificationAttemptedAt: admin.firestore.FieldValue.serverTimestamp(), pushNotificationSentCount: sent });
    return json(res, 200, { sent });
  } catch (error) {
    console.error('SOS push notification failed:', error.message);
    return json(res, error.status || 500, { error: error.status ? error.message : 'Push notification could not be sent.' });
  }
};

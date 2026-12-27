'use strict';

const crypto = require('node:crypto');
const { json, getAdmin, authenticate } = require('../_lib/razorpay');

module.exports = async function registerDevice(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  try {
    const user = await authenticate(req);
    const token = req.body?.token;
    const role = req.body?.role;
    const active = req.body?.active !== false;
    if (typeof token !== 'string' || token.length < 20 || token.length > 4096 ||
        !['customer', 'driver', 'admin'].includes(role)) {
      return json(res, 400, { error: 'A valid FCM token and app role are required.' });
    }
    if (role === 'admin' && user.admin !== true) {
      return json(res, 403, { error: 'Admin access is required to register an Admin device.' });
    }
    const admin = getAdmin();
    const digest = crypto.createHash('sha256').update(token).digest('hex');
    const ref = admin.firestore().collection('userDeviceTokens').doc(user.uid + '_' + digest);
    await ref.set({
      ownerUid: user.uid,
      role,
      token,
      active,
      platform: 'android',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    return json(res, 200, { registered: true, active });
  } catch (error) {
    console.error('FCM device registration failed:', error.message);
    return json(res, error.status || 503, {
      error: error.status ? error.message : 'Push notification registration is temporarily unavailable.',
    });
  }
};

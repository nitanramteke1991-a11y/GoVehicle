'use strict';

const { json, getAdmin, authenticate } = require('../_lib/razorpay');
const { DOCUMENT_TYPES, isKycObjectKeyForUser, createDownloadUrl } = require('../_lib/kyc-storage');

module.exports = async function createKycDownloadUrl(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  try {
    const user = await authenticate(req);
    if (user.admin !== true) return json(res, 403, { error: 'Admin access required.' });

    const ownerUid = String(req.body?.ownerUid || '');
    const documentType = String(req.body?.documentType || '');
    const objectKey = String(req.body?.objectKey || '');
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(ownerUid) ||
        !Object.prototype.hasOwnProperty.call(DOCUMENT_TYPES, documentType) ||
        !isKycObjectKeyForUser(objectKey, ownerUid) ||
        !objectKey.includes('/' + DOCUMENT_TYPES[documentType] + '/')) {
      return json(res, 400, { error: 'Invalid KYC document reference.' });
    }

    const db = getAdmin().firestore();
    const snap = await db.collection('driverKyc').doc(ownerUid).get();
    const documents = snap.exists && snap.data().documents && typeof snap.data().documents === 'object'
      ? snap.data().documents : {};
    if (!snap.exists || documents[documentType] !== objectKey) {
      return json(res, 404, { error: 'KYC document not found.' });
    }

    const downloadUrl = await createDownloadUrl({ objectKey });
    return json(res, 200, { downloadUrl, expiresIn: 120 });
  } catch (error) {
    console.error('KYC download URL creation failed:', error.message);
    return json(res, error.status || 503, {
      error: error.status ? error.message : 'KYC preview service is temporarily unavailable.',
    });
  }
};

'use strict';

const { json, getAdmin, authenticate } = require('../_lib/razorpay');
const { validateKycUpload, createUploadUrl } = require('../_lib/kyc-storage');

module.exports = async function createKycUploadUrl(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  try {
    const user = await authenticate(req);
    const admin = getAdmin();
    const profile = await admin.firestore().collection('users').doc(user.uid).get();
    if (!profile.exists || profile.data().role !== 'driver') {
      return json(res, 403, { error: 'Driver account required.' });
    }
    const existingKyc = await admin.firestore().collection('driverKyc').doc(user.uid).get();
    if (existingKyc.exists && existingKyc.data().status === 'approved') {
      return json(res, 409, { error: 'KYC is already approved. Contact Admin for changes.' });
    }
    const validation = validateKycUpload({
      uid: user.uid,
      documentType: req.body?.documentType,
      fileName: req.body?.fileName,
      contentType: req.body?.contentType,
      size: req.body?.size,
    });
    if (!validation.valid) return json(res, 400, { error: validation.error });
    const uploadUrl = await createUploadUrl({
      objectKey: validation.objectKey,
      contentType: validation.contentType,
      size: req.body.size,
    });
    return json(res, 200, {
      uploadUrl,
      objectKey: validation.objectKey,
      expiresIn: 300,
      maxBytes: 10 * 1024 * 1024,
    });
  } catch (error) {
    console.error('KYC upload URL creation failed:', error.message);
    return json(res, error.status || 503, {
      error: error.status ? error.message : 'KYC upload service is temporarily unavailable.',
    });
  }
};

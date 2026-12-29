'use strict';

const { json, getAdmin, authenticate } = require('../_lib/razorpay');
const { validateKycUpload, uploadKycObject } = require('../_lib/kyc-storage');

module.exports = async function uploadKycDocument(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  try {
    const user = await authenticate(req);
    const admin = getAdmin();
    const db = admin.firestore();
    const profile = await db.collection('users').doc(user.uid).get();
    if (!profile.exists || profile.data().role !== 'driver') return json(res, 403, { error: 'Driver account required.' });
    const existingKyc = await db.collection('driverKyc').doc(user.uid).get();
    if (existingKyc.exists && existingKyc.data().status === 'approved') {
      return json(res, 409, { error: 'KYC is already approved. Contact Admin for changes.' });
    }
    const encodedName = String(req.headers['x-kyc-file-name-base64'] || '');
    if (!/^[A-Za-z0-9_-]{1,512}={0,2}$/.test(encodedName)) return json(res, 400, { error: 'Invalid file name.' });
    const fileName = Buffer.from(encodedName, 'base64url').toString('utf8');
    const body = req.rawBody;
    if (!Buffer.isBuffer(body)) return json(res, 400, { error: 'KYC file body is required.' });
    const validation = validateKycUpload({
      uid: user.uid,
      documentType: req.headers['x-kyc-document-type'],
      fileName,
      contentType: String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase(),
      size: body.length,
    });
    if (!validation.valid) return json(res, 400, { error: validation.error });
    await uploadKycObject({ objectKey: validation.objectKey, contentType: validation.contentType, body });
    return json(res, 200, { uploaded: true, objectKey: validation.objectKey });
  } catch (error) {
    console.error('KYC document upload failed:', error.message);
    return json(res, error.status || 503, {
      error: error.status ? error.message : 'KYC upload service is temporarily unavailable.',
    });
  }
}

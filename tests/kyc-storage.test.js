'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateKycUpload,
  isKycObjectKeyForUser,
  canReadKycObject,
} = require('../api/_lib/kyc-storage.js');

test('validates supported KYC document uploads and creates an owner-scoped private key', () => {
  const result = validateKycUpload({
    uid: 'driver-123',
    documentType: 'licenseFront',
    fileName: 'licence-front.jpg',
    contentType: 'image/jpeg',
    size: 1024,
  });
  assert.equal(result.valid, true);
  assert.match(result.extension, /^jpg$/);
  assert.match(result.objectKey, /^driver-kyc\/driver-123\/license-front\/[a-f0-9-]+\.jpg$/);
});

test('rejects unsupported document types, MIME mismatches, empty files and files above 10 MB', () => {
  const base = { uid: 'driver-123', documentType: 'licenseFront', fileName: 'front.jpg', contentType: 'image/jpeg', size: 1024 };
  assert.equal(validateKycUpload({ ...base, documentType: 'passport' }).valid, false);
  assert.equal(validateKycUpload({ ...base, contentType: 'application/pdf' }).valid, false);
  assert.equal(validateKycUpload({ ...base, size: 0 }).valid, false);
  assert.equal(validateKycUpload({ ...base, size: 10 * 1024 * 1024 + 1 }).valid, false);
  assert.equal(validateKycUpload({ ...base, uid: '../other' }).valid, false);
});

test('object keys are owner scoped and cannot escape the KYC prefix', () => {
  assert.equal(isKycObjectKeyForUser('driver-kyc/driver-123/license-front/123e4567-e89b-12d3-a456-426614174000.jpg', 'driver-123'), true);
  assert.equal(isKycObjectKeyForUser('driver-kyc/other/license-front/123e4567-e89b-12d3-a456-426614174000.jpg', 'driver-123'), false);
  assert.equal(isKycObjectKeyForUser('driver-kyc/driver-123/../../public/123e4567-e89b-12d3-a456-426614174000.jpg', 'driver-123'), false);
});

test('only an authenticated Admin can read private KYC objects through the API', () => {
  const objectKey = 'driver-kyc/driver-123/license-front/123e4567-e89b-12d3-a456-426614174000.jpg';
  assert.equal(canReadKycObject({ isAdmin: true, uid: 'admin-1', objectKey }), true);
  assert.equal(canReadKycObject({ isAdmin: false, uid: 'driver-123', objectKey }), false);
  assert.equal(canReadKycObject({ isAdmin: true, uid: 'admin-1', objectKey: 'public/123e4567-e89b-12d3-a456-426614174000.jpg' }), false);
});

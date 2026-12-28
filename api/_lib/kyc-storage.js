'use strict';

const crypto = require('node:crypto');
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const DOCUMENT_TYPES = Object.freeze({
  licenseFront: 'license-front',
  licenseBack: 'license-back',
  vehicleRc: 'vehicle-rc',
  insurance: 'insurance',
  permit: 'permit',
});
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MIME_EXTENSIONS = Object.freeze({
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
});

function validateKycUpload({ uid, documentType, fileName, contentType, size }) {
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return { valid: false, error: 'Invalid driver account.' };
  const folder = DOCUMENT_TYPES[documentType];
  if (!folder) return { valid: false, error: 'Unsupported KYC document type.' };
  if (typeof fileName !== 'string' || fileName.length > 180 || /[\/\\\0]/.test(fileName)) return { valid: false, error: 'Invalid file name.' };
  const extension = (fileName.split('.').pop() || '').toLowerCase();
  if (!(MIME_EXTENSIONS[contentType] || []).includes(extension)) return { valid: false, error: 'File extension and content type do not match.' };
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_FILE_BYTES) return { valid: false, error: 'File must be between 1 byte and 10 MB.' };
  const normalizedExtension = extension === 'jpeg' ? 'jpg' : extension;
  return {
    valid: true,
    extension: normalizedExtension,
    contentType,
    objectKey: `driver-kyc/${uid}/${folder}/${crypto.randomUUID()}.${normalizedExtension}`,
  };
}

function isKycObjectKey(objectKey) {
  if (typeof objectKey !== 'string') return false;
  const folders = Object.values(DOCUMENT_TYPES).join('|');
  return new RegExp(`^driver-kyc/[A-Za-z0-9_-]{1,128}/(?:${folders})/[a-f0-9-]{36}\\.(?:pdf|jpg|png)'use strict';

const crypto = require('node:crypto');
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const DOCUMENT_TYPES = Object.freeze({
  licenseFront: 'license-front',
  licenseBack: 'license-back',
  vehicleRc: 'vehicle-rc',
  insurance: 'insurance',
  permit: 'permit',
});
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MIME_EXTENSIONS = Object.freeze({
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
});

function validateKycUpload({ uid, documentType, fileName, contentType, size }) {
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return { valid: false, error: 'Invalid driver account.' };
  const folder = DOCUMENT_TYPES[documentType];
  if (!folder) return { valid: false, error: 'Unsupported KYC document type.' };
  if (typeof fileName !== 'string' || fileName.length > 180 || /[\/\\\0]/.test(fileName)) return { valid: false, error: 'Invalid file name.' };
  const extension = (fileName.split('.').pop() || '').toLowerCase();
  if (!(MIME_EXTENSIONS[contentType] || []).includes(extension)) return { valid: false, error: 'File extension and content type do not match.' };
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_FILE_BYTES) return { valid: false, error: 'File must be between 1 byte and 10 MB.' };
  const normalizedExtension = extension === 'jpeg' ? 'jpg' : extension;
  return {
    valid: true,
    extension: normalizedExtension,
    contentType,
    objectKey: `driver-kyc/${uid}/${folder}/${crypto.randomUUID()}.${normalizedExtension}`,
  };
}

).test(objectKey);
}

function isKycObjectKeyForUser(objectKey, uid) {
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return false;
  return isKycObjectKey(objectKey) && objectKey.startsWith(`driver-kyc/${uid}/`);
}

function canReadKycObject({ isAdmin, uid, objectKey }) {
  if (isAdmin !== true || typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return false;
  return isKycObjectKey(objectKey);
}

function getR2Config() {
  const { R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (![R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY].every(value => typeof value === 'string' && value.trim())) {
    const error = new Error('Cloudflare R2 is not configured. Set R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY.');
    error.status = 503;
    throw error;
  }
  if (!/^[a-f0-9]{32}$/i.test(R2_ACCOUNT_ID.trim()) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(R2_BUCKET_NAME.trim())) {
    const error = new Error('Cloudflare R2 account ID or bucket name is invalid.');
    error.status = 503;
    throw error;
  }
  return { accountId: R2_ACCOUNT_ID.trim(), bucket: R2_BUCKET_NAME.trim(), accessKeyId: R2_ACCESS_KEY_ID.trim(), secretAccessKey: R2_SECRET_ACCESS_KEY };
}

function getR2Client() {
  const config = getR2Config();
  return {
    bucket: config.bucket,
    client: new S3Client({
      region: 'auto',
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      forcePathStyle: true,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    }),
  };
}

async function createUploadUrl({ objectKey, contentType, size }) {
  const { client, bucket } = getR2Client();
  const command = new PutObjectCommand({ Bucket: bucket, Key: objectKey, ContentType: contentType, ContentLength: size });
  return getSignedUrl(client, command, { expiresIn: 300 });
}

async function createDownloadUrl({ objectKey }) {
  const { client, bucket } = getR2Client();
  const command = new GetObjectCommand({ Bucket: bucket, Key: objectKey });
  return getSignedUrl(client, command, { expiresIn: 120 });
}

module.exports = {
  DOCUMENT_TYPES, MAX_FILE_BYTES, validateKycUpload, isKycObjectKeyForUser,
  isKycObjectKey, canReadKycObject, getR2Config, createUploadUrl, createDownloadUrl,
};

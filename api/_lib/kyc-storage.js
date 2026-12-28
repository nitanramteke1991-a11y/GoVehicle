'use strict';

const DOCUMENT_TYPES = Object.freeze({
  licenseFront: 'license-front',
  licenseBack: 'license-back',
  vehicleRc: 'vehicle-rc',
  insurance: 'insurance',
  permit: 'permit',
});

function validateKycUpload({ uid, documentType, fileName, contentType, size }) {
  return null;
}

function isKycObjectKeyForUser(objectKey, uid) {
  return false;
}

function canReadKycObject({ isAdmin, uid, objectKey }) {
  return false;
}

module.exports = { DOCUMENT_TYPES, validateKycUpload, isKycObjectKeyForUser, canReadKycObject };

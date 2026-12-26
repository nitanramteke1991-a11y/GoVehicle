'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { initializeTestEnvironment, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, setDoc, updateDoc } = require('firebase/firestore');

const projectId = 'demo-govehicle';
let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
});
test.after(async () => { if (env) await env.cleanup(); });

test('diagnostic: Admin token update with client Date timestamp', async () => {
  await env.clearFirestore();
  const db = env.authenticatedContext('admin-diagnostic', { admin: true }).firestore();
  const ref = doc(db, 'adminDeviceTokens', 'diagnostic-device');
  await assertSucceeds(setDoc(ref, {
    ownerUid: 'admin-diagnostic', token: 'diagnostic-token',
    active: true, platform: 'android', updatedAt: new Date(),
  }));
  await assertSucceeds(updateDoc(ref, { active: false, updatedAt: new Date() }));
});

test('diagnostic: Admin KYC approval with client Date timestamp', async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'driverKyc', 'kyc-diagnostic'), {
      ownerUid: 'kyc-diagnostic', status: 'pending',
      documents: {
        licenseFront: 'driver-kyc/kyc-diagnostic/license-front/front.jpg',
        licenseBack: 'driver-kyc/kyc-diagnostic/license-back/back.jpg',
        vehicleRc: 'driver-kyc/kyc-diagnostic/vehicle-rc/rc.pdf',
      },
      submittedAt: new Date(),
    });
  });
  const db = env.authenticatedContext('admin-diagnostic', { admin: true }).firestore();
  await assertSucceeds(updateDoc(doc(db, 'driverKyc', 'kyc-diagnostic'), {
    status: 'approved', reviewedBy: 'admin-diagnostic', reviewedAt: new Date(),
  }));
});

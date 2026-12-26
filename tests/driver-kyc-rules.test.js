'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, serverTimestamp } = require('firebase/firestore');

const projectId = 'demo-govehicle';
let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
});

test.beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', 'applicant-1'), {
      uid: 'applicant-1', email: 'applicant@example.com', role: 'customer',
    });
  });
});

test.after(async () => { if (env) await env.cleanup(); });

function validKyc(uid = 'applicant-1') {
  return {
    ownerUid: uid,
    status: 'pending',
    documents: {
      licenseFront: `driver-kyc/${uid}/license-front/front.jpg`,
      licenseBack: `driver-kyc/${uid}/license-back/back.jpg`,
      vehicleRc: `driver-kyc/${uid}/vehicle-rc/rc.pdf`,
    },
    submittedAt: serverTimestamp(),
  };
}

test('applicant can submit private KYC metadata for their own required documents', async () => {
  const db = env.authenticatedContext('applicant-1', { email: 'applicant@example.com' }).firestore();
  const ref = doc(db, 'driverKyc', 'applicant-1');
  await assertSucceeds(setDoc(ref, validKyc()));
  await assertSucceeds(getDoc(ref));
});

test('KYC metadata cannot reference another user path or arbitrary document types', async () => {
  const db = env.authenticatedContext('applicant-1', { email: 'applicant@example.com' }).firestore();
  await assertFails(setDoc(doc(db, 'driverKyc', 'applicant-1'), {
    ...validKyc(),
    documents: {
      ...validKyc().documents,
      licenseFront: 'driver-kyc/other-user/license-front/front.jpg',
    },
  }));
  await assertFails(setDoc(doc(db, 'driverKyc', 'applicant-1'), {
    ...validKyc(),
    documents: {
      licenseFront: 'https://public.example/file.jpg',
      licenseBack: 'driver-kyc/applicant-1/license-back/back.jpg',
      vehicleRc: 'driver-kyc/applicant-1/vehicle-rc/rc.pdf',
    },
  }));
});

test('other users cannot read or submit KYC for another account', async () => {
  const other = env.authenticatedContext('other-user', { email: 'other@example.com' }).firestore();
  await assertFails(getDoc(doc(other, 'driverKyc', 'applicant-1')));
  await assertFails(setDoc(doc(other, 'driverKyc', 'applicant-1'), validKyc()));
});

test('applicant cannot self-approve KYC or alter review fields', async () => {
  const db = env.authenticatedContext('applicant-1', { email: 'applicant@example.com' }).firestore();
  const ref = doc(db, 'driverKyc', 'applicant-1');
  await assertSucceeds(setDoc(ref, validKyc()));
  await assertFails(updateDoc(ref, { status: 'approved', reviewedBy: 'applicant-1', reviewedAt: serverTimestamp() }));
});

test('only Admin can approve or reject KYC while retaining submitted documents', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'driverKyc', 'applicant-1'), {
      ...validKyc(),
      submittedAt: new Date(),
    });
  });
  const admin = env.authenticatedContext('admin-1', { admin: true }).firestore();
  const ref = doc(admin, 'driverKyc', 'applicant-1');
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(updateDoc(ref, {
    status: 'approved', reviewedBy: 'admin-1', reviewedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(ref, { status: 'pending' }));
});

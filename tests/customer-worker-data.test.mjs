import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

test('Worker Customer login loads its profile without reading Firestore', () => {
  const start = app.indexOf('if(pageRole==="customer"&&workerMode())');
  assert.notEqual(start, -1, 'Worker Customer login branch exists');
  const end = app.indexOf('try{if(pageRole!=="admin")', start);
  assert.ok(end > start, 'legacy Firestore login branch follows Worker branch');
  const branch = app.slice(start, end);
  assert.match(branch, /getWorkerApi\(\)\.getProfile\(\)/);
  assert.match(branch, /profile\.role!=="customer"/);
  assert.doesNotMatch(branch, /db\.collection\(/);
});

test('Worker Customer profile save uses the authenticated profile API', () => {
  const start = app.indexOf('if(workerMode()){const result=await getWorkerApi().updateProfile({name,phone})');
  assert.notEqual(start, -1, 'Worker profile PATCH branch exists');
  const end = app.indexOf('}else{await db.collection("users")', start);
  assert.ok(end > start, 'Firestore remains only in the disabled-mode fallback');
  assert.doesNotMatch(app.slice(start, end), /db\.collection\(/);
});

test('Worker fare estimate reads fare settings from D1 API, not Firestore', () => {
  const start = app.indexOf('let fareSettings;if(workerMode())');
  assert.notEqual(start, -1, 'Worker fare settings branch exists');
  const end = app.indexOf('if(val("service")==="goods")', start);
  assert.ok(end > start, 'fare settings branch completes before quote calculation');
  const branch = app.slice(start, end);
  assert.match(branch, /getWorkerApi\(\)\.getFareSettings\(\)/);
  assert.match(branch, /else\{const pricingDoc=db&&user\?await db\.collection\("fareSettings"\)/);
  assert.ok(branch.indexOf('if(workerMode())') < branch.indexOf('else{'));
});

test('Worker checkout uses the D1 profile and does not read the Firestore user document', () => {
  const start = app.indexOf('const api=getWorkerApi(),profileResult=await api.getProfile()');
  assert.notEqual(start, -1, 'Worker checkout profile read exists');
  const end = app.indexOf('const workerBooking=', start);
  assert.ok(end > start, 'Worker checkout continues to booking preparation');
  const branch = app.slice(start, end);
  assert.match(branch, /profile\.name\|\|user\.displayName/);
  assert.match(branch, /profile\.phone/);
  assert.doesNotMatch(branch, /db\.collection\("users"\)/);
});

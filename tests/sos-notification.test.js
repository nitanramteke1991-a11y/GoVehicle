'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

test('SOS client and notification backend parse as JavaScript', () => {
  const client = fs.readFileSync(path.join(root, 'safety-sos.js'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(client), 'SOS browser module must parse as JavaScript');
  const fn = fs.readFileSync(path.join(root, 'functions', 'index.js'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(fn), 'Cloud Function source must parse as JavaScript');
});

test('SOS notification backend uses MSG91 Flow API without exposing credentials to clients', () => {
  const fn = fs.readFileSync(path.join(root, 'functions', 'index.js'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(fn), 'Cloud Function source must parse as JavaScript');
  assert.match(fn, /onDocumentCreated/);
  assert.match(fn, /defineSecret\(['"]MSG91_AUTHKEY['"]\)/);
  assert.match(fn, /defineString\(['"]MSG91_TEMPLATE_ID['"]\)/);
  assert.match(fn, /https:\/\/control\.msg91\.com\/api\/v5\/flow/);
  assert.match(fn, /contactPhone/);
  assert.match(fn, /smsStatus/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'safety-sos.js'), 'utf8'), /MSG91_AUTHKEY|control\.msg91\.com/);
});

test('SOS notification function documents DLT template configuration and deploy setup', () => {
  const guide = fs.readFileSync(path.join(root, 'docs', 'sos-sms-setup.md'), 'utf8');
  assert.match(guide, /DLT/);
  assert.match(guide, /MSG91_TEMPLATE_ID/);
  assert.match(guide, /firebase functions:secrets:set MSG91_AUTHKEY/);
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

test('SOS browser module parses and contains no paid SMS integration', () => {
  const client = fs.readFileSync(path.join(root, 'safety-sos.js'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(client), 'SOS browser module must parse as JavaScript');
  assert.doesNotMatch(client, /MSG91_AUTHKEY|control\\.msg91\\.com|smsStatus/);
});

test('Firebase deployment config does not register Cloud Functions', () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8'));
  assert.equal(Object.hasOwn(config, 'functions'), false, 'free-only SOS must not configure billable Cloud Functions');
});

test('Paid SMS function, dependency manifest, and setup guide are absent', () => {
  for (const relative of ['functions/index.js', 'functions/package.json', 'docs/sos-sms-setup.md']) {
    assert.equal(fs.existsSync(path.join(root, relative)), false, relative + ' must be removed from the free-only SOS project');
  }
});

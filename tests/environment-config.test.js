'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../firebase-config.js'), 'utf8');
function load(search, testConfig) {
  const window = { location: { search } };
  if (testConfig !== undefined) window.GV_TEST_FIREBASE_CONFIG = testConfig;
  vm.runInNewContext(source, { window, URLSearchParams });
  return window;
}
test('test mode never falls back to the production Firebase project', () => {
  const w = load('?mode=test');
  assert.equal(w.GV_ENVIRONMENT, 'test');
  assert.equal(w.GV_FIREBASE_CONFIG, null);
  assert.equal(w.GV_FIREBASE_READY, false);
});
test('test mode rejects placeholder config instead of initializing Firebase', () => {
  const w = load('?mode=test', { apiKey: 'PASTE_TEST_PROJECT_API_KEY', projectId: 'YOUR-TEST-PROJECT-ID', appId: 'PASTE_TEST_PROJECT_APP_ID' });
  assert.equal(w.GV_FIREBASE_READY, false);
});
test('test mode selects only the supplied separate test config', () => {
  const config = { apiKey: 'test-key', projectId: 'govehicle-test-123', appId: 'test-app' };
  const w = load('?mode=test', config);
  assert.equal(w.GV_FIREBASE_CONFIG, config);
  assert.equal(w.GV_FIREBASE_READY, true);
});
test('normal mode continues to select the live project', () => {
  const w = load('');
  assert.equal(w.GV_ENVIRONMENT, 'live');
  assert.equal(w.GV_FIREBASE_CONFIG.projectId, 'govehicle-911c0');
  assert.equal(w.GV_FIREBASE_READY, true);
});

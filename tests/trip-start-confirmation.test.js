'use strict';

const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {
  createStartRequestId,
  getTripStartViewState,
} = require('../trip-start-confirmation');

const booking = overrides => ({
  customerId: 'customer-1',
  assignedDriverId: 'driver-1',
  status: 'accepted',
  ...overrides,
});

test('assigned driver can request start for an accepted booking with no current request', () => {
  assert.equal(getTripStartViewState(booking(), 'driver-1', 'driver'), 'driver-can-request');
});

test('pending start request is shown to the customer and blocks the driver', () => {
  const current = booking({
    startRequestId: 'a'.repeat(32),
    startRequestBy: 'driver-1',
    customerStartDecision: 'pending',
  });
  assert.equal(getTripStartViewState(current, 'customer-1', 'customer'), 'customer-pending');
  assert.equal(getTripStartViewState(current, 'driver-1', 'driver'), 'driver-waiting');
});

test('only the assigned driver can start after the customer confirms the current request', () => {
  const current = booking({
    startRequestId: 'b'.repeat(32),
    startRequestBy: 'driver-1',
    customerStartDecision: 'confirmed',
  });
  assert.equal(getTripStartViewState(current, 'driver-1', 'driver'), 'driver-can-start');
  assert.equal(getTripStartViewState(current, 'another-driver', 'driver'), 'unavailable');
});

test('declined, stale, cancelled, or reassigned requests never authorize trip start', () => {
  const base = {
    startRequestId: 'c'.repeat(32),
    startRequestBy: 'driver-1',
    customerStartDecision: 'confirmed',
  };
  assert.equal(getTripStartViewState(booking({ ...base, customerStartDecision: 'declined' }), 'driver-1', 'driver'), 'declined');
  assert.equal(getTripStartViewState(booking(base), 'driver-1', 'driver', 'd'.repeat(32)), 'unavailable');
  assert.equal(getTripStartViewState(booking({ ...base, status: 'cancelled' }), 'driver-1', 'driver'), 'unavailable');
  assert.equal(getTripStartViewState(booking({ ...base, assignedDriverId: 'another-driver' }), 'driver-1', 'driver'), 'unavailable');
  assert.equal(getTripStartViewState(booking({ ...base, assignedDriverId: 'new-driver' }), 'new-driver', 'driver'), 'unavailable');
});

test('request ID generation requires a secure random source and returns an opaque ID', () => {
  const provider = {
    getRandomValues(bytes) {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = i + 1;
      return bytes;
    },
  };
  const id = createStartRequestId(provider);
  assert.match(id, /^[a-f0-9]{32}$/);
  assert.throws(() => createStartRequestId(null), /secure random/i);
  assert.throws(() => createStartRequestId({}), /secure random/i);
});

test('Customer and Driver portals wire explicit request, confirm, decline, and start actions', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /data-start-decision/);
  assert.match(app, /data-request-start/);
  assert.match(app, /data-request-id/);
  assert.match(app, /aria-live="polite"/);
  assert.match(app, /respondTripStart/);
  assert.match(app, /requestTripStart/);
  assert.match(app, /where\("assignedDriverId","==",user.uid\)\.onSnapshot/);
});

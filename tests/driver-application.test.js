'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getPortalProfileDecision,
  getDriverAccessState,
} = require('../driver-application.js');

test('new users are initialized as customers even on the Driver portal', () => {
  assert.deepEqual(getPortalProfileDecision(null, 'driver'), { allowed: true, createRole: 'customer' });
});

test('Customer and approved Driver profiles can use both portals', () => {
  const customer = { role: 'customer' };
  const approved = { role: 'driver', driverApproved: true };
  assert.equal(getPortalProfileDecision(customer, 'driver').allowed, true);
  assert.equal(getPortalProfileDecision(approved, 'customer').allowed, true);
  assert.equal(getDriverAccessState(customer, { status: 'pending' }).approved, false);
  assert.equal(getDriverAccessState(approved, { status: 'approved' }).approved, true);
});

test('legacy unapproved and unexpected roles are not granted Driver access', () => {
  assert.equal(getPortalProfileDecision({ role: 'driver', driverApproved: false }, 'driver').allowed, true);
  assert.equal(getDriverAccessState({ role: 'driver', driverApproved: false }, null).approved, false);
  assert.equal(getPortalProfileDecision({ role: 'admin' }, 'customer').allowed, false);
  assert.equal(getDriverAccessState({ role: 'driver' }, null).approved, false);
});

test('pending and rejected applications do not grant Driver access', () => {
  const customer = { role: 'customer' };
  assert.equal(getDriverAccessState(customer, { status: 'pending' }).approved, false);
  assert.equal(getDriverAccessState(customer, { status: 'rejected' }).approved, false);
});

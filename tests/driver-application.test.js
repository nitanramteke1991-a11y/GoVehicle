'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getPortalProfileDecision,
  getDriverAccessState,
  getVehicleFormValues,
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

test('approved profile values populate the vehicle form', () => {
  assert.deepEqual(getVehicleFormValues({
    name: 'Nitin Ramteke', phone: '8698648634', registration: 'MH34CD4921',
    vehicleType: 'SUV', capacity: '6 seats'
  }), {
    name: 'Nitin Ramteke', phone: '8698648634', registration: 'MH34CD4921',
    vehicleType: 'SUV', capacity: '6 seats'
  });
});

test('application values fill missing profile fields without overriding saved profile values', () => {
  assert.deepEqual(getVehicleFormValues(
    { name: 'Saved Name', phone: '' },
    { name: 'Application Name', phone: '9876543210', registration: 'MH34AB1234', vehicleType: 'Sedan', capacity: '4 seats' }
  ), {
    name: 'Saved Name', phone: '9876543210', registration: 'MH34AB1234',
    vehicleType: 'Sedan', capacity: '4 seats'
  });
});

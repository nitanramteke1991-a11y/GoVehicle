'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fleet;
try { fleet = require('../goods-fleet.js'); } catch { fleet = null; }

test('goods fleet module exposes vehicle submission, review, and safe render helpers', () => {
  assert.ok(fleet, 'goods fleet module must be available');
  assert.equal(typeof fleet.buildGoodsVehiclePayload, 'function');
  assert.equal(typeof fleet.buildGoodsVehicleReviewUpdate, 'function');
  assert.equal(typeof fleet.renderOwnerFleetMarkup, 'function');
  assert.equal(typeof fleet.renderAdminFleetMarkup, 'function');
});

test('vehicle submission normalizes capacity and registration and begins pending/offline', () => {
  const payload = fleet.buildGoodsVehiclePayload({
    vehicleType: 'Mini Truck', capacity: '1.5', capacityUnit: 'tonne',
    registration: 'mh 34 ab 1234',
  }, 'owner-uid');
  assert.deepEqual(payload, {
    ownerUid: 'owner-uid', vehicleType: 'Mini Truck', capacityKg: 1500,
    registration: 'MH34AB1234', approvalStatus: 'pending', availability: 'offline',
  });
});

test('vehicle submission rejects unsupported types, invalid capacities, and missing owner', () => {
  assert.throws(() => fleet.buildGoodsVehiclePayload({
    vehicleType: 'Sedan', capacity: 1, capacityUnit: 'tonne', registration: 'MH34AB1234',
  }, 'owner-uid'));
  assert.throws(() => fleet.buildGoodsVehiclePayload({
    vehicleType: 'Truck', capacity: 0, capacityUnit: 'tonne', registration: 'MH34AB1234',
  }, 'owner-uid'));
  assert.throws(() => fleet.buildGoodsVehiclePayload({
    vehicleType: 'Truck', capacity: 1, capacityUnit: 'tonne', registration: 'MH34AB1234',
  }, ''));
  assert.throws(() => fleet.buildGoodsVehiclePayload({
    vehicleType: 'Truck', capacity: 1, capacityUnit: 'tonne', registration: 'bad',
  }, 'owner-uid'));
});

test('Admin review update is limited to approve or reject with required reviewer identity', () => {
  assert.deepEqual(fleet.buildGoodsVehicleReviewUpdate('approve', 'admin-uid', 'Checked'), {
    approvalStatus: 'approved', reviewedBy: 'admin-uid', rejectionReason: '',
  });
  assert.deepEqual(fleet.buildGoodsVehicleReviewUpdate('reject', 'admin-uid', 'Document unclear'), {
    approvalStatus: 'rejected', reviewedBy: 'admin-uid', rejectionReason: 'Document unclear',
  });
  assert.throws(() => fleet.buildGoodsVehicleReviewUpdate('approve', '', ''));
  assert.throws(() => fleet.buildGoodsVehicleReviewUpdate('pending', 'admin-uid', ''));
});

test('fleet cards escape untrusted vehicle and owner data', () => {
  const ownerMarkup = fleet.renderOwnerFleetMarkup([{
    id: 'v1', vehicleType: '<img src=x>', registration: 'MH34AB1234',
    capacityKg: 1000, approvalStatus: 'pending', availability: 'offline',
  }]);
  assert.match(ownerMarkup, /&lt;img src=x&gt;/);
  assert.doesNotMatch(ownerMarkup, /<img src=x>/);
  const adminMarkup = fleet.renderAdminFleetMarkup([{
    id: 'v2', ownerName: '<script>alert(1)</script>', vehicleType: 'Truck',
    registration: 'MH34CD5678', capacityKg: 5000, approvalStatus: 'pending',
  }]);
  assert.match(adminMarkup, /&lt;script&gt;/);
  assert.doesNotMatch(adminMarkup, /<script>/);
  assert.match(adminMarkup, /data-goods-review="approve"/);
  assert.match(adminMarkup, /data-goods-review="reject"/);
});

test('Driver and Admin portals expose the goods fleet workflow and load its scripts', () => {
  const driver = fs.readFileSync(path.join(__dirname, '..', 'driver.html'), 'utf8');
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(driver, /id="goodsVehicleForm"/);
  assert.match(driver, /id="goodsOwnerFleet"/);
  assert.match(admin, /id="adminGoodsVehicles"/);
  for (const page of [driver, admin]) {
    assert.ok(page.indexOf('goods-vehicle-model.js') < page.indexOf('goods-fleet-app.js'));
    assert.match(page, /goods-fleet-app\.js/);
  }
});

test('goods fleet browser integration script has valid JavaScript syntax', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'goods-fleet-app.js'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(source));
});

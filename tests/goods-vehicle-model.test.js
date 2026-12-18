'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

let goodsModel;
try {
  goodsModel = require('../goods-vehicle-model.js');
} catch {
  goodsModel = null;
}

test('goods vehicle model exposes capacity normalization and eligibility matching', () => {
  assert.ok(goodsModel, 'goods vehicle model must be available');
  assert.equal(typeof goodsModel.normalizeCapacityKg, 'function');
  assert.equal(typeof goodsModel.normalizeCargoWeightKg, 'function');
  assert.equal(typeof goodsModel.getEligibleGoodsVehicles, 'function');
});

test('capacity and cargo weight are normalized to kilograms', () => {
  assert.equal(goodsModel.normalizeCapacityKg(1, 'tonne'), 1000);
  assert.equal(goodsModel.normalizeCapacityKg(500, 'kg'), 500);
  assert.equal(goodsModel.normalizeCargoWeightKg(1.5, 'tonne'), 1500);
});

test('vehicle matching includes exact capacity and excludes undersized or unavailable vehicles', () => {
  const vehicles = [
    { id: 'exact', vehicleType: 'Pickup', capacityKg: 1000, approvalStatus: 'approved', availability: 'online' },
    { id: 'small', vehicleType: 'Pickup', capacityKg: 999, approvalStatus: 'approved', availability: 'online' },
    { id: 'offline', vehicleType: 'Mini Truck', capacityKg: 2000, approvalStatus: 'approved', availability: 'offline' },
    { id: 'pending', vehicleType: 'Truck', capacityKg: 5000, approvalStatus: 'pending', availability: 'online' },
  ];
  assert.deepEqual(
    goodsModel.getEligibleGoodsVehicles(vehicles, 1000).map(vehicle => vehicle.id),
    ['exact']
  );
});

test('invalid, zero, negative, and non-finite capacities or cargo weights are rejected', () => {
  for (const value of [0, -1, NaN, Infinity, 'abc', null, undefined]) {
    assert.throws(() => goodsModel.normalizeCapacityKg(value, 'kg'));
    assert.throws(() => goodsModel.normalizeCargoWeightKg(value, 'kg'));
  }
});

test('booking fields bind the selected approved vehicle and normalize cargo details', () => {
  const fields = goodsModel.buildGoodsBookingFields({
    id: 'goods-1', ownerUid: 'owner-1', vehicleType: 'Pickup',
    capacityKg: 1500, approvalStatus: 'approved', availability: 'online',
  }, {
    category: 'Furniture', weight: 1, unit: 'tonne',
    dimensions: '6x4x4 ft', loadingHelp: true, unloadingHelp: false,
  });
  assert.equal(fields.goodsVehicleId, 'goods-1');
  assert.equal(fields.goodsVehicleOwnerUid, 'owner-1');
  assert.equal(fields.goodsDetails.weightKg, 1000);
  assert.equal(fields.goodsDetails.weight, '1000');
  assert.equal(fields.goodsDetails.loadingHelp, true);
  assert.equal(fields.goodsDetails.unloadingHelp, false);
  assert.throws(() => goodsModel.buildGoodsBookingFields({
    id: 'small', ownerUid: 'owner-1', vehicleType: 'Pickup',
    capacityKg: 500, approvalStatus: 'approved', availability: 'online',
  }, { weight: 1, unit: 'tonne' }));
});

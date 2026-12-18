'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
require('../goods-vehicle-model.js');
const customer = require('../goods-customer.js');

const fleet = [
  { id: 'pickup-1', ownerUid: 'owner-1', vehicleType: 'Pickup', capacityKg: 1000, approvalStatus: 'approved', availability: 'online' },
  { id: 'truck-1', ownerUid: 'owner-2', vehicleType: 'Truck', capacityKg: 5000, approvalStatus: 'approved', availability: 'online' },
  { id: 'small-1', ownerUid: 'owner-3', vehicleType: 'Pickup', capacityKg: 500, approvalStatus: 'approved', availability: 'online' },
  { id: 'offline-1', ownerUid: 'owner-4', vehicleType: 'Mini Truck', capacityKg: 2000, approvalStatus: 'approved', availability: 'offline' },
  { id: 'pending-1', ownerUid: 'owner-5', vehicleType: 'Truck', capacityKg: 10000, approvalStatus: 'pending', availability: 'online' },
];

test('customer goods choices include only approved online vehicles with enough capacity', () => {
  assert.deepEqual(customer.getGoodsVehicleChoices(fleet, 1000).map(v => v.id), ['pickup-1', 'truck-1']);
});

test('customer goods choices reject invalid cargo weight', () => {
  assert.throws(() => customer.getGoodsVehicleChoices(fleet, 0), /वजन/);
});

test('customer goods vehicle markup safely displays capacity and a selectable vehicle', () => {
  const html = customer.renderGoodsVehicleChoices(fleet, 1000);
  assert.match(html, /data-goods-vehicle-id="pickup-1"/);
  assert.match(html, /Pickup/);
  assert.match(html, /1,000 kg/);
  assert.doesNotMatch(html, /offline-1|pending-1|small-1/);
  assert.doesNotMatch(customer.renderGoodsVehicleChoices([{ ...fleet[0], vehicleType: '<script>' }], 1000), /<script>/);
});

test('customer booking fields use the selected eligible vehicle and normalized cargo details', () => {
  const fields = customer.buildCustomerGoodsBookingFields(fleet, 'truck-1', {
    category: 'शेतीमाल', weight: '1.5', unit: 'tonne',
    dimensions: '6 x 4 x 4 ft', loadingHelp: true, unloadingHelp: false,
  });
  assert.equal(fields.goodsVehicleId, 'truck-1');
  assert.equal(fields.goodsVehicleOwnerUid, 'owner-2');
  assert.equal(fields.goodsDetails.weightKg, 1500);
  assert.equal(fields.goodsDetails.loadingHelp, true);
});

test('customer cannot book an unlisted, unavailable, or undersized goods vehicle', () => {
  for (const id of ['small-1', 'offline-1', 'pending-1', 'unknown']) {
    assert.throws(() => customer.buildCustomerGoodsBookingFields(fleet, id, {
      category: 'सामान', weight: 700, unit: 'kg',
    }), /वाहन|क्षमता|उपलब्ध/);
  }
});

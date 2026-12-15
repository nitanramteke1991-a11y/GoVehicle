'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { buildBookingPayload, getBookingServiceType, getBookingDisplayDetails } = require('../booking-model.js');

const futureDate = '2027-01-10';
const base = { service: 'ride', pickup: 'Gondpipari', drop: 'Chandrapur', date: futureDate, time: '10:30', vehicle: 'Sedan', quantity: '3' };

test('legacy ride and goods service values normalize to supported service types', () => {
  assert.equal(getBookingServiceType({ service: 'ride' }), 'ride');
  assert.equal(getBookingServiceType({ service: 'goods' }), 'goods');
  assert.equal(getBookingServiceType({}), 'ride');
});

test('local immediate booking has stable backward-compatible defaults', () => {
  const p = buildBookingPayload(base, new Date('2027-01-01T00:00:00'));
  assert.equal(p.service, 'ride');
  assert.equal(p.serviceType, 'ride');
  assert.equal(p.tripType, 'local');
  assert.equal(p.bookingMode, 'now');
  assert.equal(p.tripPlan, 'one_way');
  assert.equal(p.scheduleAt, null);
  assert.deepEqual(p.stops, []);
});

test('outstation round trip retains a valid return date', () => {
  const p = buildBookingPayload({ ...base, tripType: 'outstation', tripPlan: 'round_trip', returnDate: '2027-01-12' }, new Date('2027-01-01'));
  assert.equal(p.tripType, 'outstation');
  assert.equal(p.tripPlan, 'round_trip');
  assert.equal(p.returnAt.toISOString().slice(0, 10), '2027-01-12');
});

test('multi-city booking preserves ordered intermediate stops', () => {
  const p = buildBookingPayload({ ...base, tripType: 'outstation', tripPlan: 'multi_city', stops: ['Warora', 'Bhadravati', 'Chandrapur'] }, new Date('2027-01-01'));
  assert.deepEqual(p.stops, ['Warora', 'Bhadravati', 'Chandrapur']);
});

test('scheduled booking retains selected local date and time', () => {
  const p = buildBookingPayload({ ...base, bookingMode: 'scheduled' }, new Date('2027-01-01T00:00:00'));
  assert.equal(p.bookingMode, 'scheduled');
  assert.equal(p.scheduleAt.getFullYear(), 2027);
  assert.equal(p.scheduleAt.getMonth(), 0);
  assert.equal(p.scheduleAt.getDate(), 10);
  assert.equal(p.scheduleAt.getHours(), 10);
  assert.equal(p.scheduleAt.getMinutes(), 30);
});

test('goods details retain cargo, weight, dimensions and loading requirements', () => {
  const p = buildBookingPayload({ ...base, service: 'goods', vehicle: 'Pickup', quantity: '500 kg', goodsDetails: { category: 'Furniture', weight: '500 kg', dimensions: '6x4 ft', loadingHelp: true, unloadingHelp: false } }, new Date('2027-01-01'));
  assert.equal(p.serviceType, 'goods');
  assert.equal(p.goodsDetails.category, 'Furniture');
  assert.equal(p.goodsDetails.weight, '500 kg');
  assert.equal(p.goodsDetails.dimensions, '6x4 ft');
  assert.equal(p.goodsDetails.loadingHelp, true);
  assert.equal(p.goodsDetails.unloadingHelp, false);
});

test('missing route endpoints and unsupported enum values are rejected', () => {
  assert.throws(() => buildBookingPayload({ ...base, pickup: '' }), /Pickup/);
  assert.throws(() => buildBookingPayload({ ...base, service: 'parcel' }), /service/i);
  assert.throws(() => buildBookingPayload({ ...base, tripType: 'international' }), /trip/i);
  assert.throws(() => buildBookingPayload({ ...base, bookingMode: 'later' }), /booking/i);
});

test('past scheduled date/time is rejected', () => {
  assert.throws(() => buildBookingPayload({ ...base, bookingMode: 'scheduled', date: '2026-12-01', time: '09:00' }, new Date('2026-12-15T12:00:00')), /भविष्यात/);
});

test('old booking documents remain renderable through legacy fields', () => {
  assert.deepEqual(getBookingDisplayDetails({ service: 'goods', pickup: 'A', drop: 'B', date: '2026-12-20', time: '09:00' }), {
    serviceType: 'goods', tripType: 'local', bookingMode: 'now', tripPlan: 'one_way', scheduleAt: null, stops: [],
  });
});

test('customer booking page includes every new control exactly once and loads its model first', () => {
  const html = fs.readFileSync(require.resolve('../customer.html'), 'utf8');
  const ids = ['service', 'tripType', 'bookingMode', 'tripPlan', 'pickup', 'drop', 'date', 'time', 'returnDate', 'stops', 'vehicle', 'quantity', 'goodsFields', 'goodsCategory', 'goodsWeight', 'goodsDimensions', 'loadingHelp', 'unloadingHelp', 'book', 'estimateRoute'];
  for (const id of ids) {
    const count = (html.match(new RegExp('id="' + id + '"', 'g')) || []).length;
    assert.equal(count, 1, 'customer.html must contain #' + id + ' exactly once');
  }
  assert.ok(html.indexOf('booking-model.js') < html.indexOf('app.js'), 'booking model must load before app.js');
});

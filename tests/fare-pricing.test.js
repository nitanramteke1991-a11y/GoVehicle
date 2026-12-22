'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { calculateFare, createDefaultFareSettings } = require('../fare-pricing.js');

test('calculates local ride fare using the selected vehicle rate and minimum fare', () => {
  const settings = createDefaultFareSettings();
  const quote = calculateFare({ serviceType: 'ride', vehicle: 'Sedan', distanceKm: 10, tripType: 'local', tripPlan: 'one_way', bookingMode: 'now' }, settings);
  assert.equal(quote.currency, 'INR');
  assert.equal(quote.totalFare, 230);
  assert.equal(quote.distanceKm, 10);
  assert.equal(quote.breakdown.baseFare, 70);
  assert.equal(quote.breakdown.distanceFare, 160);
});

test('applies outstation and round-trip multipliers to billable distance', () => {
  const settings = createDefaultFareSettings();
  const quote = calculateFare({ serviceType: 'ride', vehicle: 'Sedan', distanceKm: 100, tripType: 'outstation', tripPlan: 'round_trip', bookingMode: 'now' }, settings);
  assert.equal(quote.billableDistanceKm, 240);
  assert.equal(quote.totalFare, 3910);
});

test('adds scheduled and goods loading fees without losing the minimum fare rule', () => {
  const settings = createDefaultFareSettings();
  settings.fees.scheduled = 25;
  settings.fees.loading = 100;
  settings.fees.unloading = 100;
  const quote = calculateFare({ serviceType: 'goods', vehicle: 'Pickup', distanceKm: 2, tripType: 'local', tripPlan: 'one_way', bookingMode: 'scheduled', goodsDetails: { loadingHelp: true, unloadingHelp: true } }, settings);
  assert.equal(quote.breakdown.minimumFareAdjustment, 34);
  assert.equal(quote.totalFare, 375);
});

test('rejects unsupported vehicles, invalid distances, and missing rates', () => {
  const settings = createDefaultFareSettings();
  assert.throws(() => calculateFare({ serviceType: 'ride', vehicle: 'Truck', distanceKm: 10 }, settings), /दर उपलब्ध नाही/);
  assert.throws(() => calculateFare({ serviceType: 'ride', vehicle: 'Sedan', distanceKm: 0 }, settings), /अंतर/);
  assert.throws(() => calculateFare({ serviceType: 'ride', vehicle: 'Sedan', distanceKm: -2 }, settings), /अंतर/);
});

test('Admin pricing editor and customer fare engine are included in the live pages', () => {
  const admin = fs.readFileSync(require.resolve('../admin.html'), 'utf8');
  const customer = fs.readFileSync(require.resolve('../customer.html'), 'utf8');
  assert.match(admin, /data-page="adminPricingPage"/);
  assert.match(admin, /id="fareRateEditor"/);
  assert.match(admin, /id="saveFareSettings"/);
  assert.ok(customer.indexOf('fare-pricing.js') < customer.indexOf('app.js'));
});


test('uses a separately configured outstation per-kilometre rate instead of the legacy multiplier', () => {
  const settings = createDefaultFareSettings();
  settings.rates.ride.Sedan.outstationPerKm = 20;
  const quote = calculateFare({
    serviceType: 'ride', vehicle: 'Sedan', distanceKm: 100,
    tripType: 'outstation', tripPlan: 'one_way', bookingMode: 'now',
  }, settings);
  assert.equal(quote.billableDistanceKm, 100);
  assert.equal(quote.breakdown.distanceFare, 2000);
  assert.equal(quote.totalFare, 2070);
});

test('uses the legacy outstation multiplier when no separate rate is configured', () => {
  const settings = createDefaultFareSettings();
  const quote = calculateFare({
    serviceType: 'ride', vehicle: 'Sedan', distanceKm: 100,
    tripType: 'outstation', tripPlan: 'one_way', bookingMode: 'now',
  }, settings);
  assert.equal(quote.billableDistanceKm, 120);
  assert.equal(quote.totalFare, 1990);
});

test('adds waiting fees only when a trusted positive waiting duration is supplied', () => {
  const settings = createDefaultFareSettings();
  settings.fees.waitingPerMinute = 5;
  const noWaiting = calculateFare({
    serviceType: 'ride', vehicle: 'Sedan', distanceKm: 10,
    tripType: 'local', tripPlan: 'one_way', bookingMode: 'now',
  }, settings);
  const waited = calculateFare({
    serviceType: 'ride', vehicle: 'Sedan', distanceKm: 10,
    tripType: 'local', tripPlan: 'one_way', bookingMode: 'now',
    waitingMinutes: 3,
  }, settings);
  assert.equal(noWaiting.totalFare, 230);
  assert.equal(waited.breakdown.waitingFee, 15);
  assert.equal(waited.totalFare, 245);
  assert.throws(() => calculateFare({
    serviceType: 'ride', vehicle: 'Sedan', distanceKm: 10, waitingMinutes: -1,
  }, settings), /Waiting मिनिटे/);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createQuoteHandler } = require('../api/payments/quote.js');

function responseRecorder() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; return this; },
    end(body) { this.body = JSON.parse(body); },
  };
}

function makeHandler(overrides = {}) {
  const calls = { quote: [], database: 0 };
  const handler = createQuoteHandler({
    authenticate: async () => ({ uid: 'customer-1' }),
    getAdmin: () => ({
      firestore: () => {
        calls.database += 1;
        return {};
      },
    }),
    getFareQuote: async (db, booking) => {
      calls.quote.push(booking);
      return {
        quote: {
          currency: 'INR',
          totalFare: 250,
          distanceKm: booking.distanceKm,
          billableDistanceKm: booking.distanceKm,
          settingsVersion: 1,
          breakdown: { baseFare: 50, distanceFare: 200 },
        },
        settingsVersion: 1,
      };
    },
    ...overrides,
  });
  return { handler, calls };
}

test('fare quote endpoint requires an authenticated POST request', async () => {
  const { handler } = makeHandler({
    authenticate: async () => { throw Object.assign(new Error('Authentication required.'), { status: 401 }); },
  });
  const res = responseRecorder();
  await handler({ method: 'POST', body: {}, headers: {} }, res);
  assert.equal(res.statusCode, 401);
  assert.match(res.body.error, /Authentication required/);
});

test('fare quote endpoint returns a server quote without writing booking or payment data', async () => {
  const { handler, calls } = makeHandler();
  const res = responseRecorder();
  await handler({
    method: 'POST',
    headers: {},
    body: {
      serviceType: 'ride',
      vehicle: 'Sedan',
      distanceKm: 12.5,
      tripType: 'outstation',
      bookingMode: 'scheduled',
      tripPlan: 'round_trip',
      goodsDetails: { loadingHelp: false, unloadingHelp: false },
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.quote.totalFare, 250);
  assert.equal(res.body.settingsVersion, 1);
  assert.deepEqual(calls.quote[0], {
    service: 'ride',
    serviceType: 'ride',
    vehicle: 'Sedan',
    distanceKm: 12.5,
    tripType: 'outstation',
    bookingMode: 'scheduled',
    tripPlan: 'round_trip',
    goodsDetails: { loadingHelp: false, unloadingHelp: false },
  });
  assert.equal(calls.database, 1);
});

test('fare quote endpoint rejects invalid distance and unsupported vehicle before reading fare settings', async () => {
  const { handler, calls } = makeHandler();
  for (const body of [
    { serviceType: 'ride', vehicle: 'Sedan', distanceKm: 0 },
    { serviceType: 'ride', vehicle: 'Hovercraft', distanceKm: 10 },
    { serviceType: 'unknown', vehicle: 'Sedan', distanceKm: 10 },
  ]) {
    const res = responseRecorder();
    await handler({ method: 'POST', headers: {}, body }, res);
    assert.equal(res.statusCode, 400);
  }
  assert.equal(calls.quote.length, 0);
  assert.equal(calls.database, 0);
});

test('fare quote endpoint rejects non-POST methods', async () => {
  const { handler } = makeHandler();
  const res = responseRecorder();
  await handler({ method: 'GET', headers: {}, body: {} }, res);
  assert.equal(res.statusCode, 405);
});

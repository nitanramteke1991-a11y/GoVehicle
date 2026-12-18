import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareWorkerCheckout } from '../worker-checkout.mjs';

test('Worker checkout creates booking, verifies route, then creates order in strict sequence', async () => {
  const calls = [];
  const api = {
    createBooking: async body => { calls.push(['createBooking', body]); return { bookingId: 'b-1' }; },
    verifyBookingRoute: async id => { calls.push(['verifyRoute', id]); return { route: { distanceKm: 42.75, durationSeconds: 3600 } }; },
    createPaymentOrder: async id => { calls.push(['createOrder', id]); return { orderId: 'order-1', amount: 510000, currency: 'INR', keyId: 'rzp_test_key' }; }
  };
  const result = await prepareWorkerCheckout({
    api,
    booking: { serviceType: 'ride', pickup: 'A', drop: 'B' },
    routeInfo: { pickupCoords: { lat: 19.7, lon: 79.7 }, dropCoords: { lat: 19.9, lon: 79.4 }, distanceKm: 40 }
  });
  assert.deepEqual(calls.map(call => call[0]), ['createBooking', 'verifyRoute', 'createOrder']);
  assert.equal(calls[1][1], 'b-1');
  assert.equal(calls[2][1], 'b-1');
  assert.equal(result.bookingId, 'b-1');
  assert.equal(result.route.distanceKm, 42.75);
  assert.equal(result.order.orderId, 'order-1');
});

test('Worker checkout never creates a payment order when route verification fails', async () => {
  let orderCreated = false;
  const api = {
    createBooking: async () => ({ bookingId: 'b-2' }),
    verifyBookingRoute: async () => { throw Object.assign(new Error('Routing unavailable'), { status: 503 }); },
    createPaymentOrder: async () => { orderCreated = true; return {}; }
  };
  await assert.rejects(prepareWorkerCheckout({
    api, booking: { serviceType: 'ride' },
    routeInfo: { pickupCoords: { lat: 19.7, lon: 79.7 }, dropCoords: { lat: 19.9, lon: 79.4 }, distanceKm: 30 }
  }), { status: 503 });
  assert.equal(orderCreated, false);
});

test('Worker checkout rejects missing booking or map coordinates before creating anything', async () => {
  let called = false;
  const api = { createBooking: async () => { called = true; } };
  await assert.rejects(prepareWorkerCheckout({ api, booking: {}, routeInfo: null }), /मार्ग/);
  assert.equal(called, false);
});

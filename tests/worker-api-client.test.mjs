import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const context = { URLSearchParams, URL, fetch: async () => { throw new Error('unexpected global fetch'); } };
context.window = context;
vm.runInNewContext(fs.readFileSync(path.join(root, 'worker-api-client.js'), 'utf8'), context);
const createClient = context.GoVehicleWorkerApi.createClient;

test('Worker API stays disabled until explicitly configured with HTTPS URL', async () => {
  const client = createClient({ auth: { currentUser: { getIdToken: async () => 'token' } },
    config: { enabled: false, baseUrl: 'https://api.example.workers.dev' }, fetchImpl: async () => { throw new Error('must not fetch'); } });
  assert.equal(client.isEnabled(), false);
  await assert.rejects(client.getProfile(), /अजून कॉन्फिगर/);
  const insecure = createClient({ auth: {}, config: { enabled: true, baseUrl: 'http://localhost:8787' }, fetchImpl: async () => ({}) });
  assert.equal(insecure.isEnabled(), false);
});

test('Worker API attaches Firebase ID token and serializes JSON body', async () => {
  let captured;
  const client = createClient({
    auth: { currentUser: { getIdToken: async () => 'firebase-id-token' } },
    config: { enabled: true, baseUrl: 'https://govehicle-api.example.workers.dev/' },
    fetchImpl: async (url, init) => { captured = { url, init }; return { ok: true, status: 200, json: async () => ({ profile: { role: 'customer' } }) }; }
  });
  const result = await client.updateProfile({ name: 'Test User' });
  assert.equal(result.profile.role, 'customer');
  assert.equal(captured.url, 'https://govehicle-api.example.workers.dev/api/profile');
  assert.equal(captured.init.method, 'PATCH');
  assert.equal(captured.init.headers.Authorization, 'Bearer firebase-id-token');
  assert.equal(captured.init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(captured.init.body), { name: 'Test User' });
});

test('Worker API rejects missing login and returns server error status', async () => {
  const noAuth = createClient({ auth: { currentUser: null }, config: { enabled: true, baseUrl: 'https://api.example.workers.dev' }, fetchImpl: async () => ({}) });
  await assert.rejects(noAuth.getProfile(), /Google Login/);
  const failing = createClient({ auth: { currentUser: { getIdToken: async () => 't' } }, config: { enabled: true, baseUrl: 'https://api.example.workers.dev' },
    fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ error: 'Admin only' }) }) });
  await assert.rejects(failing.getAdminBookings(), error => error.status === 403 && error.message === 'Admin only');
});


test('Worker API exposes admin driver review queue and customer trip-start decision', async () => {
  const calls = [];
  const client = createClient({
    auth: { currentUser: { getIdToken: async () => 'firebase-id-token' } },
    config: { enabled: true, baseUrl: 'https://govehicle-api.example.workers.dev' },
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
  });
  await client.getAdminDriverApplications('pending');
  await client.decideTripStart('booking-123', 'request-456', 'confirmed');
  assert.equal(calls[0].url, 'https://govehicle-api.example.workers.dev/api/admin/driver-applications?status=pending');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[1].url, 'https://govehicle-api.example.workers.dev/api/bookings/booking-123/start-decision');
  assert.equal(calls[1].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].init.body), { requestId: 'request-456', decision: 'confirmed' });
});


test('Worker API fetches one admin booking detail using a booking ID', async () => {
  let captured;
  const client = createClient({
    auth: { currentUser: { getIdToken: async () => 'firebase-id-token' } },
    config: { enabled: true, baseUrl: 'https://govehicle-api.example.workers.dev' },
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return { ok: true, status: 200, json: async () => ({ booking: { id: 'booking-123' } }) };
    }
  });
  const result = await client.getAdminBookingDetails('booking-123');
  assert.equal(result.booking.id, 'booking-123');
  assert.equal(captured.url, 'https://govehicle-api.example.workers.dev/api/admin/bookings/booking-123');
  assert.equal(captured.init.method, 'GET');
});

test('Worker API submits an Admin driver approval decision with an optional reason', async () => {
  let captured;
  const client = createClient({
    auth: { currentUser: { getIdToken: async () => 'firebase-id-token' } },
    config: { enabled: true, baseUrl: 'https://govehicle-api.example.workers.dev' },
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return { ok: true, status: 200, json: async () => ({ reviewed: true, approved: true }) };
    }
  });
  const result = await client.reviewDriverApplication('app-123', { decision: 'approved', reason: '' });
  assert.equal(result.reviewed, true);
  assert.equal(captured.url, 'https://govehicle-api.example.workers.dev/api/admin/driver-applications/app-123/review');
  assert.equal(captured.init.method, 'POST');
  assert.deepEqual(JSON.parse(captured.init.body), { decision: 'approved', reason: '' });
});

test('Worker API fetches the Admin reports summary', async () => {
  let captured;
  const client = createClient({
    auth: { currentUser: { getIdToken: async () => 'firebase-id-token' } },
    config: { enabled: true, baseUrl: 'https://govehicle-api.example.workers.dev' },
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return { ok: true, status: 200, json: async () => ({ summary: { totalBookings: 12 } }) };
    }
  });
  const result = await client.getAdminReports();
  assert.equal(result.summary.totalBookings, 12);
  assert.equal(captured.url, 'https://govehicle-api.example.workers.dev/api/admin/reports');
  assert.equal(captured.init.method, 'GET');
});

test('Worker API reads and saves Admin fare settings through the intended endpoints', async () => {
  const calls = [];
  const client = createClient({
    auth: { currentUser: { getIdToken: async () => 'firebase-id-token' } },
    config: { enabled: true, baseUrl: 'https://govehicle-api.example.workers.dev' },
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ settings: { currency: 'INR', version: 4 } }) };
    }
  });
  const read = await client.getFareSettings();
  const saved = await client.saveFareSettings({ currency: 'INR', rates: {}, multipliers: {}, fees: {} });
  assert.equal(read.settings.currency, 'INR');
  assert.equal(saved.settings.version, 4);
  assert.equal(calls[0].url, 'https://govehicle-api.example.workers.dev/api/fare-settings');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[1].url, 'https://govehicle-api.example.workers.dev/api/admin/fare-settings');
  assert.equal(calls[1].init.method, 'PUT');
});

test('Worker API encodes date range query parameters for Admin reports', async () => {
  let capturedUrl = '';
  const client = createClient({
    auth: { currentUser: { getIdToken: async () => 'firebase-id-token' } },
    config: { enabled: true, baseUrl: 'https://govehicle-api.example.workers.dev' },
    fetchImpl: async url => {
      capturedUrl = url;
      return { ok: true, status: 200, json: async () => ({ summary: { totalBookings: 3 } }) };
    }
  });
  await client.getAdminReports({ from: '2026-12-01', to: '2026-12-18' });
  assert.equal(capturedUrl, 'https://govehicle-api.example.workers.dev/api/admin/reports?from=2026-12-01&to=2026-12-18');
});


test('Worker API exposes customer route verification and Razorpay checkout endpoints', async () => {
  const calls = [];
  const client = createClient({
    auth: { currentUser: { getIdToken: async () => 'firebase-id-token' } },
    config: { enabled: true, baseUrl: 'https://govehicle-api.example.workers.dev' },
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ verified: true, orderId: 'order-1' }) };
    }
  });
  await client.verifyBookingRoute('booking-1');
  await client.createPaymentOrder('booking-1');
  await client.verifyPayment({ bookingId: 'booking-1', razorpay_order_id: 'order-1', razorpay_payment_id: 'pay-1', razorpay_signature: 'signature' });
  assert.deepEqual(calls.map(call => [call.url, call.init.method]), [
    ['https://govehicle-api.example.workers.dev/api/bookings/booking-1/verify-route', 'POST'],
    ['https://govehicle-api.example.workers.dev/api/payments/create-order', 'POST'],
    ['https://govehicle-api.example.workers.dev/api/payments/verify-payment', 'POST']
  ]);
  assert.deepEqual(JSON.parse(calls[0].init.body), {});
  assert.deepEqual(JSON.parse(calls[1].init.body), { bookingId: 'booking-1' });
  assert.deepEqual(JSON.parse(calls[2].init.body), {
    bookingId: 'booking-1', razorpay_order_id: 'order-1', razorpay_payment_id: 'pay-1', razorpay_signature: 'signature'
  });
});

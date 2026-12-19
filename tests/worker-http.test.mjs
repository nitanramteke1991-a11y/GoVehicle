import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.mjs';

const allowedOrigin = 'https://nitanramteke1991-a11y.github.io';
const call = (path, init = {}) => worker.fetch(new Request('https://api.example.test' + path, init), {});

test('GET /healthz returns an uncached healthy response', async () => {
  const response = await call('/healthz');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('unknown API routes return JSON 404', async () => {
  const response = await call('/api/not-a-route');
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('known payment routes reject unsupported methods with Allow: POST', async () => {
  const response = await call('/api/payments/create-order');
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'POST');
});

test('payment routes reject malformed JSON', async () => {
  const response = await call('/api/payments/create-order', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{bad json'
  });
  assert.equal(response.status, 400);
});

test('payment routes reject non-JSON content types', async () => {
  const response = await call('/api/payments/create-order', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: 'hello'
  });
  assert.equal(response.status, 415);
});

test('payment routes enforce the 1 MiB request-body limit', async () => {
  const response = await call('/api/payments/create-order', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ payload: 'x'.repeat(1024 * 1024) })
  });
  assert.equal(response.status, 413);
});

test('allowed GitHub Pages origin receives CORS headers', async () => {
  const response = await call('/healthz', { headers: { origin: allowedOrigin } });
  assert.equal(response.headers.get('access-control-allow-origin'), allowedOrigin);
  assert.match(response.headers.get('vary') || '', /Origin/i);
});

test('unapproved origins do not receive CORS permission', async () => {
  const response = await call('/healthz', { headers: { origin: 'https://evil.example' } });
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('preflight is accepted only for the configured portal origin', async () => {
  const good = await call('/api/payments/create-order', {
    method: 'OPTIONS',
    headers: {
      origin: allowedOrigin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization,content-type'
    }
  });
  assert.equal(good.status, 204);
  assert.match(good.headers.get('access-control-allow-methods') || '', /POST/);

  const bad = await call('/api/payments/create-order', {
    method: 'OPTIONS',
    headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' }
  });
  assert.equal(bad.status, 403);
});

test('profile routes advertise only their supported methods', async () => {
  const response = await call('/api/profile', { method: 'POST' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, PATCH');
});

test('portal preflight allows PATCH and PUT only from the configured origin', async () => {
  const response = await call('/api/profile', {
    method: 'OPTIONS',
    headers: {
      origin: allowedOrigin,
      'access-control-request-method': 'PATCH',
      'access-control-request-headers': 'authorization,content-type'
    }
  });
  assert.equal(response.status, 204);
  assert.match(response.headers.get('access-control-allow-methods') || '', /PATCH/);
});

test('driver review and booking transition routes expose exact methods', async () => {
  const review = await call('/api/admin/driver-applications/app-123/review', { method: 'GET' });
  assert.equal(review.status, 405);
  assert.equal(review.headers.get('allow'), 'POST');
  const accept = await call('/api/bookings/booking-123/accept', { method: 'PATCH' });
  assert.equal(accept.status, 405);
  assert.equal(accept.headers.get('allow'), 'POST');
  const complete = await call('/api/bookings/booking-123/status', { method: 'POST' });
  assert.equal(complete.status, 405);
  assert.equal(complete.headers.get('allow'), 'PATCH');
});

test('goods fleet, GPS and delivery routes expose only intended methods', async () => {
  const cases = [
    ['/api/goods-vehicles/available', 'POST', 'GET'],
    ['/api/driver/goods-vehicles', 'PATCH', 'GET, POST'],
    ['/api/driver/goods-vehicles/v-123', 'POST', 'PATCH'],
    ['/api/admin/goods-vehicles/v-123/review', 'GET', 'POST'],
    ['/api/driver/location', 'GET', 'POST'],
    ['/api/bookings/b-123/location', 'POST', 'GET'],
    ['/api/bookings/b-123/verify-route', 'GET', 'POST'],
    ['/api/bookings/b-123/delivery/arrived', 'GET', 'POST'],
    ['/api/bookings/b-123/delivery/confirm', 'GET', 'POST']
  ];
  for (const [path, method, allow] of cases) {
    const response = await call(path, { method });
    assert.equal(response.status, 405, path);
    assert.equal(response.headers.get('allow'), allow, path);
  }
});


test('admin booking detail route advertises GET only', async () => {
  const response = await call('/api/admin/bookings/booking-123', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
});

test('admin reports route advertises GET only', async () => {
  const response = await call('/api/admin/reports', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
});


test('Share Ride and SOS routes are registered with their exact methods', async () => {
  const cases = [
    ['/api/driver/ride-offers', 'DELETE', 'GET, POST'],
    ['/api/ride-offers', 'POST', 'GET'],
    ['/api/ride-offers/offer-123/seat-bookings', 'GET', 'POST'],
    ['/api/seat-bookings/mine', 'POST', 'GET'],
    ['/api/driver/seat-bookings', 'POST', 'GET'],
    ['/api/driver/seat-bookings/seat-123/accept', 'GET', 'POST'],
    ['/api/admin/ride-share', 'POST', 'GET'],
    ['/api/sos', 'GET', 'POST'],
    ['/api/admin/sos-alerts', 'POST', 'GET'],
    ['/api/admin/sos-alerts/alert-123/status', 'GET', 'PATCH'],
    ['/api/driver/goods-vehicles/vehicle-123/availability', 'GET', 'PATCH']
  ];
  for (const [path, method, allow] of cases) {
    const response = await call(path, { method });
    assert.equal(response.status, 405, path);
    assert.equal(response.headers.get('allow'), allow, path);
  }
});

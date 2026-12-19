import test from 'node:test';
import assert from 'node:assert/strict';
import { PORTAL_API_CONTRACTS } from '../worker/contracts/portal-api.mjs';

test('portal API contracts have unique method/path pairs', () => {
  const keys = PORTAL_API_CONTRACTS.map(route => route.method + ' ' + route.path);
  assert.equal(new Set(keys).size, keys.length);
});

test('every portal API contract has a purpose and an explicit authorization role', () => {
  const allowedRoles = new Set(['customer', 'driver', 'admin', 'webhook-signature']);
  for (const route of PORTAL_API_CONTRACTS) {
    assert.match(route.method, /^(GET|POST|PATCH|PUT|DELETE)$/);
    assert.match(route.path, /^\/api\//);
    assert.ok(route.purpose.length > 10, route.path);
    assert.ok(Array.isArray(route.roles) && route.roles.length > 0, route.path);
    for (const role of route.roles) assert.ok(allowedRoles.has(role), route.path + ': ' + role);
  }
});

test('sensitive state-changing portal contracts are not public', () => {
  const sensitive = PORTAL_API_CONTRACTS.filter(route =>
    /accept|start|status|location|delivery|review|fare-settings|sos-alerts|reservations|create-order|verify-payment/.test(route.path)
  );
  assert.ok(sensitive.length > 0);
  for (const route of sensitive) assert.ok(route.roles.length > 0 && !route.roles.includes('public'), route.path);
});

test('Razorpay webhook is signature-gated rather than Firebase-user-gated', () => {
  const webhook = PORTAL_API_CONTRACTS.find(route => route.path === '/api/webhooks/razorpay');
  assert.deepEqual(webhook.roles, ['webhook-signature']);
});

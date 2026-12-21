'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const createOrder = require('../netlify/functions/payments-create-order.js').handler;
const verifyPayment = require('../netlify/functions/payments-verify-payment.js').handler;
const fareQuote = require('../netlify/functions/payments-quote.js').handler;
const webhook = require('../netlify/functions/razorpay-webhook.js').handler;

function event(method, body = '{}', headers = {}) {
  return { httpMethod: method, headers: { 'content-type': 'application/json', ...headers }, body, isBase64Encoded: false };
}

test('Netlify payment functions reject unsupported methods', async () => {
  for (const handler of [createOrder, verifyPayment, fareQuote, webhook]) {
    const response = await handler(event('GET'));
    assert.equal(response.statusCode, 405);
    assert.match(JSON.parse(response.body).error, /Method not allowed/);
  }
});

test('Netlify payment functions preserve authentication checks', async () => {
  for (const handler of [createOrder, verifyPayment, fareQuote]) {
    const response = await handler(event('POST'));
    assert.equal(response.statusCode, 401);
    assert.match(JSON.parse(response.body).error, /Authentication required/);
  }
});

test('Netlify webhook receives the exact raw request body for signature validation', async () => {
  const previous = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = 'netlify_webhook_test_secret';
  try {
    const rawBody = '{"event":"payment.captured","payload":{}}';
    const response = await webhook(event('POST', rawBody, {
      'x-razorpay-signature': '0'.repeat(64),
      'x-razorpay-event-id': 'evt_netlify_test'
    }));
    assert.equal(response.statusCode, 400);
    assert.match(JSON.parse(response.body).error, /Invalid webhook signature/);
  } finally {
    if (previous === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previous;
  }
});

test('Netlify webhook rejects malformed base64 body safely', async () => {
  const previous = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = 'netlify_webhook_test_secret';
  try {
    const response = await webhook({
      ...event('POST', Buffer.from('not-json').toString('base64')),
      isBase64Encoded: true,
      headers: { 'content-type': 'application/json', 'x-razorpay-signature': '0'.repeat(64) }
    });
    assert.equal(response.statusCode, 400);
  } finally {
    if (previous === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previous;
  }
});

test('Netlify health function returns a small readiness response', async () => {
  const health = require('../netlify/functions/health.js').handler;
  const response = await health({});
  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { status: 'ok', service: 'GoVehicle payment API' });
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {
  paymentMatchesOrderAmount, verifyCheckoutSignature, verifyWebhookSignature
} = require('../api/_lib/razorpay.js');

test('accepts a valid Razorpay Checkout HMAC signature', () => {
  const secret='test_secret', orderId='order_test_123', paymentId='pay_test_123';
  const signature=crypto.createHmac('sha256',secret).update(orderId+'|'+paymentId).digest('hex');
  assert.equal(verifyCheckoutSignature(orderId,paymentId,signature,secret),true);
});

test('rejects changed or missing Razorpay signature fields', () => {
  const secret='test_secret', signature=crypto.createHmac('sha256',secret).update('order_1|pay_1').digest('hex');
  assert.equal(verifyCheckoutSignature('order_2','pay_1',signature,secret),false);
  assert.equal(verifyCheckoutSignature('order_1','pay_2',signature,secret),false);
  assert.equal(verifyCheckoutSignature('order_1','pay_1','bad',secret),false);
  assert.equal(verifyCheckoutSignature('','pay_1',signature,secret),false);
});

test('customer page is wired to Razorpay Checkout server endpoints', () => {
  const html=fs.readFileSync(path.join(__dirname,'..','customer.html'),'utf8');
  const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
  assert.match(html,/checkout\\.razorpay\\.com\\/v1\\/checkout\\.js/);
  assert.match(app,/\\/api\\/payments\\/create-order/);
  assert.match(app,/\\/api\\/payments\\/verify-payment/);
  assert.match(app,/paymentRequired:true,paymentStatus:"unpaid"/);
});

test('driver cannot accept a payment-required booking until paid', () => {
  const rules=fs.readFileSync(path.join(__dirname,'..','firestore.rules'),'utf8');
  assert.match(rules,/paymentRequired.*paymentStatus/);
});

test('verifies Razorpay webhook HMAC against the exact raw request body', () => {
  const secret = 'webhook_test_secret';
  const rawBody = Buffer.from('{"event":"payment.captured","payload":{}}');
  const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  assert.equal(verifyWebhookSignature(rawBody, signature, secret), true);
  assert.equal(verifyWebhookSignature(Buffer.from(rawBody.toString() + ' '), signature, secret), false);
  assert.equal(verifyWebhookSignature(rawBody, 'invalid', secret), false);
  assert.equal(verifyWebhookSignature(rawBody, signature, ''), false);
});

test('accepts exact Razorpay order amount', () => {
  assert.equal(paymentMatchesOrderAmount({ amount: 101500 }, 101500), true);
});

test('accepts a captured amount increased only by its exact Razorpay fee and GST', () => {
  assert.equal(paymentMatchesOrderAmount({ amount: 103896, fee: 2030, tax: 366 }, 101500), true);
  assert.equal(paymentMatchesOrderAmount({ amount: 103897, fee: 2030, tax: 366 }, 101500), false);
  assert.equal(paymentMatchesOrderAmount({ amount: 103896, fee: 2030 }, 101500), false);
  assert.equal(paymentMatchesOrderAmount({ amount: 103896, fee: 2030, tax: 365 }, 101500), false);
  assert.equal(paymentMatchesOrderAmount({ amount: 105000, fee: 2030, tax: 366 }, 101500), false);
  assert.equal(paymentMatchesOrderAmount({ amount: 103896, fee: -1, tax: 366 }, 101500), false);
});

test('webhook fetches canonical payment details before fee-aware amount validation', () => {
  const webhook = fs.readFileSync(path.join(__dirname,'..','api','webhooks','razorpay.js'),'utf8');
  assert.match(webhook,/fetchCapturedPayment\\(/);
  assert.match(webhook,/paymentMatchesOrderAmount\\(verifiedPayment, booking.paymentAmountPaise\\)/);
});

test('server exposes authenticated captured-payment reconciliation endpoint', () => {
  const server = fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
  const route = fs.readFileSync(path.join(__dirname,'..','api','payments','reconcile-captured.js'),'utf8');
  assert.match(server,/\\/api\\/payments\\/reconcile-captured/);
  assert.match(route,/authenticate\\(req\\)/);
  assert.match(route,/booking\\.customerId !== user\\.uid/);
  assert.match(route,/fetchCapturedPaymentForBooking/);
  assert.match(route,/paymentStatus:\\s*'paid'/);
  assert.match(route,/notes/);
});

test('checkout verification does not reset a completed trip to pending', () => {
  const route = fs.readFileSync(path.join(__dirname,'..','api','payments','verify-payment.js'),'utf8');
  assert.doesNotMatch(route,/status:\\s*'pending'/);
});

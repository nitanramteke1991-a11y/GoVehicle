'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { paymentMatchesOrderAmount, fetchCapturedPayment, fetchCapturedPaymentForOrder, verifyCheckoutSignature, verifyWebhookSignature } = require('../api/_lib/razorpay.js');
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
  assert.match(html,/checkout\.razorpay\.com\/v1\/checkout\.js/);
  assert.match(app,/\/api\/payments\/create-order/);
  assert.match(app,/\/api\/payments\/verify-payment/);
  assert.match(app,/paymentRequired:true,paymentStatus:"unpaid"/);
});
test('driver cannot accept a payment-required booking until paid', () => {
  const rules=fs.readFileSync(path.join(__dirname,'..','firestore.rules'),'utf8');
  assert.match(rules,/paymentRequired.*paymentStatus/);
});

test('webhook handler fetches canonical Razorpay payment details before fee-aware amount validation', () => {
  const webhook = fs.readFileSync(path.join(__dirname,'..','api','webhooks','razorpay.js'),'utf8');
  assert.match(webhook,/fetchCapturedPayment\(\s*payment\.id, payment\.order_id, initialBooking\.paymentAmountPaise\s*\)/);
  assert.match(webhook,/booking\.razorpayOrderId !== verifiedPayment\.order_id/);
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

test('accepts exact order amount when customer bears no additional Razorpay fees', () => {
  assert.equal(paymentMatchesOrderAmount({ amount: 101500 }, 101500), true);
});
test('accepts customer-paid Razorpay fee and GST only when they exactly explain the captured excess', () => {
  assert.equal(paymentMatchesOrderAmount({ amount: 103896, fee: 2030, tax: 366 }, 101500), true);
  assert.equal(paymentMatchesOrderAmount({ amount: 103897, fee: 2030, tax: 366 }, 101500), false);
  assert.equal(paymentMatchesOrderAmount({ amount: 103896, fee: 2030 }, 101500), false);
  assert.equal(paymentMatchesOrderAmount({ amount: 103896, fee: 2030, tax: 365 }, 101500), false);
});

test('server exposes authenticated captured-payment reconciliation for existing bookings', () => {
  const server = fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
  const route = fs.readFileSync(path.join(__dirname,'..','api','payments','reconcile-captured.js'),'utf8');
  const app = fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
  assert.match(server,/\/api\/payments\/reconcile-captured/);
  assert.match(route,/authenticate\(req\)/);
  assert.match(route,/booking\.customerId !== user\.uid/);
  assert.match(route,/fetchCapturedPayment\(paymentId, booking\.razorpayOrderId, booking\.paymentAmountPaise\)/);
  assert.match(route,/paymentStatus:\s*'paid'/);
  assert.match(app,/data-reconcile-payment/);
  assert.match(app,/\/api\/payments\/reconcile-captured/);
});


test('reconciliation verifies a supplied captured payment against the booking stored order ID', () => {
  const route = fs.readFileSync(path.join(__dirname,'..','api','payments','reconcile-captured.js'),'utf8');
  const helper = fs.readFileSync(path.join(__dirname,'..','api','_lib','razorpay.js'),'utf8');
  assert.match(route,/paymentId/);
  assert.match(route,/fetchCapturedPayment\(paymentId, booking\.razorpayOrderId, booking\.paymentAmountPaise\)/);
  assert.match(helper,/payment\.order_id/);
  assert.match(helper,/order\.amount !== expectedAmount/);
});


test('completed payment-required bookings remain payable until payment is captured', () => {
  const { isBookingPayable } = require('../api/payments/create-order.js');
  assert.equal(isBookingPayable({ status: 'completed', paymentRequired: true, paymentStatus: 'unpaid' }), true);
  assert.equal(isBookingPayable({ status: 'completed', paymentRequired: true, paymentStatus: 'created' }), true);
  assert.equal(isBookingPayable({ status: 'completed', paymentRequired: true, paymentStatus: 'paid' }), false);
  assert.equal(isBookingPayable({ status: 'cancelled', paymentRequired: true, paymentStatus: 'unpaid' }), false);
  assert.equal(isBookingPayable({ status: 'completed', paymentRequired: false, paymentStatus: 'unpaid' }), false);
});

test('Checkout verification must not reset a completed trip back to pending', () => {
  const route = fs.readFileSync(path.join(__dirname,'..','api','payments','verify-payment.js'),'utf8');
  assert.doesNotMatch(route,/status:\s*'pending'/);
});


test('verifies captured customer-fee payments against the original Razorpay order amount', async () => {
  const previousFetch = global.fetch;
  const previousKeyId = process.env.RAZORPAY_KEY_ID;
  const previousKeySecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
  process.env.RAZORPAY_KEY_SECRET = 'test_secret';
  global.fetch = async (url) => {
    if (String(url).endsWith('/payments/pay_fee123')) {
      return { ok: true, json: async () => ({
        id: 'pay_fee123', order_id: 'order_fee123', status: 'captured',
        amount: 103896, currency: 'INR'
      }) };
    }
    if (String(url).endsWith('/orders/order_fee123')) {
      return { ok: true, json: async () => ({
        id: 'order_fee123', amount: 101500, currency: 'INR'
      }) };
    }
    throw new Error('Unexpected Razorpay URL: ' + url);
  };
  try {
    const payment = await fetchCapturedPayment('pay_fee123', 'order_fee123', 101500);
    assert.equal(payment.id, 'pay_fee123');
  } finally {
    global.fetch = previousFetch;
    if (previousKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previousKeyId;
    if (previousKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousKeySecret;
  }
});

test('reconciliation searches the order payment list then verifies the canonical captured payment', async () => {
  const previousFetch = global.fetch;
  const previousKeyId = process.env.RAZORPAY_KEY_ID;
  const previousKeySecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
  process.env.RAZORPAY_KEY_SECRET = 'test_secret';
  const requested = [];
  global.fetch = async (url) => {
    requested.push(String(url));
    if (String(url).endsWith('/orders/order_fee123/payments')) {
      return { ok: true, json: async () => ({ items: [{
        id: 'pay_fee123', order_id: 'order_fee123', status: 'captured',
        amount: 103896, currency: 'INR'
      }] }) };
    }
    if (String(url).endsWith('/payments/pay_fee123')) {
      return { ok: true, json: async () => ({
        id: 'pay_fee123', order_id: 'order_fee123', status: 'captured',
        amount: 103896, currency: 'INR'
      }) };
    }
    if (String(url).endsWith('/orders/order_fee123')) {
      return { ok: true, json: async () => ({
        id: 'order_fee123', amount: 101500, currency: 'INR'
      }) };
    }
    throw new Error('Unexpected Razorpay URL: ' + url);
  };
  try {
    const payment = await fetchCapturedPaymentForOrder('order_fee123', 101500);
    assert.equal(payment.id, 'pay_fee123');
    assert.equal(requested.length, 3);
  } finally {
    global.fetch = previousFetch;
    if (previousKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previousKeyId;
    if (previousKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousKeySecret;
  }
});


test('already-paid booking accepts only an exact replay of its recorded Razorpay payment', () => {
  const { isSameRecordedPayment, isConflictingRecordedPayment } = require('../api/payments/verify-payment.js');
  const recorded = { paymentStatus: 'paid', razorpayPaymentId: 'pay_original_123' };
  assert.equal(isSameRecordedPayment(recorded, 'pay_original_123'), true);
  assert.equal(isSameRecordedPayment(recorded, 'pay_other_456'), false);
  assert.equal(isConflictingRecordedPayment(recorded, 'pay_other_456'), true);
  assert.equal(isConflictingRecordedPayment(recorded, 'pay_original_123'), false);
  assert.equal(isConflictingRecordedPayment({ paymentStatus: 'created' }, 'pay_original_123'), false);
});


test('already-paid reconciliation rejects a supplied payment ID that differs from the recorded payment', () => {
  const { isAlreadyPaidPaymentMatch } = require('../api/payments/reconcile-captured.js');
  const recorded = { paymentStatus: 'paid', razorpayPaymentId: 'pay_recorded_123' };
  assert.equal(isAlreadyPaidPaymentMatch(recorded, 'pay_recorded_123'), true);
  assert.equal(isAlreadyPaidPaymentMatch(recorded, 'pay_other_456'), false);
  assert.equal(isAlreadyPaidPaymentMatch(recorded, ''), true);
  assert.equal(isAlreadyPaidPaymentMatch({ paymentStatus: 'created' }, 'pay_recorded_123'), false);
});


test('reuses the existing Razorpay order on retry and verifies its canonical amount', async () => {
  const { fetchRazorpayOrder } = require('../api/_lib/razorpay.js');
  const previousFetch = global.fetch;
  const previousKeyId = process.env.RAZORPAY_KEY_ID;
  const previousKeySecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
  process.env.RAZORPAY_KEY_SECRET = 'test_secret';
  const requested = [];
  global.fetch = async (url) => {
    requested.push(String(url));
    return { ok: true, json: async () => ({
      id: 'order_existing123', amount: 101500, currency: 'INR', status: 'created'
    }) };
  };
  try {
    const order = await fetchRazorpayOrder('order_existing123', 101500);
    assert.equal(order.id, 'order_existing123');
    assert.equal(requested.length, 1);
    await assert.rejects(
      fetchRazorpayOrder('order_existing123', 101501),
      /amount does not match/
    );
  } finally {
    global.fetch = previousFetch;
    if (previousKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previousKeyId;
    if (previousKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousKeySecret;
  }
});

test('create-order route reuses an existing created order instead of creating a duplicate', () => {
  const route = fs.readFileSync(path.join(__dirname,'..','api','payments','create-order.js'),'utf8');
  const lock = fs.readFileSync(path.join(__dirname,'..','api','_lib','payment-order-lock.js'),'utf8');
  assert.match(route,/claim\.kind === 'existing'/);
  assert.ok(route.includes('fetchRazorpayOrder(booking.razorpayOrderId, booking.paymentAmountPaise)'));
  assert.match(lock,/paymentStatus === 'created'/);
  assert.match(route,/Existing payment order details are incomplete/);
});


test('concurrent create-order requests allow only one active order-creation claim', async () => {
  const { claimPaymentOrderCreation } = require('../api/_lib/payment-order-lock.js');
  let booking = { customerId: 'customer_1', status: 'pending', paymentStatus: 'unpaid' };
  let queue = Promise.resolve();
  const ref = {};
  const db = {
    runTransaction(work) {
      const run = async () => work({
        get: async () => ({ exists: true, data: () => ({ ...booking }) }),
        update: (_ref, patch) => { booking = { ...booking, ...patch }; }
      });
      const result = queue.then(run, run);
      queue = result.then(() => undefined, () => undefined);
      return result;
    }
  };
  const claims = await Promise.all([
    claimPaymentOrderCreation(db, ref, 'customer_1', 1000, 60000, 'claim_a'),
    claimPaymentOrderCreation(db, ref, 'customer_1', 1000, 60000, 'claim_b')
  ]);
  assert.equal(claims.filter(result => result.kind === 'claimed').length, 1);
  assert.equal(claims.filter(result => result.kind === 'busy').length, 1);
  assert.equal(booking.paymentOrderCreationStatus, 'creating');
});

test('expired create-order claim can be safely reclaimed by a later request', async () => {
  const { claimPaymentOrderCreation } = require('../api/_lib/payment-order-lock.js');
  let booking = {
    customerId: 'customer_1', status: 'pending', paymentStatus: 'unpaid',
    paymentOrderCreationStatus: 'creating', paymentOrderCreationToken: 'old',
    paymentOrderCreationLeaseUntilMs: 999
  };
  const db = {
    runTransaction: work => work({
      get: async () => ({ exists: true, data: () => ({ ...booking }) }),
      update: (_ref, patch) => { booking = { ...booking, ...patch }; }
    })
  };
  const result = await claimPaymentOrderCreation(db, {}, 'customer_1', 1000, 60000, 'new');
  assert.equal(result.kind, 'claimed');
  assert.equal(result.token, 'new');
  assert.equal(booking.paymentOrderCreationToken, 'new');
});

test('create-order route uses a Firestore transaction claim before contacting Razorpay', () => {
  const route = fs.readFileSync(path.join(__dirname,'..','api','payments','create-order.js'),'utf8');
  assert.match(route,/claimPaymentOrderCreation/);
  assert.match(route,/paymentOrderCreationToken/);
  assert.match(route,/runTransaction/);
});


test('cancelled bookings cannot reuse an old created payment order', async () => {
  const { claimPaymentOrderCreation } = require('../api/_lib/payment-order-lock.js');
  const booking = { customerId: 'customer_1', status: 'cancelled', paymentStatus: 'created', razorpayOrderId: 'order_old' };
  const db = { runTransaction: work => work({
    get: async () => ({ exists: true, data: () => ({ ...booking }) }),
    update: () => { throw new Error('Cancelled booking must not be claimed'); }
  }) };
  const result = await claimPaymentOrderCreation(db, {}, 'customer_1', 1000, 60000, 'claim_x');
  assert.equal(result.kind, 'not_payable');
});


test('payment order claim rejects invalid or excessively long leases', async () => {
  const { claimPaymentOrderCreation } = require('../api/_lib/payment-order-lock.js');
  await assert.rejects(
    claimPaymentOrderCreation({}, {}, 'customer_1', 1000, 600000, 'claim_bad'),
    /valid payment-order claim lease/
  );
});

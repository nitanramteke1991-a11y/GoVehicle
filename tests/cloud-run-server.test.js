'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { createServer } = require('../server.js');

async function withServer(run) {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try { await run('http://127.0.0.1:' + address.port); }
  finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

function request(url, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, options, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

test('Cloud Run server serves the customer, driver and admin portal entry points', async () => {
  await withServer(async base => {
    for (const page of ['/', '/customer.html', '/driver.html', '/admin.html']) {
      const response = await request(base + page);
      assert.equal(response.status, 200, page);
      assert.match(response.headers['content-type'], /text\/html/);
    }
  });
});

test('Cloud Run server does not expose repository and backend source files', async () => {
  await withServer(async base => {
    for (const path of ['/package.json', '/firestore.rules', '/api/_lib/razorpay.js', '/tests/razorpay-payment.test.js', '/.git/config']) {
      const response = await request(base + path);
      assert.equal(response.status, 404, path);
    }
  });
});

test('Cloud Run server dispatches payment API requests to existing handlers', async () => {
  await withServer(async base => {
    const response = await request(base + '/api/payments/create-order', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookingId: 'test-booking' })
    });
    assert.equal(response.status, 401);
    assert.match(JSON.parse(response.body).error, /Authentication required/);
  });
});

test('Cloud Run server dispatches admin refund requests to the authenticated refund handler', async () => {
  await withServer(async base => {
    const response = await request(base + '/api/payments/refund', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookingId: 'test-booking' })
    });
    assert.equal(response.status, 401);
    assert.match(JSON.parse(response.body).error, /Authentication required/);
  });
});

test('Cloud Run server dispatches fare quote API requests to the authenticated quote handler', async () => {
  await withServer(async base => {
    const response = await request(base + '/api/payments/quote', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        serviceType: 'ride', vehicle: 'Sedan', distanceKm: 12,
        tripType: 'local', bookingMode: 'now', tripPlan: 'one_way'
      })
    });
    assert.equal(response.status, 401);
    assert.match(JSON.parse(response.body).error, /Authentication required/);
  });
});

test('Cloud Run server dispatches SOS notification API requests to the authenticated handler', async () => {
  await withServer(async base => {
    const response = await request(base + '/api/sos/notify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ alertId: 'test-alert' })
    });
    assert.equal(response.status, 401);
    assert.match(JSON.parse(response.body).error, /Authentication required/);
  });
});

test('Cloud Run server dispatches device registration requests to the authenticated handler', async () => {
  await withServer(async base => {
    const response = await request(base + '/api/devices/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'test-fcm-token-long-enough', role: 'customer', active: true })
    });
    assert.equal(response.status, 401);
    assert.match(JSON.parse(response.body).error, /Authentication required/);
  });
});

test('Cloud Run server accepts binary KYC upload requests and authenticates before storage access', async () => {
  await withServer(async base => {
    const response = await request(base + '/api/kyc/upload', {
      method: 'POST',
      headers: {
        'content-type': 'image/jpeg',
        'x-kyc-document-type': 'licenseFront',
        'x-kyc-file-name-base64': Buffer.from('front.jpg').toString('base64url')
      },
      body: Buffer.from([0xff, 0xd8, 0xff])
    });
    assert.equal(response.status, 401);
    assert.match(JSON.parse(response.body).error, /Authentication required/);
  });
});

test('Cloud Run server rejects KYC upload bodies larger than 10 MiB before handler execution', async () => {
  await withServer(async base => {
    const response = await request(base + '/api/kyc/upload', {
      method: 'POST',
      headers: { 'content-type': 'application/pdf' },
      body: Buffer.alloc(10 * 1024 * 1024 + 1)
    });
    assert.equal(response.status, 413);
  });
});

test('Cloud Run server dispatches booking push notification requests to the authenticated handler', async () => {
  await withServer(async base => {
    const response = await request(base + '/api/bookings/notify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookingId: 'test-booking', event: 'new_booking' })
    });
    assert.equal(response.status, 401);
    assert.match(JSON.parse(response.body).error, /Authentication required/);
  });
});

test('Cloud Run server rejects malformed JSON with a client error', async () => {
  await withServer(async base => {
    const response = await request(base + '/api/payments/create-order', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not-json'
    });
    assert.equal(response.status, 400);
  });
});

test('Cloud Run server preserves raw webhook body and rejects an invalid Razorpay signature', async () => {
  const previous = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook_test_secret';
  try {
    await withServer(async base => {
      const rawBody = '{"event":"payment.captured","payload":{}}';
      const response = await request(base + '/api/webhooks/razorpay', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-razorpay-signature': '0'.repeat(64), 'x-razorpay-event-id': 'evt_test_1' },
        body: rawBody
      });
      assert.equal(response.status, 400);
      assert.match(JSON.parse(response.body).error, /Invalid webhook signature/);
    });
  } finally {
    if (previous === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previous;
  }
});

test('Cloud Run webhook acknowledges a valid signed non-payment event without touching Firestore', async () => {
  const previous = process.env.RAZORPAY_WEBHOOK_SECRET;
  const secret = 'webhook_test_secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = secret;
  try {
    await withServer(async base => {
      const rawBody = JSON.stringify({ event: 'payment.failed', payload: {} });
      const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
      const response = await request(base + '/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-razorpay-signature': signature,
          'x-razorpay-event-id': 'evt_ignored_1'
        },
        body: rawBody
      });
      assert.equal(response.status, 200);
      assert.deepEqual(JSON.parse(response.body), { received: true, ignored: true });
    });
  } finally {
    if (previous === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previous;
  }
});

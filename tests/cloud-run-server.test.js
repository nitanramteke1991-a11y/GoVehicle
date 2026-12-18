'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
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

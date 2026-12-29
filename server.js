'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_KYC_UPLOAD_BYTES = 10 * 1024 * 1024;
const API_HANDLERS = {
  '/api/payments/create-order': require('./api/payments/create-order.js'),
  '/api/payments/verify-payment': require('./api/payments/verify-payment.js'),
  '/api/payments/reconcile-captured': require('./api/payments/reconcile-captured.js'),
  '/api/payments/refund': require('./api/payments/refund.js'),
  '/api/payments/quote': require('./api/payments/quote.js'),
  '/api/sos/notify': require('./api/sos/notify.js'),
  '/api/bookings/notify': require('./api/bookings/notify.js'),
  '/api/kyc/upload': require('./api/kyc/upload.js'),
  '/api/kyc/download-url': require('./api/kyc/download-url.js'),
  '/api/devices/register': require('./api/devices/register.js'),
  '/api/webhooks/razorpay': require('./api/webhooks/razorpay.js')
};
const STATIC_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function responseAdapter(res) {
  return {
    status(code) { res.statusCode = code; return this; },
    setHeader(name, value) { res.setHeader(name, value); return this; },
    end(value) { res.end(value); }
  };
}

async function readRawBody(req, maxBytes = MAX_BODY_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const error = new Error('Request body is too large.');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req) {
  const rawBody = await readRawBody(req);
  if (!rawBody.length) return {};
  try {
    return JSON.parse(rawBody.toString('utf8'));
  } catch (_) {
    const error = new Error('Request body must contain valid JSON.');
    error.status = 400;
    throw error;
  }
}

function resolveStaticFile(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch (_) { return null; }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const segments = relative.split('/');
  if (segments.some(segment => !segment || segment.startsWith('.'))) return null;
  if (['api', 'tests', 'node_modules'].includes(segments[0]) || relative === 'server.js') return null;
  const extension = path.extname(relative).toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(STATIC_TYPES, extension)) return null;
  const absolute = path.resolve(ROOT, relative);
  if (!absolute.startsWith(ROOT + path.sep)) return null;
  return absolute;
}

async function handleRequest(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    res.end('ok');
    return;
  }

  const handler = API_HANDLERS[url.pathname.replace(/\/$/, '')];
  if (url.pathname.startsWith('/api/')) {
    if (!handler) {
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ error: 'API route not found.' }));
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { allow: 'POST', 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ error: 'Method not allowed.' }));
      return;
    }
    try {
      if (url.pathname.replace(/\/$/, '') === '/api/kyc/upload') {
        req.rawBody = await readRawBody(req, MAX_KYC_UPLOAD_BYTES);
        await handler(req, responseAdapter(res));
        return;
      }
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        res.writeHead(415, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ error: 'Content-Type must be application/json.' }));
        return;
      }
      req.rawBody = await readRawBody(req);
      try {
        req.body = req.rawBody.length ? JSON.parse(req.rawBody.toString('utf8')) : {};
      } catch (_) {
        const error = new Error('Request body must contain valid JSON.');
        error.status = 400;
        throw error;
      }
      await handler(req, responseAdapter(res));
    } catch (error) {
      if (!res.headersSent) {
        const status = error.status || 500;
        res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ error: status === 500 ? 'Request could not be completed.' : error.message }));
      }
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' });
    res.end();
    return;
  }

  const file = resolveStaticFile(url.pathname);
  if (!file) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  fs.readFile(file, (error, contents) => {
    if (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(error.code === 'ENOENT' ? 'Not found' : 'Unable to read file');
      return;
    }
    res.writeHead(200, {
      'content-type': STATIC_TYPES[path.extname(file).toLowerCase()],
      'content-length': contents.length,
      'x-content-type-options': 'nosniff',
      'cache-control': file.endsWith('.html') ? 'no-cache' : 'public, max-age=3600'
    });
    res.end(req.method === 'HEAD' ? undefined : contents);
  });
}

function createServer() {
  return http.createServer((req, res) => {
    handleRequest(req, res).catch(error => {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ error: 'Internal server error.' }));
      }
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  const server = createServer();
  server.listen(port, '0.0.0.0', () => {
    console.log('GoVehicle server listening on port ' + port);
  });
}

module.exports = { createServer, readJsonBody, readRawBody, resolveStaticFile };

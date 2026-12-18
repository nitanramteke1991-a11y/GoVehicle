const MAX_BODY_BYTES = 1024 * 1024;
const PORTAL_METHODS = new Map([
  ['/api/profile', new Set(['GET', 'PATCH'])],
  ['/api/fare-settings', new Set(['GET'])],
  ['/api/admin/fare-settings', new Set(['PUT'])],
  ['/api/bookings', new Set(['POST'])],
  ['/api/bookings/mine', new Set(['GET'])],
  ['/api/admin/bookings', new Set(['GET'])],
  ['/api/driver/application', new Set(['GET', 'POST'])],
  ['/api/admin/driver-applications', new Set(['GET'])],
  ['/api/admin/drivers', new Set(['GET'])],
  ['/api/driver/availability', new Set(['PATCH'])],
  ['/api/bookings/available', new Set(['GET'])],
  ['/api/bookings/assigned', new Set(['GET'])],
  ['/api/goods-vehicles/available', new Set(['GET'])],
  ['/api/driver/goods-vehicles', new Set(['GET', 'POST'])],
  ['/api/admin/goods-vehicles', new Set(['GET'])],
  ['/api/driver/location', new Set(['POST'])]
]);
function resolvePortalMethods(pathname) {
  const fixed = PORTAL_METHODS.get(pathname);
  if (fixed) return fixed;
  if (new RegExp('^/api/admin/driver-applications/[A-Za-z0-9_-]{1,128}/review
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/accept$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-request$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-decision$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/status$').test(pathname)) return new Set(['PATCH']);
  return null;
}
const PAYMENT_ROUTES = new Set([
  '/api/payments/create-order',
  '/api/payments/verify-payment',
  '/api/webhooks/razorpay'
]);
import { authenticateFirebaseRequest } from './auth/firebase-token.mjs';
import { createRazorpayOrder, verifyRazorpayCheckout, processRazorpayWebhook } from './payments/razorpay.mjs';
import { handlePortalRequest } from './portal.mjs';

const DEFAULT_ALLOWED_ORIGIN = 'https://nitanramteke1991-a11y.github.io';

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers
    }
  });
}

function withCors(response, origin, allowedOrigin) {
  const headers = new Headers(response.headers);
  headers.set('vary', 'Origin');
  if (origin && origin === allowedOrigin) {
    headers.set('access-control-allow-origin', allowedOrigin);
    headers.set('access-control-allow-headers', 'Authorization, Content-Type, X-Razorpay-Signature, X-Razorpay-Event-Id');
    headers.set('access-control-allow-methods', 'GET, POST, PATCH, PUT, OPTIONS');
    headers.set('access-control-max-age', '600');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function readJsonBody(request) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const contentType = request.headers.get('content-type') || '';
  if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    return { response: json({ error: 'Content-Type must be application/json' }, 415) };
  }
  const rawBody = new TextDecoder().decode(bytes);
  try {
    return { value: JSON.parse(rawBody), rawBody, bytes: new Uint8Array(bytes) };
  } catch {
    return { response: json({ error: 'Malformed JSON body' }, 400) };
  }
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const allowedOrigin = env.CORS_ORIGIN || DEFAULT_ALLOWED_ORIGIN;

  if (request.method === 'OPTIONS') {
    if (!origin || origin !== allowedOrigin) {
      return json({ error: 'Origin not allowed' }, 403);
    }
    const requestedMethod = request.headers.get('access-control-request-method');
    if (requestedMethod && !['GET', 'POST', 'PATCH', 'PUT'].includes(requestedMethod.toUpperCase())) {
      return withCors(json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST, PATCH, PUT' }), origin, allowedOrigin);
    }
    return withCors(new Response(null, {
      status: 204,
      headers: { 'cache-control': 'no-store' }
    }), origin, allowedOrigin);
  }

  let response;
  if (url.pathname === '/healthz') {
    response = request.method === 'GET'
      ? json({ ok: true })
      : json({ error: 'Method not allowed' }, 405, { allow: 'GET' });
    return withCors(response, origin, allowedOrigin);
  }

  if (!url.pathname.startsWith('/api/')) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const isPaymentRoute = PAYMENT_ROUTES.has(url.pathname);
  const portalMethods = resolvePortalMethods(url.pathname);
  if (!isPaymentRoute && !portalMethods) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const allowedMethods = isPaymentRoute ? new Set(['POST']) : portalMethods;
  if (!allowedMethods.has(request.method)) {
    response = json({ error: 'Method not allowed' }, 405, { allow: [...allowedMethods].join(', ') });
    return withCors(response, origin, allowedOrigin);
  }

  let parsed = { value: null, bytes: new Uint8Array() };
  if (request.method !== 'GET') {
    parsed = await readJsonBody(request);
    if (parsed.response) return withCors(parsed.response, origin, allowedOrigin);
  }

  try {
    if (!env.DB) throw Object.assign(new Error('Portal database is not configured.'), { status: 503 });
    if (portalMethods) {
      const claims = await authenticateFirebaseRequest(request, env);
      const result = await handlePortalRequest({ request, url, env, claims, db: env.DB, body: parsed.value });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }
    if (url.pathname === '/api/webhooks/razorpay') {
      const result = await processRazorpayWebhook({
        rawBody: parsed.bytes,
        signature: request.headers.get('x-razorpay-signature'),
        eventId: request.headers.get('x-razorpay-event-id'),
        env,
        db: env.DB
      });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }

    const claims = await authenticateFirebaseRequest(request, env);
    if (url.pathname === '/api/payments/create-order') {
      const bookingId = typeof parsed.value?.bookingId === 'string' ? parsed.value.bookingId.trim() : '';
      if (!bookingId || bookingId.length > 128) {
        response = json({ error: 'Valid bookingId is required.' }, 400);
      } else {
        const result = await createRazorpayOrder({ bookingId, customerUid: claims.sub, env, db: env.DB });
        response = json(result, 200);
      }
    } else {
      const { bookingId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.value || {};
      if (![bookingId, orderId, paymentId, signature].every(value => typeof value === 'string' && value.length)) {
        response = json({ error: 'Payment verification fields are required.' }, 400);
      } else if (bookingId.length > 128 || orderId.length > 128 || paymentId.length > 128 || signature.length > 256) {
        response = json({ error: 'Payment verification fields are invalid.' }, 400);
      } else {
        const result = await verifyRazorpayCheckout({
          bookingId, customerUid: claims.sub, orderId, paymentId, signature, env, db: env.DB
        });
        response = json(result, 200);
      }
    }
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    response = json({ error: status === 500 ? 'API request could not be completed.' : error.message }, status);
  }
  return withCors(response, origin, allowedOrigin);
}

export { MAX_BODY_BYTES };
).test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/admin/goods-vehicles/[A-Za-z0-9_-]{1,128}/review
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/accept$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-request$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-decision$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/status$').test(pathname)) return new Set(['PATCH']);
  return null;
}
const PAYMENT_ROUTES = new Set([
  '/api/payments/create-order',
  '/api/payments/verify-payment',
  '/api/webhooks/razorpay'
]);
import { authenticateFirebaseRequest } from './auth/firebase-token.mjs';
import { createRazorpayOrder, verifyRazorpayCheckout, processRazorpayWebhook } from './payments/razorpay.mjs';
import { handlePortalRequest } from './portal.mjs';

const DEFAULT_ALLOWED_ORIGIN = 'https://nitanramteke1991-a11y.github.io';

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers
    }
  });
}

function withCors(response, origin, allowedOrigin) {
  const headers = new Headers(response.headers);
  headers.set('vary', 'Origin');
  if (origin && origin === allowedOrigin) {
    headers.set('access-control-allow-origin', allowedOrigin);
    headers.set('access-control-allow-headers', 'Authorization, Content-Type, X-Razorpay-Signature, X-Razorpay-Event-Id');
    headers.set('access-control-allow-methods', 'GET, POST, PATCH, PUT, OPTIONS');
    headers.set('access-control-max-age', '600');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function readJsonBody(request) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const contentType = request.headers.get('content-type') || '';
  if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    return { response: json({ error: 'Content-Type must be application/json' }, 415) };
  }
  const rawBody = new TextDecoder().decode(bytes);
  try {
    return { value: JSON.parse(rawBody), rawBody, bytes: new Uint8Array(bytes) };
  } catch {
    return { response: json({ error: 'Malformed JSON body' }, 400) };
  }
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const allowedOrigin = env.CORS_ORIGIN || DEFAULT_ALLOWED_ORIGIN;

  if (request.method === 'OPTIONS') {
    if (!origin || origin !== allowedOrigin) {
      return json({ error: 'Origin not allowed' }, 403);
    }
    const requestedMethod = request.headers.get('access-control-request-method');
    if (requestedMethod && !['GET', 'POST', 'PATCH', 'PUT'].includes(requestedMethod.toUpperCase())) {
      return withCors(json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST, PATCH, PUT' }), origin, allowedOrigin);
    }
    return withCors(new Response(null, {
      status: 204,
      headers: { 'cache-control': 'no-store' }
    }), origin, allowedOrigin);
  }

  let response;
  if (url.pathname === '/healthz') {
    response = request.method === 'GET'
      ? json({ ok: true })
      : json({ error: 'Method not allowed' }, 405, { allow: 'GET' });
    return withCors(response, origin, allowedOrigin);
  }

  if (!url.pathname.startsWith('/api/')) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const isPaymentRoute = PAYMENT_ROUTES.has(url.pathname);
  const portalMethods = resolvePortalMethods(url.pathname);
  if (!isPaymentRoute && !portalMethods) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const allowedMethods = isPaymentRoute ? new Set(['POST']) : portalMethods;
  if (!allowedMethods.has(request.method)) {
    response = json({ error: 'Method not allowed' }, 405, { allow: [...allowedMethods].join(', ') });
    return withCors(response, origin, allowedOrigin);
  }

  let parsed = { value: null, bytes: new Uint8Array() };
  if (request.method !== 'GET') {
    parsed = await readJsonBody(request);
    if (parsed.response) return withCors(parsed.response, origin, allowedOrigin);
  }

  try {
    if (!env.DB) throw Object.assign(new Error('Portal database is not configured.'), { status: 503 });
    if (portalMethods) {
      const claims = await authenticateFirebaseRequest(request, env);
      const result = await handlePortalRequest({ request, url, env, claims, db: env.DB, body: parsed.value });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }
    if (url.pathname === '/api/webhooks/razorpay') {
      const result = await processRazorpayWebhook({
        rawBody: parsed.bytes,
        signature: request.headers.get('x-razorpay-signature'),
        eventId: request.headers.get('x-razorpay-event-id'),
        env,
        db: env.DB
      });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }

    const claims = await authenticateFirebaseRequest(request, env);
    if (url.pathname === '/api/payments/create-order') {
      const bookingId = typeof parsed.value?.bookingId === 'string' ? parsed.value.bookingId.trim() : '';
      if (!bookingId || bookingId.length > 128) {
        response = json({ error: 'Valid bookingId is required.' }, 400);
      } else {
        const result = await createRazorpayOrder({ bookingId, customerUid: claims.sub, env, db: env.DB });
        response = json(result, 200);
      }
    } else {
      const { bookingId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.value || {};
      if (![bookingId, orderId, paymentId, signature].every(value => typeof value === 'string' && value.length)) {
        response = json({ error: 'Payment verification fields are required.' }, 400);
      } else if (bookingId.length > 128 || orderId.length > 128 || paymentId.length > 128 || signature.length > 256) {
        response = json({ error: 'Payment verification fields are invalid.' }, 400);
      } else {
        const result = await verifyRazorpayCheckout({
          bookingId, customerUid: claims.sub, orderId, paymentId, signature, env, db: env.DB
        });
        response = json(result, 200);
      }
    }
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    response = json({ error: status === 500 ? 'API request could not be completed.' : error.message }, status);
  }
  return withCors(response, origin, allowedOrigin);
}

export { MAX_BODY_BYTES };
).test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/driver/goods-vehicles/[A-Za-z0-9_-]{1,128}
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/accept$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-request$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-decision$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/status$').test(pathname)) return new Set(['PATCH']);
  return null;
}
const PAYMENT_ROUTES = new Set([
  '/api/payments/create-order',
  '/api/payments/verify-payment',
  '/api/webhooks/razorpay'
]);
import { authenticateFirebaseRequest } from './auth/firebase-token.mjs';
import { createRazorpayOrder, verifyRazorpayCheckout, processRazorpayWebhook } from './payments/razorpay.mjs';
import { handlePortalRequest } from './portal.mjs';

const DEFAULT_ALLOWED_ORIGIN = 'https://nitanramteke1991-a11y.github.io';

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers
    }
  });
}

function withCors(response, origin, allowedOrigin) {
  const headers = new Headers(response.headers);
  headers.set('vary', 'Origin');
  if (origin && origin === allowedOrigin) {
    headers.set('access-control-allow-origin', allowedOrigin);
    headers.set('access-control-allow-headers', 'Authorization, Content-Type, X-Razorpay-Signature, X-Razorpay-Event-Id');
    headers.set('access-control-allow-methods', 'GET, POST, PATCH, PUT, OPTIONS');
    headers.set('access-control-max-age', '600');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function readJsonBody(request) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const contentType = request.headers.get('content-type') || '';
  if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    return { response: json({ error: 'Content-Type must be application/json' }, 415) };
  }
  const rawBody = new TextDecoder().decode(bytes);
  try {
    return { value: JSON.parse(rawBody), rawBody, bytes: new Uint8Array(bytes) };
  } catch {
    return { response: json({ error: 'Malformed JSON body' }, 400) };
  }
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const allowedOrigin = env.CORS_ORIGIN || DEFAULT_ALLOWED_ORIGIN;

  if (request.method === 'OPTIONS') {
    if (!origin || origin !== allowedOrigin) {
      return json({ error: 'Origin not allowed' }, 403);
    }
    const requestedMethod = request.headers.get('access-control-request-method');
    if (requestedMethod && !['GET', 'POST', 'PATCH', 'PUT'].includes(requestedMethod.toUpperCase())) {
      return withCors(json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST, PATCH, PUT' }), origin, allowedOrigin);
    }
    return withCors(new Response(null, {
      status: 204,
      headers: { 'cache-control': 'no-store' }
    }), origin, allowedOrigin);
  }

  let response;
  if (url.pathname === '/healthz') {
    response = request.method === 'GET'
      ? json({ ok: true })
      : json({ error: 'Method not allowed' }, 405, { allow: 'GET' });
    return withCors(response, origin, allowedOrigin);
  }

  if (!url.pathname.startsWith('/api/')) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const isPaymentRoute = PAYMENT_ROUTES.has(url.pathname);
  const portalMethods = resolvePortalMethods(url.pathname);
  if (!isPaymentRoute && !portalMethods) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const allowedMethods = isPaymentRoute ? new Set(['POST']) : portalMethods;
  if (!allowedMethods.has(request.method)) {
    response = json({ error: 'Method not allowed' }, 405, { allow: [...allowedMethods].join(', ') });
    return withCors(response, origin, allowedOrigin);
  }

  let parsed = { value: null, bytes: new Uint8Array() };
  if (request.method !== 'GET') {
    parsed = await readJsonBody(request);
    if (parsed.response) return withCors(parsed.response, origin, allowedOrigin);
  }

  try {
    if (!env.DB) throw Object.assign(new Error('Portal database is not configured.'), { status: 503 });
    if (portalMethods) {
      const claims = await authenticateFirebaseRequest(request, env);
      const result = await handlePortalRequest({ request, url, env, claims, db: env.DB, body: parsed.value });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }
    if (url.pathname === '/api/webhooks/razorpay') {
      const result = await processRazorpayWebhook({
        rawBody: parsed.bytes,
        signature: request.headers.get('x-razorpay-signature'),
        eventId: request.headers.get('x-razorpay-event-id'),
        env,
        db: env.DB
      });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }

    const claims = await authenticateFirebaseRequest(request, env);
    if (url.pathname === '/api/payments/create-order') {
      const bookingId = typeof parsed.value?.bookingId === 'string' ? parsed.value.bookingId.trim() : '';
      if (!bookingId || bookingId.length > 128) {
        response = json({ error: 'Valid bookingId is required.' }, 400);
      } else {
        const result = await createRazorpayOrder({ bookingId, customerUid: claims.sub, env, db: env.DB });
        response = json(result, 200);
      }
    } else {
      const { bookingId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.value || {};
      if (![bookingId, orderId, paymentId, signature].every(value => typeof value === 'string' && value.length)) {
        response = json({ error: 'Payment verification fields are required.' }, 400);
      } else if (bookingId.length > 128 || orderId.length > 128 || paymentId.length > 128 || signature.length > 256) {
        response = json({ error: 'Payment verification fields are invalid.' }, 400);
      } else {
        const result = await verifyRazorpayCheckout({
          bookingId, customerUid: claims.sub, orderId, paymentId, signature, env, db: env.DB
        });
        response = json(result, 200);
      }
    }
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    response = json({ error: status === 500 ? 'API request could not be completed.' : error.message }, status);
  }
  return withCors(response, origin, allowedOrigin);
}

export { MAX_BODY_BYTES };
).test(pathname)) return new Set(['PATCH']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/location
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/accept$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-request$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-decision$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/status$').test(pathname)) return new Set(['PATCH']);
  return null;
}
const PAYMENT_ROUTES = new Set([
  '/api/payments/create-order',
  '/api/payments/verify-payment',
  '/api/webhooks/razorpay'
]);
import { authenticateFirebaseRequest } from './auth/firebase-token.mjs';
import { createRazorpayOrder, verifyRazorpayCheckout, processRazorpayWebhook } from './payments/razorpay.mjs';
import { handlePortalRequest } from './portal.mjs';

const DEFAULT_ALLOWED_ORIGIN = 'https://nitanramteke1991-a11y.github.io';

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers
    }
  });
}

function withCors(response, origin, allowedOrigin) {
  const headers = new Headers(response.headers);
  headers.set('vary', 'Origin');
  if (origin && origin === allowedOrigin) {
    headers.set('access-control-allow-origin', allowedOrigin);
    headers.set('access-control-allow-headers', 'Authorization, Content-Type, X-Razorpay-Signature, X-Razorpay-Event-Id');
    headers.set('access-control-allow-methods', 'GET, POST, PATCH, PUT, OPTIONS');
    headers.set('access-control-max-age', '600');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function readJsonBody(request) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const contentType = request.headers.get('content-type') || '';
  if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    return { response: json({ error: 'Content-Type must be application/json' }, 415) };
  }
  const rawBody = new TextDecoder().decode(bytes);
  try {
    return { value: JSON.parse(rawBody), rawBody, bytes: new Uint8Array(bytes) };
  } catch {
    return { response: json({ error: 'Malformed JSON body' }, 400) };
  }
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const allowedOrigin = env.CORS_ORIGIN || DEFAULT_ALLOWED_ORIGIN;

  if (request.method === 'OPTIONS') {
    if (!origin || origin !== allowedOrigin) {
      return json({ error: 'Origin not allowed' }, 403);
    }
    const requestedMethod = request.headers.get('access-control-request-method');
    if (requestedMethod && !['GET', 'POST', 'PATCH', 'PUT'].includes(requestedMethod.toUpperCase())) {
      return withCors(json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST, PATCH, PUT' }), origin, allowedOrigin);
    }
    return withCors(new Response(null, {
      status: 204,
      headers: { 'cache-control': 'no-store' }
    }), origin, allowedOrigin);
  }

  let response;
  if (url.pathname === '/healthz') {
    response = request.method === 'GET'
      ? json({ ok: true })
      : json({ error: 'Method not allowed' }, 405, { allow: 'GET' });
    return withCors(response, origin, allowedOrigin);
  }

  if (!url.pathname.startsWith('/api/')) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const isPaymentRoute = PAYMENT_ROUTES.has(url.pathname);
  const portalMethods = resolvePortalMethods(url.pathname);
  if (!isPaymentRoute && !portalMethods) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const allowedMethods = isPaymentRoute ? new Set(['POST']) : portalMethods;
  if (!allowedMethods.has(request.method)) {
    response = json({ error: 'Method not allowed' }, 405, { allow: [...allowedMethods].join(', ') });
    return withCors(response, origin, allowedOrigin);
  }

  let parsed = { value: null, bytes: new Uint8Array() };
  if (request.method !== 'GET') {
    parsed = await readJsonBody(request);
    if (parsed.response) return withCors(parsed.response, origin, allowedOrigin);
  }

  try {
    if (!env.DB) throw Object.assign(new Error('Portal database is not configured.'), { status: 503 });
    if (portalMethods) {
      const claims = await authenticateFirebaseRequest(request, env);
      const result = await handlePortalRequest({ request, url, env, claims, db: env.DB, body: parsed.value });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }
    if (url.pathname === '/api/webhooks/razorpay') {
      const result = await processRazorpayWebhook({
        rawBody: parsed.bytes,
        signature: request.headers.get('x-razorpay-signature'),
        eventId: request.headers.get('x-razorpay-event-id'),
        env,
        db: env.DB
      });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }

    const claims = await authenticateFirebaseRequest(request, env);
    if (url.pathname === '/api/payments/create-order') {
      const bookingId = typeof parsed.value?.bookingId === 'string' ? parsed.value.bookingId.trim() : '';
      if (!bookingId || bookingId.length > 128) {
        response = json({ error: 'Valid bookingId is required.' }, 400);
      } else {
        const result = await createRazorpayOrder({ bookingId, customerUid: claims.sub, env, db: env.DB });
        response = json(result, 200);
      }
    } else {
      const { bookingId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.value || {};
      if (![bookingId, orderId, paymentId, signature].every(value => typeof value === 'string' && value.length)) {
        response = json({ error: 'Payment verification fields are required.' }, 400);
      } else if (bookingId.length > 128 || orderId.length > 128 || paymentId.length > 128 || signature.length > 256) {
        response = json({ error: 'Payment verification fields are invalid.' }, 400);
      } else {
        const result = await verifyRazorpayCheckout({
          bookingId, customerUid: claims.sub, orderId, paymentId, signature, env, db: env.DB
        });
        response = json(result, 200);
      }
    }
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    response = json({ error: status === 500 ? 'API request could not be completed.' : error.message }, status);
  }
  return withCors(response, origin, allowedOrigin);
}

export { MAX_BODY_BYTES };
).test(pathname)) return new Set(['GET']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/delivery/arrived
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/accept$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-request$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-decision$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/status$').test(pathname)) return new Set(['PATCH']);
  return null;
}
const PAYMENT_ROUTES = new Set([
  '/api/payments/create-order',
  '/api/payments/verify-payment',
  '/api/webhooks/razorpay'
]);
import { authenticateFirebaseRequest } from './auth/firebase-token.mjs';
import { createRazorpayOrder, verifyRazorpayCheckout, processRazorpayWebhook } from './payments/razorpay.mjs';
import { handlePortalRequest } from './portal.mjs';

const DEFAULT_ALLOWED_ORIGIN = 'https://nitanramteke1991-a11y.github.io';

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers
    }
  });
}

function withCors(response, origin, allowedOrigin) {
  const headers = new Headers(response.headers);
  headers.set('vary', 'Origin');
  if (origin && origin === allowedOrigin) {
    headers.set('access-control-allow-origin', allowedOrigin);
    headers.set('access-control-allow-headers', 'Authorization, Content-Type, X-Razorpay-Signature, X-Razorpay-Event-Id');
    headers.set('access-control-allow-methods', 'GET, POST, PATCH, PUT, OPTIONS');
    headers.set('access-control-max-age', '600');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function readJsonBody(request) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const contentType = request.headers.get('content-type') || '';
  if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    return { response: json({ error: 'Content-Type must be application/json' }, 415) };
  }
  const rawBody = new TextDecoder().decode(bytes);
  try {
    return { value: JSON.parse(rawBody), rawBody, bytes: new Uint8Array(bytes) };
  } catch {
    return { response: json({ error: 'Malformed JSON body' }, 400) };
  }
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const allowedOrigin = env.CORS_ORIGIN || DEFAULT_ALLOWED_ORIGIN;

  if (request.method === 'OPTIONS') {
    if (!origin || origin !== allowedOrigin) {
      return json({ error: 'Origin not allowed' }, 403);
    }
    const requestedMethod = request.headers.get('access-control-request-method');
    if (requestedMethod && !['GET', 'POST', 'PATCH', 'PUT'].includes(requestedMethod.toUpperCase())) {
      return withCors(json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST, PATCH, PUT' }), origin, allowedOrigin);
    }
    return withCors(new Response(null, {
      status: 204,
      headers: { 'cache-control': 'no-store' }
    }), origin, allowedOrigin);
  }

  let response;
  if (url.pathname === '/healthz') {
    response = request.method === 'GET'
      ? json({ ok: true })
      : json({ error: 'Method not allowed' }, 405, { allow: 'GET' });
    return withCors(response, origin, allowedOrigin);
  }

  if (!url.pathname.startsWith('/api/')) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const isPaymentRoute = PAYMENT_ROUTES.has(url.pathname);
  const portalMethods = resolvePortalMethods(url.pathname);
  if (!isPaymentRoute && !portalMethods) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const allowedMethods = isPaymentRoute ? new Set(['POST']) : portalMethods;
  if (!allowedMethods.has(request.method)) {
    response = json({ error: 'Method not allowed' }, 405, { allow: [...allowedMethods].join(', ') });
    return withCors(response, origin, allowedOrigin);
  }

  let parsed = { value: null, bytes: new Uint8Array() };
  if (request.method !== 'GET') {
    parsed = await readJsonBody(request);
    if (parsed.response) return withCors(parsed.response, origin, allowedOrigin);
  }

  try {
    if (!env.DB) throw Object.assign(new Error('Portal database is not configured.'), { status: 503 });
    if (portalMethods) {
      const claims = await authenticateFirebaseRequest(request, env);
      const result = await handlePortalRequest({ request, url, env, claims, db: env.DB, body: parsed.value });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }
    if (url.pathname === '/api/webhooks/razorpay') {
      const result = await processRazorpayWebhook({
        rawBody: parsed.bytes,
        signature: request.headers.get('x-razorpay-signature'),
        eventId: request.headers.get('x-razorpay-event-id'),
        env,
        db: env.DB
      });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }

    const claims = await authenticateFirebaseRequest(request, env);
    if (url.pathname === '/api/payments/create-order') {
      const bookingId = typeof parsed.value?.bookingId === 'string' ? parsed.value.bookingId.trim() : '';
      if (!bookingId || bookingId.length > 128) {
        response = json({ error: 'Valid bookingId is required.' }, 400);
      } else {
        const result = await createRazorpayOrder({ bookingId, customerUid: claims.sub, env, db: env.DB });
        response = json(result, 200);
      }
    } else {
      const { bookingId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.value || {};
      if (![bookingId, orderId, paymentId, signature].every(value => typeof value === 'string' && value.length)) {
        response = json({ error: 'Payment verification fields are required.' }, 400);
      } else if (bookingId.length > 128 || orderId.length > 128 || paymentId.length > 128 || signature.length > 256) {
        response = json({ error: 'Payment verification fields are invalid.' }, 400);
      } else {
        const result = await verifyRazorpayCheckout({
          bookingId, customerUid: claims.sub, orderId, paymentId, signature, env, db: env.DB
        });
        response = json(result, 200);
      }
    }
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    response = json({ error: status === 500 ? 'API request could not be completed.' : error.message }, status);
  }
  return withCors(response, origin, allowedOrigin);
}

export { MAX_BODY_BYTES };
).test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/delivery/confirm
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/accept$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-request$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-decision$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/status$').test(pathname)) return new Set(['PATCH']);
  return null;
}
const PAYMENT_ROUTES = new Set([
  '/api/payments/create-order',
  '/api/payments/verify-payment',
  '/api/webhooks/razorpay'
]);
import { authenticateFirebaseRequest } from './auth/firebase-token.mjs';
import { createRazorpayOrder, verifyRazorpayCheckout, processRazorpayWebhook } from './payments/razorpay.mjs';
import { handlePortalRequest } from './portal.mjs';

const DEFAULT_ALLOWED_ORIGIN = 'https://nitanramteke1991-a11y.github.io';

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers
    }
  });
}

function withCors(response, origin, allowedOrigin) {
  const headers = new Headers(response.headers);
  headers.set('vary', 'Origin');
  if (origin && origin === allowedOrigin) {
    headers.set('access-control-allow-origin', allowedOrigin);
    headers.set('access-control-allow-headers', 'Authorization, Content-Type, X-Razorpay-Signature, X-Razorpay-Event-Id');
    headers.set('access-control-allow-methods', 'GET, POST, PATCH, PUT, OPTIONS');
    headers.set('access-control-max-age', '600');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function readJsonBody(request) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const contentType = request.headers.get('content-type') || '';
  if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    return { response: json({ error: 'Content-Type must be application/json' }, 415) };
  }
  const rawBody = new TextDecoder().decode(bytes);
  try {
    return { value: JSON.parse(rawBody), rawBody, bytes: new Uint8Array(bytes) };
  } catch {
    return { response: json({ error: 'Malformed JSON body' }, 400) };
  }
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const allowedOrigin = env.CORS_ORIGIN || DEFAULT_ALLOWED_ORIGIN;

  if (request.method === 'OPTIONS') {
    if (!origin || origin !== allowedOrigin) {
      return json({ error: 'Origin not allowed' }, 403);
    }
    const requestedMethod = request.headers.get('access-control-request-method');
    if (requestedMethod && !['GET', 'POST', 'PATCH', 'PUT'].includes(requestedMethod.toUpperCase())) {
      return withCors(json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST, PATCH, PUT' }), origin, allowedOrigin);
    }
    return withCors(new Response(null, {
      status: 204,
      headers: { 'cache-control': 'no-store' }
    }), origin, allowedOrigin);
  }

  let response;
  if (url.pathname === '/healthz') {
    response = request.method === 'GET'
      ? json({ ok: true })
      : json({ error: 'Method not allowed' }, 405, { allow: 'GET' });
    return withCors(response, origin, allowedOrigin);
  }

  if (!url.pathname.startsWith('/api/')) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const isPaymentRoute = PAYMENT_ROUTES.has(url.pathname);
  const portalMethods = resolvePortalMethods(url.pathname);
  if (!isPaymentRoute && !portalMethods) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const allowedMethods = isPaymentRoute ? new Set(['POST']) : portalMethods;
  if (!allowedMethods.has(request.method)) {
    response = json({ error: 'Method not allowed' }, 405, { allow: [...allowedMethods].join(', ') });
    return withCors(response, origin, allowedOrigin);
  }

  let parsed = { value: null, bytes: new Uint8Array() };
  if (request.method !== 'GET') {
    parsed = await readJsonBody(request);
    if (parsed.response) return withCors(parsed.response, origin, allowedOrigin);
  }

  try {
    if (!env.DB) throw Object.assign(new Error('Portal database is not configured.'), { status: 503 });
    if (portalMethods) {
      const claims = await authenticateFirebaseRequest(request, env);
      const result = await handlePortalRequest({ request, url, env, claims, db: env.DB, body: parsed.value });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }
    if (url.pathname === '/api/webhooks/razorpay') {
      const result = await processRazorpayWebhook({
        rawBody: parsed.bytes,
        signature: request.headers.get('x-razorpay-signature'),
        eventId: request.headers.get('x-razorpay-event-id'),
        env,
        db: env.DB
      });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }

    const claims = await authenticateFirebaseRequest(request, env);
    if (url.pathname === '/api/payments/create-order') {
      const bookingId = typeof parsed.value?.bookingId === 'string' ? parsed.value.bookingId.trim() : '';
      if (!bookingId || bookingId.length > 128) {
        response = json({ error: 'Valid bookingId is required.' }, 400);
      } else {
        const result = await createRazorpayOrder({ bookingId, customerUid: claims.sub, env, db: env.DB });
        response = json(result, 200);
      }
    } else {
      const { bookingId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.value || {};
      if (![bookingId, orderId, paymentId, signature].every(value => typeof value === 'string' && value.length)) {
        response = json({ error: 'Payment verification fields are required.' }, 400);
      } else if (bookingId.length > 128 || orderId.length > 128 || paymentId.length > 128 || signature.length > 256) {
        response = json({ error: 'Payment verification fields are invalid.' }, 400);
      } else {
        const result = await verifyRazorpayCheckout({
          bookingId, customerUid: claims.sub, orderId, paymentId, signature, env, db: env.DB
        });
        response = json(result, 200);
      }
    }
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    response = json({ error: status === 500 ? 'API request could not be completed.' : error.message }, status);
  }
  return withCors(response, origin, allowedOrigin);
}

export { MAX_BODY_BYTES };
).test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/accept$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-request$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start-decision$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/start$').test(pathname)) return new Set(['POST']);
  if (new RegExp('^/api/bookings/[A-Za-z0-9_-]{1,128}/status$').test(pathname)) return new Set(['PATCH']);
  return null;
}
const PAYMENT_ROUTES = new Set([
  '/api/payments/create-order',
  '/api/payments/verify-payment',
  '/api/webhooks/razorpay'
]);
import { authenticateFirebaseRequest } from './auth/firebase-token.mjs';
import { createRazorpayOrder, verifyRazorpayCheckout, processRazorpayWebhook } from './payments/razorpay.mjs';
import { handlePortalRequest } from './portal.mjs';

const DEFAULT_ALLOWED_ORIGIN = 'https://nitanramteke1991-a11y.github.io';

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers
    }
  });
}

function withCors(response, origin, allowedOrigin) {
  const headers = new Headers(response.headers);
  headers.set('vary', 'Origin');
  if (origin && origin === allowedOrigin) {
    headers.set('access-control-allow-origin', allowedOrigin);
    headers.set('access-control-allow-headers', 'Authorization, Content-Type, X-Razorpay-Signature, X-Razorpay-Event-Id');
    headers.set('access-control-allow-methods', 'GET, POST, PATCH, PUT, OPTIONS');
    headers.set('access-control-max-age', '600');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function readJsonBody(request) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) return { response: json({ error: 'Request body too large' }, 413) };
  const contentType = request.headers.get('content-type') || '';
  if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    return { response: json({ error: 'Content-Type must be application/json' }, 415) };
  }
  const rawBody = new TextDecoder().decode(bytes);
  try {
    return { value: JSON.parse(rawBody), rawBody, bytes: new Uint8Array(bytes) };
  } catch {
    return { response: json({ error: 'Malformed JSON body' }, 400) };
  }
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const allowedOrigin = env.CORS_ORIGIN || DEFAULT_ALLOWED_ORIGIN;

  if (request.method === 'OPTIONS') {
    if (!origin || origin !== allowedOrigin) {
      return json({ error: 'Origin not allowed' }, 403);
    }
    const requestedMethod = request.headers.get('access-control-request-method');
    if (requestedMethod && !['GET', 'POST', 'PATCH', 'PUT'].includes(requestedMethod.toUpperCase())) {
      return withCors(json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST, PATCH, PUT' }), origin, allowedOrigin);
    }
    return withCors(new Response(null, {
      status: 204,
      headers: { 'cache-control': 'no-store' }
    }), origin, allowedOrigin);
  }

  let response;
  if (url.pathname === '/healthz') {
    response = request.method === 'GET'
      ? json({ ok: true })
      : json({ error: 'Method not allowed' }, 405, { allow: 'GET' });
    return withCors(response, origin, allowedOrigin);
  }

  if (!url.pathname.startsWith('/api/')) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const isPaymentRoute = PAYMENT_ROUTES.has(url.pathname);
  const portalMethods = resolvePortalMethods(url.pathname);
  if (!isPaymentRoute && !portalMethods) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  const allowedMethods = isPaymentRoute ? new Set(['POST']) : portalMethods;
  if (!allowedMethods.has(request.method)) {
    response = json({ error: 'Method not allowed' }, 405, { allow: [...allowedMethods].join(', ') });
    return withCors(response, origin, allowedOrigin);
  }

  let parsed = { value: null, bytes: new Uint8Array() };
  if (request.method !== 'GET') {
    parsed = await readJsonBody(request);
    if (parsed.response) return withCors(parsed.response, origin, allowedOrigin);
  }

  try {
    if (!env.DB) throw Object.assign(new Error('Portal database is not configured.'), { status: 503 });
    if (portalMethods) {
      const claims = await authenticateFirebaseRequest(request, env);
      const result = await handlePortalRequest({ request, url, env, claims, db: env.DB, body: parsed.value });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }
    if (url.pathname === '/api/webhooks/razorpay') {
      const result = await processRazorpayWebhook({
        rawBody: parsed.bytes,
        signature: request.headers.get('x-razorpay-signature'),
        eventId: request.headers.get('x-razorpay-event-id'),
        env,
        db: env.DB
      });
      response = json(result, 200);
      return withCors(response, origin, allowedOrigin);
    }

    const claims = await authenticateFirebaseRequest(request, env);
    if (url.pathname === '/api/payments/create-order') {
      const bookingId = typeof parsed.value?.bookingId === 'string' ? parsed.value.bookingId.trim() : '';
      if (!bookingId || bookingId.length > 128) {
        response = json({ error: 'Valid bookingId is required.' }, 400);
      } else {
        const result = await createRazorpayOrder({ bookingId, customerUid: claims.sub, env, db: env.DB });
        response = json(result, 200);
      }
    } else {
      const { bookingId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.value || {};
      if (![bookingId, orderId, paymentId, signature].every(value => typeof value === 'string' && value.length)) {
        response = json({ error: 'Payment verification fields are required.' }, 400);
      } else if (bookingId.length > 128 || orderId.length > 128 || paymentId.length > 128 || signature.length > 256) {
        response = json({ error: 'Payment verification fields are invalid.' }, 400);
      } else {
        const result = await verifyRazorpayCheckout({
          bookingId, customerUid: claims.sub, orderId, paymentId, signature, env, db: env.DB
        });
        response = json(result, 200);
      }
    }
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    response = json({ error: status === 500 ? 'API request could not be completed.' : error.message }, status);
  }
  return withCors(response, origin, allowedOrigin);
}

export { MAX_BODY_BYTES };

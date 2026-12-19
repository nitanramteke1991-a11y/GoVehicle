const MAX_BODY_BYTES = 1024 * 1024;
const PAYMENT_ROUTES = new Set([
  '/api/payments/create-order',
  '/api/payments/verify-payment',
  '/api/webhooks/razorpay'
]);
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
    headers.set('access-control-allow-methods', 'GET, POST, OPTIONS');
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
    if (requestedMethod && !['GET', 'POST'].includes(requestedMethod.toUpperCase())) {
      return withCors(json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST' }), origin, allowedOrigin);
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

  if (!PAYMENT_ROUTES.has(url.pathname)) {
    response = json({ error: 'Not found' }, 404);
    return withCors(response, origin, allowedOrigin);
  }

  if (request.method !== 'POST') {
    response = json({ error: 'Method not allowed' }, 405, { allow: 'POST' });
    return withCors(response, origin, allowedOrigin);
  }

  const parsed = await readJsonBody(request);
  if (parsed.response) return withCors(parsed.response, origin, allowedOrigin);

  // Payment handlers are added in the next migration slice. Never pretend to
  // accept a payment until authentication, fare calculation and verification
  // are implemented.
  response = json({ error: 'Payment API is not enabled yet' }, 501);
  return withCors(response, origin, allowedOrigin);
}

export { MAX_BODY_BYTES };

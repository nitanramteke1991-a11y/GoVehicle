const CERT_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const CLOCK_SKEW_SECONDS = 60;
let certificateCache = null;

function unauthorized(message = 'Authentication required.') {
  const error = new Error(message);
  error.status = 401;
  return error;
}

function decodeBase64Url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw unauthorized('Invalid identity token.');
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  try {
    const binary = atob(padded);
    return Uint8Array.from(binary, character => character.charCodeAt(0));
  } catch {
    throw unauthorized('Invalid identity token.');
  }
}

function decodeJsonPart(value) {
  try {
    return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
  } catch {
    throw unauthorized('Invalid identity token.');
  }
}

function readDerNode(bytes, offset) {
  if (offset >= bytes.length) throw unauthorized('Invalid signing certificate.');
  const tag = bytes[offset++];
  if (offset >= bytes.length) throw unauthorized('Invalid signing certificate.');
  let length = bytes[offset++];
  if (length & 0x80) {
    const count = length & 0x7f;
    if (!count || count > 4 || offset + count > bytes.length) throw unauthorized('Invalid signing certificate.');
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + bytes[offset++];
  }
  const start = offset;
  const end = start + length;
  if (end > bytes.length) throw unauthorized('Invalid signing certificate.');
  return { tag, start, end, next: end };
}

function extractSubjectPublicKeyInfo(certificatePem) {
  const base64 = String(certificatePem).replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s/g, '');
  let binary;
  try { binary = Uint8Array.from(atob(base64), character => character.charCodeAt(0)); }
  catch { throw unauthorized('Invalid signing certificate.'); }
  const certificate = readDerNode(binary, 0);
  if (certificate.tag !== 0x30) throw unauthorized('Invalid signing certificate.');
  const tbs = readDerNode(binary, certificate.start);
  if (tbs.tag !== 0x30) throw unauthorized('Invalid signing certificate.');
  let cursor = tbs.start;
  let field = readDerNode(binary, cursor);
  if (field.tag === 0xa0) { cursor = field.next; field = readDerNode(binary, cursor); }
  // TBSCertificate: serial, signature, issuer, validity, subject, SPKI.
  for (let i = 0; i < 5; i++) {
    cursor = field.next;
    field = readDerNode(binary, cursor);
  }
  if (field.tag !== 0x30) throw unauthorized('Invalid signing certificate.');
  return binary.slice(cursor, field.next);
}

async function loadCertificates(fetcher, nowMs) {
  if (certificateCache && certificateCache.expiresAt > nowMs) return certificateCache.certificates;
  const response = await fetcher(CERT_URL);
  if (!response.ok) throw unauthorized('Identity verification is temporarily unavailable.');
  const certificates = await response.json();
  if (!certificates || typeof certificates !== 'object' || Array.isArray(certificates)) {
    throw unauthorized('Identity verification is temporarily unavailable.');
  }
  const cacheControl = response.headers?.get?.('cache-control') || '';
  const maxAge = Number(cacheControl.match(/max-age=(\d+)/i)?.[1] || 300);
  certificateCache = {
    certificates,
    expiresAt: nowMs + Math.max(0, Math.min(maxAge, 3600)) * 1000
  };
  return certificates;
}

export function clearFirebaseCertificateCache() {
  certificateCache = null;
}

export async function verifyFirebaseIdToken(token, projectId, fetcher = fetch, nowMs = Date.now(), cryptoApi = crypto) {
  if (typeof token !== 'string' || token.length > 12000) throw unauthorized();
  const parts = token.split('.');
  if (parts.length !== 3 || !projectId) throw unauthorized('Invalid identity token.');
  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) throw unauthorized('Unsupported identity token.');
  const now = Math.floor(nowMs / 1000);
  if (claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}`) throw unauthorized('Identity token is for another project.');
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) throw unauthorized('Identity token has no valid user.');
  if (!Number.isFinite(claims.iat) || !Number.isFinite(claims.exp) || !Number.isFinite(claims.auth_time) ||
      claims.iat > now + CLOCK_SKEW_SECONDS || claims.auth_time > now + CLOCK_SKEW_SECONDS ||
      claims.exp <= now || claims.exp <= claims.iat || claims.auth_time > claims.iat) {
    throw unauthorized('Identity token is expired or has invalid timestamps.');
  }
  const certificates = await loadCertificates(fetcher, nowMs);
  const certificate = certificates[header.kid];
  if (typeof certificate !== 'string') throw unauthorized('Unknown identity signing key.');
  const spki = extractSubjectPublicKeyInfo(certificate);
  let publicKey;
  try {
    publicKey = await cryptoApi.subtle.importKey(
      'spki', spki,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false, ['verify']
    );
  } catch {
    throw unauthorized('Invalid identity signing key.');
  }
  const signature = decodeBase64Url(parts[2]);
  const data = new TextEncoder().encode(parts[0] + '.' + parts[1]);
  const valid = await cryptoApi.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, signature, data);
  if (!valid) throw unauthorized('Identity token signature is invalid.');
  return claims;
}

export function bearerTokenFromRequest(request) {
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (!match) throw unauthorized();
  return match[1];
}

export async function authenticateFirebaseRequest(request, env, fetcher = fetch, nowMs = Date.now()) {
  const projectId = env?.FIREBASE_PROJECT_ID;
  if (typeof projectId !== 'string' || !projectId) {
    throw Object.assign(new Error('Firebase authentication is not configured.'), { status: 503 });
  }
  const token = bearerTokenFromRequest(request);
  return verifyFirebaseIdToken(token, projectId, fetcher, nowMs);
}

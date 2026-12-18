import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign as signJwt } from 'node:crypto';
import { bearerTokenFromRequest, clearFirebaseCertificateCache, verifyFirebaseIdToken } from '../worker/auth/firebase-token.mjs';

const projectId = 'govehicle-911c0';
const nowMs = 1_800_000_000_000;
const now = Math.floor(nowMs / 1000);
const b64url = value => Buffer.from(value).toString('base64url');

function der(tag, value) {
  const bytes = Buffer.from(value);
  const length = bytes.length < 128 ? Buffer.from([bytes.length]) : Buffer.from([0x82, bytes.length >> 8, bytes.length & 255]);
  return Buffer.concat([Buffer.from([tag]), length, bytes]);
}
function fakeCertificate(spki) {
  const emptySequence = der(0x30, Buffer.alloc(0));
  const serial = der(0x02, Buffer.from([1]));
  const tbs = der(0x30, Buffer.concat([
    der(0xa0, der(0x02, Buffer.from([2]))), serial,
    emptySequence, emptySequence, emptySequence, emptySequence, spki
  ]));
  return '-----BEGIN CERTIFICATE-----\n' + der(0x30, Buffer.concat([tbs, emptySequence, der(0x03, Buffer.from([0, 1]))])).toString('base64') + '\n-----END CERTIFICATE-----';
}
function makeToken(privateKey, claims, kid = 'test-key') {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const payload = b64url(JSON.stringify(claims));
  const signingInput = header + '.' + payload;
  return signingInput + '.' + signJwt('RSA-SHA256', Buffer.from(signingInput), privateKey).toString('base64url');
}

test('extracts a bearer token and rejects absent or malformed authorization', () => {
  assert.equal(bearerTokenFromRequest(new Request('https://example.test', { headers: { authorization: 'Bearer abc.def.ghi' } })), 'abc.def.ghi');
  assert.throws(() => bearerTokenFromRequest(new Request('https://example.test')), { status: 401 });
  assert.throws(() => bearerTokenFromRequest(new Request('https://example.test', { headers: { authorization: 'Basic abc' } })), { status: 401 });
});

test('verifies a valid Firebase RS256 token and returns verified claims', async () => {
  clearFirebaseCertificateCache();
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const cert = fakeCertificate(publicKey.export({ type: 'spki', format: 'der' }));
  const fetcher = async () => new Response(JSON.stringify({ 'test-key': cert }), { headers: { 'cache-control': 'public, max-age=300' } });
  const token = makeToken(privateKey, {
    aud: projectId, iss: 'https://securetoken.google.com/' + projectId,
    sub: 'firebase-user-123', iat: now - 10, exp: now + 3600, auth_time: now - 20,
    email: 'driver@example.test'
  });
  const claims = await verifyFirebaseIdToken(token, projectId, fetcher, nowMs);
  assert.equal(claims.sub, 'firebase-user-123');
  assert.equal(claims.email, 'driver@example.test');
});

test('rejects invalid signature and wrong project, issuer, expiry, future issue time and unknown kid', async () => {
  clearFirebaseCertificateCache();
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const cert = fakeCertificate(publicKey.export({ type: 'spki', format: 'der' }));
  const fetcher = async () => new Response(JSON.stringify({ 'test-key': cert }));
  const base = { aud: projectId, iss: 'https://securetoken.google.com/' + projectId, sub: 'uid-1', iat: now - 1, exp: now + 300, auth_time: now - 2 };
  const token = makeToken(privateKey, base);
  const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  await assert.rejects(verifyFirebaseIdToken(makeToken(otherKey, base), projectId, fetcher, nowMs), { status: 401 });
  await assert.rejects(verifyFirebaseIdToken(token, 'other-project', fetcher, nowMs), { status: 401 });
  await assert.rejects(verifyFirebaseIdToken(makeToken(privateKey, { ...base, iss: 'https://wrong.test' }), projectId, fetcher, nowMs), { status: 401 });
  await assert.rejects(verifyFirebaseIdToken(makeToken(privateKey, { ...base, exp: now - 1 }), projectId, fetcher, nowMs), { status: 401 });
  await assert.rejects(verifyFirebaseIdToken(makeToken(privateKey, { ...base, iat: now + 100 }), projectId, fetcher, nowMs), { status: 401 });
  await assert.rejects(verifyFirebaseIdToken(makeToken(privateKey, base, 'missing-key'), projectId, fetcher, nowMs), { status: 401 });
});

test('rejects malformed tokens and missing subject', async () => {
  await assert.rejects(verifyFirebaseIdToken('not-a-jwt', projectId, fetch, nowMs), { status: 401 });
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const claims = { aud: projectId, iss: 'https://securetoken.google.com/' + projectId, iat: now - 1, exp: now + 300, auth_time: now - 2 };
  await assert.rejects(verifyFirebaseIdToken(makeToken(privateKey, claims), projectId, async () => new Response('{}'), nowMs), { status: 401 });
});

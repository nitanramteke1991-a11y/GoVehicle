'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildQueries, geocodePlace } = require('../place-geocoding');

test('Bhangaram Talodhi expands to alternate spellings with Gondpipri and Chandrapur', () => {
  const queries = buildQueries('भंगाराम तळोधी');
  assert.ok(queries.some(q => q.includes('Bhangaram Talodhi') && q.includes('Gondpipri') && q.includes('Chandrapur')));
  assert.ok(queries.some(q => q.includes('Bhangram Talodhi')));
});

test('known village resolves to a village-centre fallback when geocoder has no result', async () => {
  const result = await geocodePlace('भंगाराम तळोधी', async () => ({ ok: true, json: async () => [] }));
  assert.equal(result.source, 'village-center-fallback');
  assert.equal(result.lat, 19.66226);
  assert.equal(result.lon, 79.73087);
});

test('unknown place returns a useful error after trying expanded queries', async () => {
  let calls = 0;
  await assert.rejects(
    geocodePlace('Unknown hamlet', async () => { calls++; return { ok: true, json: async () => [] }; }),
    /ठिकाण नकाशावर सापडले नाही/
  );
  assert.ok(calls >= 2);
});

test('coordinates are accepted without a network lookup', async () => {
  const result = await geocodePlace('19.66,79.73', async () => { throw new Error('should not fetch'); });
  assert.deepEqual(result, { lat: 19.66, lon: 79.73 });
});

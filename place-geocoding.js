'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GoVehiclePlaceGeocoding = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const VILLAGE_ALIASES = new Set([
    'bhangaram talodhi', 'bhangram talodhi', 'talodhi bhangaram',
    'भंगाराम तळोधी', 'भंगाराम तलोधी', 'भंग्राम तळोधी'
  ]);
  const VILLAGE_CENTER = { lat: 19.66226, lon: 79.73087, source: 'village-center-fallback' };

  function buildQueries(value) {
    const original = String(value || '').trim();
    if (!original) return [];
    const normalized = original.toLocaleLowerCase('en-IN').replace(/[,.]/g, ' ').replace(/\\s+/g, ' ').trim();
    const isVillage = VILLAGE_ALIASES.has(normalized);
    const queries = [original];
    if (isVillage) {
      queries.push(
        'Bhangaram Talodhi, Gondpipri, Chandrapur, Maharashtra, India',
        'Bhangram Talodhi, Gondpipri, Chandrapur, Maharashtra, India',
        'Talodhi Bhangaram, Gondpipri, Chandrapur, Maharashtra, India'
      );
    } else if (!/maharashtra|india/i.test(original)) {
      queries.push(original + ', Chandrapur, Maharashtra, India');
      queries.push(original + ', Maharashtra, India');
    }
    return [...new Set(queries)];
  }

  async function geocodePlace(value, fetchImpl) {
    const raw = String(value || '').trim();
    const parts = raw.split(',').map(Number);
    if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) &&
        Math.abs(parts[0]) <= 90 && Math.abs(parts[1]) <= 180) {
      return { lat: parts[0], lon: parts[1] };
    }
    const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!doFetch) throw new Error('नकाशा सेवा उपलब्ध नाही.');
    for (const query of buildQueries(raw)) {
      const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=' + encodeURIComponent(query);
      try {
        const response = await doFetch(url);
        if (!response.ok) continue;
        const results = await response.json();
        if (results && results.length) {
          const lat = Number(results[0].lat), lon = Number(results[0].lon);
          if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
        }
      } catch (_) {
        // Continue with the next spelling / administrative-area query.
      }
    }
    const key = raw.toLocaleLowerCase('en-IN').replace(/[,.]/g, ' ').replace(/\\s+/g, ' ').trim();
    if (VILLAGE_ALIASES.has(key)) return { ...VILLAGE_CENTER };
    throw new Error('ठिकाण नकाशावर सापडले नाही: ' + raw + '. गावाचे नाव + तालुका + जिल्हा वापरून पुन्हा प्रयत्न करा.');
  }

  return { buildQueries, geocodePlace };
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyOsrmRoute } from '../worker/routing/osrm.mjs';

const coords = {
  pickupCoords: { lat: 19.7, lon: 79.7 },
  dropCoords: { lat: 19.95, lon: 79.3 }
};

test('OSRM verification uses server-supplied coordinates and returns road distance', async () => {
  let requested;
  const result = await verifyOsrmRoute({
    ...coords,
    baseUrl: 'https://router.example.test',
    fetcher: async (url, init) => {
      requested = { url: String(url), init };
      return Response.json({
        code: 'Ok',
        routes: [{ distance: 38250, duration: 4200 }],
        waypoints: [
          { location: [79.7001, 19.7001] },
          { location: [79.3001, 19.9501] }
        ]
      });
    }
  });
  assert.equal(result.distanceKm, 38.25);
  assert.equal(result.durationSeconds, 4200);
  assert.equal(result.provider, 'OSRM');
  assert.match(requested.url, /route\/v1\/driving\/79\.7,19\.7;79\.3,19\.95/);
  assert.match(requested.url, /overview=false/);
  assert.equal(requested.init.method, 'GET');
});

test('OSRM verification rejects missing configuration and unsafe base URLs', async () => {
  await assert.rejects(verifyOsrmRoute({ ...coords }), { status: 503 });
  await assert.rejects(verifyOsrmRoute({ ...coords, baseUrl: 'http://router.example.test' }), { status: 503 });
  await assert.rejects(verifyOsrmRoute({ ...coords, baseUrl: 'https://user:pass@router.example.test' }), { status: 503 });
});

test('OSRM verification rejects invalid coordinates and unreachable routes', async () => {
  await assert.rejects(verifyOsrmRoute({
    pickupCoords: { lat: 91, lon: 79 }, dropCoords: coords.dropCoords,
    baseUrl: 'https://router.example.test'
  }), { status: 400 });
  await assert.rejects(verifyOsrmRoute({
    ...coords, baseUrl: 'https://router.example.test',
    fetcher: async () => Response.json({ code: 'NoRoute', routes: [], waypoints: [] })
  }), { status: 422 });
});

test('OSRM verification rejects coordinates snapped too far from either requested point', async () => {
  await assert.rejects(verifyOsrmRoute({
    ...coords, baseUrl: 'https://router.example.test',
    fetcher: async () => Response.json({
      code: 'Ok',
      routes: [{ distance: 38250, duration: 4200 }],
      waypoints: [
        { location: [80.2, 20.2] },
        { location: [79.3001, 19.9501] }
      ]
    })
  }), { status: 422 });
});

test('OSRM verification rejects malformed or implausible provider responses', async () => {
  await assert.rejects(verifyOsrmRoute({
    ...coords, baseUrl: 'https://router.example.test',
    fetcher: async () => Response.json({ code: 'Ok', routes: [{ distance: 0, duration: 0 }], waypoints: [] })
  }), { status: 502 });
  await assert.rejects(verifyOsrmRoute({
    ...coords, baseUrl: 'https://router.example.test',
    fetcher: async () => new Response('unavailable', { status: 503 })
  }), { status: 503 });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePortalRequest } from '../worker/portal.mjs';

const claims = { sub: 'customer-1', email: 'customer@example.test' };
const now = new Date('2026-12-18T10:00:00.000Z');

function routeDb(ownerUid = claims.sub) {
  const booking = {
    id: 'booking-1', customer_uid: ownerUid, status: 'pending',
    payment_status: 'unpaid', route_distance_verified: 0,
    booking_json: JSON.stringify({
      pickupCoords: { lat: 19.7, lon: 79.7 },
      dropCoords: { lat: 19.95, lon: 79.3 },
      distanceKm: 2,
      routeDistanceVerified: false
    })
  };
  return {
    booking,
    prepare(sql) {
      const statement = { values: [], bind(...values) { this.values = values; return this; } };
      statement.first = async () => {
        if (sql.includes('FROM users')) return { profile_json: JSON.stringify({ uid: claims.sub, role: 'customer' }) };
        if (sql.includes('FROM bookings') && sql.includes('customer_uid')) {
          return booking.id === statement.values[0] && booking.customer_uid === statement.values[1] ? { ...booking } : null;
        }
        if (sql.includes('FROM bookings')) return booking.id === statement.values[0] ? { ...booking } : null;
        return null;
      };
      statement.run = async () => {
        if (sql.includes('route_distance_verified = 1')) {
          const [distanceKm, verifiedAt, provider, durationMin, bookingId, customerUid] = statement.values;
          if (booking.id !== bookingId || booking.customer_uid !== customerUid ||
              booking.status !== 'pending' || !['unpaid', 'failed'].includes(booking.payment_status)) {
            return { meta: { changes: 0 } };
          }
          const saved = JSON.parse(booking.booking_json);
          Object.assign(saved, { distanceKm, routeDistanceVerified: true, routeVerifiedAt: verifiedAt,
            routeProvider: provider, estimatedDurationMin: durationMin });
          booking.booking_json = JSON.stringify(saved);
          booking.route_distance_verified = 1;
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      };
      return statement;
    }
  };
}

function call(db, path, fetcher, userClaims = claims, env = { ROUTING_BASE_URL: 'https://router.example.test' }) {
  return handlePortalRequest({
    request: new Request('https://worker.example' + path, { method: 'POST' }),
    url: new URL('https://worker.example' + path),
    env, claims: userClaims, db, body: {}, now,
    routeFetcher: fetcher
  });
}

test('customer route verification replaces the client estimate with OSRM distance in D1', async () => {
  const db = routeDb();
  let requestedUrl;
  const result = await call(db, '/api/bookings/booking-1/verify-route', async url => {
    requestedUrl = String(url);
    return Response.json({
      code: 'Ok',
      routes: [{ distance: 38250, duration: 4200 }],
      waypoints: [{ location: [79.7001, 19.7001] }, { location: [79.3001, 19.9501] }]
    });
  });
  assert.match(requestedUrl, /79\.7,19\.7;79\.3,19\.95/);
  assert.equal(result.route.distanceKm, 38.25);
  assert.equal(result.booking.route_distance_verified, 1);
  assert.equal(result.booking.booking.distanceKm, 38.25);
  assert.equal(result.booking.booking.routeDistanceVerified, true);
});

test('route verification cannot read or update another customer booking', async () => {
  const db = routeDb('customer-2');
  let called = false;
  await assert.rejects(call(db, '/api/bookings/booking-1/verify-route', async () => {
    called = true;
    return Response.json({});
  }), { status: 404 });
  assert.equal(called, false);
  assert.equal(db.booking.route_distance_verified, 0);
});

test('route verification fails closed when routing service is not configured', async () => {
  const db = routeDb();
  await assert.rejects(call(db, '/api/bookings/booking-1/verify-route', async () => {
    throw new Error('must not call');
  }, claims, {}), { status: 503 });
  assert.equal(db.booking.route_distance_verified, 0);
});

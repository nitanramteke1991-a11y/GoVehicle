import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePortalRequest } from '../worker/portal.mjs';
import farePricing from '../fare-pricing.js';
const { createDefaultFareSettings } = farePricing;

function memoryD1() {
  const users = new Map(), bookings = new Map(), fares = new Map(), calls = [];
  const adminReport = { totalBookings: 12, pendingBookings: 2, acceptedBookings: 1, startedBookings: 1, completedBookings: 6, cancelledBookings: 2, paidAmountPaise: 125000, commissionPaise: 12500, ownerPayablePaise: 112500, goodsBookings: 3, goodsCompleted: 2, goodsWeightKg: 750, approvedDrivers: 4, onlineDrivers: 2 };
  return {
    users, bookings, fares, calls,
    prepare(sql) {
      const statement = { sql, values: [], bind(...values) { this.values = values; return this; } };
      statement.first = async () => {
        calls.push({ kind: 'first', sql, values: statement.values });
        if (sql.includes('AS totalBookings')) return { ...adminReport };
        if (sql.includes('FROM users')) {
          const row = users.get(statement.values[0]);
          return row ? { profile_json: JSON.stringify(row) } : null;
        }
        if (sql.includes('FROM fare_settings')) {
          const row = fares.get(statement.values[0]);
          return row ? { settings_json: JSON.stringify(row), version: String(row.version), updated_at: row.updatedAt } : null;
        }
        if (sql.includes('FROM bookings')) return bookings.get(statement.values[0]) || null;
        return null;
      };
      statement.run = async () => {
        calls.push({ kind: 'run', sql, values: statement.values });
        const v = statement.values;
        if (sql.includes('INSERT OR IGNORE INTO users')) {
          if (!users.has(v[0])) users.set(v[0], JSON.parse(v[2]));
          return { meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE users SET profile_json')) {
          if (!users.has(v[2])) return { meta: { changes: 0 } };
          users.set(v[2], JSON.parse(v[0]));
          return { meta: { changes: 1 } };
        }
        if (sql.includes('INSERT INTO fare_settings')) {
          fares.set('default', JSON.parse(v[0]));
          return { meta: { changes: 1 } };
        }
        if (sql.includes('INSERT INTO bookings')) {
          bookings.set(v[0], {
            id: v[0], customer_uid: v[1], status: 'pending', payment_status: 'unpaid',
            route_distance_verified: 0, booking_json: v[2], created_at: v[3], updated_at: v[3]
          });
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 1 } };
      };
      statement.all = async () => {
        calls.push({ kind: 'all', sql, values: statement.values });
        const [uid, limit] = statement.values;
        return { results: [...bookings.values()].filter(row => sql.includes('WHERE customer_uid') ? row.customer_uid === uid : true)
          .slice(0, limit).map(row => ({ ...row })) };
      };
      return statement;
    }
  };
}

const now = new Date('2026-12-18T03:00:00.000Z');
const claims = { sub: 'customer-1', email: 'customer@example.test', name: 'Customer' };
const call = (db, path, method = 'GET', body = null, tokenClaims = claims) =>
  handlePortalRequest({ request: new Request('https://worker.example' + path, { method }), url: new URL('https://worker.example' + path), env: {}, claims: tokenClaims, db, body, now });

test('creates a default customer profile and never derives admin role from email', async () => {
  const db = memoryD1();
  const result = await call(db, '/api/profile', 'GET', null, { ...claims, admin: true });
  assert.equal(result.profile.uid, claims.sub);
  assert.equal(result.profile.role, 'customer');
  assert.equal(result.profile.driverApproved, false);
  assert.equal(result.profile.isOnline, false);
});

test('profile patch permits safe own fields but rejects identity and role changes', async () => {
  const db = memoryD1();
  await call(db, '/api/profile');
  const updated = await call(db, '/api/profile', 'PATCH', { name: 'New Name', phone: '9876543210' });
  assert.equal(updated.profile.name, 'New Name');
  assert.equal(updated.profile.phone, '9876543210');
  await assert.rejects(call(db, '/api/profile', 'PATCH', { role: 'admin' }), { status: 400 });
  await assert.rejects(call(db, '/api/profile', 'PATCH', { email: 'attacker@example.test' }), { status: 400 });
  await assert.rejects(call(db, '/api/profile', 'PATCH', { phone: '123' }), { status: 400 });
  await assert.rejects(call(db, '/api/profile', 'PATCH', { emergencyContactName: 'Family', emergencyContactPhone: '123' }), { status: 400 });
  const contact = await call(db, '/api/profile', 'PATCH', { emergencyContactName: 'Family', emergencyContactPhone: '9876543210' });
  assert.equal(contact.profile.emergencyContactPhone, '9876543210');
});

test('fare settings are readable to signed-in callers but writable only by admin claim', async () => {
  const db = memoryD1();
  const settings = createDefaultFareSettings();
  await assert.rejects(call(db, '/api/admin/fare-settings', 'PUT', settings), { status: 403 });
  const saved = await call(db, '/api/admin/fare-settings', 'PUT', settings, { ...claims, admin: true });
  assert.equal(saved.settings.version, 1);
  assert.equal(saved.settings.updatedBy, claims.sub);
  const read = await call(db, '/api/fare-settings');
  assert.equal(read.settings.rates.ride.Sedan.perKm, 16);
  await assert.rejects(call(db, '/api/admin/fare-settings', 'PUT', { ...settings, rates: {} }, { ...claims, admin: true }), { status: 400 });
});

test('creates pending unpaid customer booking and does not trust client ownership or route verification', async () => {
  const db = memoryD1();
  await call(db, '/api/profile');
  const booking = {
    serviceType: 'ride', tripType: 'local', bookingMode: 'now', tripPlan: 'one_way',
    pickup: 'Gondpipari', drop: 'Chandrapur', vehicle: 'Sedan',
    date: '2026-12-18', time: '10:00', distanceKm: 35,
    pickupCoords: { lat: 19.7, lon: 79.7 }, dropCoords: { lat: 19.95, lon: 79.3 },
    estimatedFare: 999999, customerId: 'forged-uid', ownerUid: 'forged-owner',
    routeDistanceVerified: true
  };
  const created = await call(db, '/api/bookings', 'POST', booking);
  const row = db.bookings.get(created.bookingId);
  const stored = JSON.parse(row.booking_json);
  assert.equal(row.customer_uid, claims.sub);
  assert.equal(row.status, 'pending');
  assert.equal(row.payment_status, 'unpaid');
  assert.equal(row.route_distance_verified, 0);
  assert.equal(stored.customerId, claims.sub);
  assert.equal(stored.customerEmail, claims.email);
  assert.equal(stored.routeDistanceVerified, false);
  assert.equal(stored.ownerUid, undefined);
  assert.equal(stored.estimatedFare, 500000);
});

test('approved Driver retains Customer booking access; booking still requires map coordinates', async () => {
  const db = memoryD1();
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'driver', driverApproved: true, isOnline: true });
  const created = await call(db, '/api/bookings', 'POST', {
    serviceType: 'ride', tripType: 'local', bookingMode: 'now', tripPlan: 'one_way',
    pickup: 'A', drop: 'B', vehicle: 'Sedan', date: '2026-12-18', time: '10:00',
    distanceKm: 5, pickupCoords: { lat: 19, lon: 79 }, dropCoords: { lat: 20, lon: 80 }
  });
  assert.equal(db.bookings.get(created.bookingId).customer_uid, claims.sub);
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'customer' });
  await assert.rejects(call(db, '/api/bookings', 'POST', {
    serviceType: 'ride', pickup: 'A', drop: 'B', vehicle: 'Sedan',
    date: '2026-12-18', time: '10:00', distanceKm: 5
  }), { status: 400 });
});

test('customer booking history is queried using the verified UID', async () => {
  const db = memoryD1();
  await call(db, '/api/profile');
  await call(db, '/api/bookings', 'POST', {
    serviceType: 'ride', tripType: 'local', bookingMode: 'now', tripPlan: 'one_way',
    pickup: 'A', drop: 'B', vehicle: 'Sedan', date: '2026-12-18', time: '10:00',
    distanceKm: 5, pickupCoords: { lat: 19, lon: 79 }, dropCoords: { lat: 20, lon: 80 }
  });
  const history = await call(db, '/api/bookings/mine');
  assert.equal(history.bookings.length, 1);
  assert.match(db.calls.find(x => x.kind === 'all').sql, /WHERE customer_uid = \?1/);
  assert.equal(db.calls.find(x => x.kind === 'all').values[0], claims.sub);
});

test('does not accept goods bookings before D1 verifies the approved vehicle owner', async () => {
  const db = memoryD1();
  await call(db, '/api/profile');
  await assert.rejects(call(db, '/api/bookings', 'POST', {
    serviceType: 'goods', tripType: 'local', bookingMode: 'now', tripPlan: 'one_way',
    pickup: 'A', drop: 'B', vehicle: 'Pickup', date: '2026-12-18', time: '10:00',
    distanceKm: 5, pickupCoords: { lat: 19, lon: 79 }, dropCoords: { lat: 20, lon: 80 },
    goodsDetails: { category: ' सामान', weight: '100', loadingHelp: false, unloadingHelp: false },
    goodsVehicleId: 'client-picked-vehicle', goodsVehicleOwnerUid: 'forged-owner'
  }), { status: 409 });
});


test('admin booking detail returns booking and related profile summaries only to admin claims', async () => {
  const db = memoryD1();
  await call(db, '/api/profile');
  const created = await call(db, '/api/bookings', 'POST', {
    serviceType: 'ride', tripType: 'local', bookingMode: 'now', tripPlan: 'one_way',
    pickup: 'Gondpipari', drop: 'Chandrapur', vehicle: 'Sedan',
    date: '2026-12-18', time: '10:00', distanceKm: 35,
    pickupCoords: { lat: 19.7, lon: 79.7 }, dropCoords: { lat: 19.95, lon: 79.3 }
  });
  await assert.rejects(call(db, '/api/admin/bookings/' + created.bookingId), { status: 403 });
  const detail = await call(db, '/api/admin/bookings/' + created.bookingId, 'GET', null, { ...claims, admin: true });
  assert.equal(detail.booking.id, created.bookingId);
  assert.equal(detail.booking.customerUid, claims.sub);
  assert.equal(detail.customer.uid, claims.sub);
  assert.equal(detail.driver, null);
  assert.equal(detail.driverApplication, null);
});

test('admin booking detail returns 404 for an unknown booking', async () => {
  const db = memoryD1();
  await assert.rejects(call(db, '/api/admin/bookings/missing-booking', 'GET', null, { ...claims, admin: true }), { status: 404 });
});

test('Admin reports require the verified admin claim and return all-time booking/payment aggregates', async () => {
  const db = memoryD1();
  await assert.rejects(call(db, '/api/admin/reports'), { status: 403 });
  const result = await call(db, '/api/admin/reports', 'GET', null, { ...claims, admin: true });
  assert.equal(result.summary.totalBookings, 12);
  assert.equal(result.summary.completedBookings, 6);
  assert.equal(result.summary.paidAmountPaise, 125000);
  assert.equal(result.summary.commissionPaise, 12500);
  assert.equal(result.summary.ownerPayablePaise, 112500);
  assert.equal(result.summary.goodsWeightKg, 750);
  assert.equal(result.summary.onlineDrivers, 2);
});

test('Admin reports filter booking creation dates using inclusive IST calendar dates', async () => {
  const db = memoryD1();
  const result = await call(db, '/api/admin/reports?from=2026-12-01&to=2026-12-18', 'GET', null, { ...claims, admin: true });
  assert.equal(result.scope, 'date_range');
  assert.deepEqual(result.range, { from: '2026-12-01', to: '2026-12-18', timezone: 'Asia/Kolkata' });
  assert.equal(result.summary.totalBookings, 12);
  const query = db.calls.find(x => x.kind === 'first' && x.sql.includes('AS totalBookings'));
  assert.match(query.sql, /created_at >= \?1 AND created_at < \?2/);
  assert.deepEqual(query.values, ['2026-11-30T18:30:00.000Z', '2026-12-18T18:30:00.000Z']);
});

test('Admin reports reject invalid, reversed, or incomplete date ranges', async () => {
  const db = memoryD1();
  for (const path of [
    '/api/admin/reports?from=2026-02-30&to=2026-03-01',
    '/api/admin/reports?from=2026-12-19&to=2026-12-18',
    '/api/admin/reports?from=2026-12-01'
  ]) {
    await assert.rejects(call(db, path, 'GET', null, { ...claims, admin: true }), { status: 400 });
  }
});

test('goods vehicle availability is owner-scoped, approved-only, and validated', async () => {
  const db = memoryD1();
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'driver', driverApproved: true, isOnline: true });
  await assert.rejects(call(db, '/api/driver/goods-vehicles/vehicle-1/availability', 'PATCH', { availability: 'available' }), { status: 400 });
  await call(db, '/api/driver/goods-vehicles/vehicle-1/availability', 'PATCH', { availability: 'online' });
  const update = db.calls.find(entry => entry.kind === 'run' && entry.sql.includes('UPDATE goods_vehicles'));
  assert.ok(update, 'availability update must be persisted');
  assert.ok(update.sql.includes('owner_uid = ?4'));
  assert.match(update.sql, /status = 'approved'/);
  assert.deepEqual(update.values, ['online', claims.sub, 'vehicle-1', now.toISOString()]);
});

test('goods vehicle availability requires an approved online Driver profile', async () => {
  const db = memoryD1();
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'customer', driverApproved: false, isOnline: false });
  await assert.rejects(call(db, '/api/driver/goods-vehicles/vehicle-1/availability', 'PATCH', { availability: 'online' }), { status: 403 });
});

test('SOS creation uses the signed-in profile emergency contact and stores optional valid coordinates', async () => {
  const db = memoryD1();
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'customer', name: 'Customer', emergencyContactName: 'Family', emergencyContactPhone: '9876543210' });
  const result = await call(db, '/api/sos', 'POST', { location: { lat: 19.7, lng: 79.7, accuracyMeters: 25 } });
  assert.ok(result.alertId);
  const insert = db.calls.find(entry => entry.kind === 'run' && entry.sql.includes('INSERT INTO sos_alerts'));
  assert.ok(insert, 'SOS must be persisted in D1');
  assert.equal(insert.values[1], claims.sub);
  assert.equal(insert.values[5], 'Family');
  assert.equal(insert.values[6], '9876543210');
});

test('SOS creation rejects missing emergency contact and invalid coordinates', async () => {
  const db = memoryD1();
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'customer' });
  await assert.rejects(call(db, '/api/sos', 'POST', { location: null }), { status: 400 });
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'customer', emergencyContactName: 'Family', emergencyContactPhone: '9876543210' });
  await assert.rejects(call(db, '/api/sos', 'POST', { location: { lat: 999, lng: 79 } }), { status: 400 });
});

test('SOS alert queue and status changes are restricted to verified Admin claims', async () => {
  const db = memoryD1();
  await assert.rejects(call(db, '/api/admin/sos-alerts'), { status: 403 });
  await assert.rejects(call(db, '/api/admin/sos-alerts/sos-1/status', 'PATCH', { status: 'resolved' }), { status: 403 });
  const result = await call(db, '/api/admin/sos-alerts', 'GET', null, { ...claims, admin: true });
  assert.ok(Array.isArray(result.alerts));
  await call(db, '/api/admin/sos-alerts/sos-1/status', 'PATCH', { status: 'acknowledged' }, { ...claims, admin: true });
  const update = db.calls.find(entry => entry.kind === 'run' && entry.sql.includes('UPDATE sos_alerts'));
  assert.ok(update);
  assert.match(update.sql, /WHERE alert_id = \?3/);
});

test('Share Ride publishing requires an approved online Driver and validates seats and future departure', async () => {
  const db = memoryD1();
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'customer', driverApproved: false, isOnline: false });
  await assert.rejects(call(db, '/api/driver/ride-offers', 'POST', { origin: 'A', destination: 'B', totalSeats: 2, farePerSeat: 100, date: '2027-01-01', time: '10:00' }), { status: 403 });
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'driver', driverApproved: true, isOnline: false, name: 'Driver', registration: 'MH34AB1234', vehicleType: 'Sedan' });
  await assert.rejects(call(db, '/api/driver/ride-offers', 'POST', { origin: 'A', destination: 'B', totalSeats: 2, farePerSeat: 100, date: '2027-01-01', time: '10:00' }), { status: 403 });
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'driver', driverApproved: true, isOnline: true, name: 'Driver', registration: 'MH34AB1234', vehicleType: 'Sedan' });
  await assert.rejects(call(db, '/api/driver/ride-offers', 'POST', { origin: 'A', destination: 'B', totalSeats: 51, farePerSeat: 100, date: '2027-01-01', time: '10:00' }), { status: 400 });
});

test('Share Ride search is public to signed-in users but Admin collections require Admin claim', async () => {
  const db = memoryD1();
  const offers = await call(db, '/api/ride-offers?pickup=A&drop=B&seats=1');
  assert.ok(Array.isArray(offers.offers));
  await assert.rejects(call(db, '/api/admin/ride-share'), { status: 403 });
  const admin = await call(db, '/api/admin/ride-share', 'GET', null, { ...claims, admin: true });
  assert.ok(Array.isArray(admin.offers));
  assert.ok(Array.isArray(admin.bookings));
});

test('approved online Driver can publish a server-owned Share Ride offer', async () => {
  const db = memoryD1();
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'driver', driverApproved: true, isOnline: true, name: 'Driver', registration: 'MH34AB1234', vehicleType: 'Sedan' });
  const result = await call(db, '/api/driver/ride-offers', 'POST', { origin: 'Gondpipari', destination: 'Chandrapur', stops: ['Pombhurna'], totalSeats: 4, farePerSeat: 150, date: '2027-01-01', time: '10:00' });
  assert.equal(result.offer.driverId, claims.sub);
  assert.equal(result.offer.availableSeats, 4);
  assert.equal(result.offer.route.join('>'), 'Gondpipari>Pombhurna>Chandrapur');
  const insert = db.calls.find(entry => entry.kind === 'run' && entry.sql.includes('INSERT INTO ride_offers'));
  assert.ok(insert);
  assert.equal(insert.values[1], claims.sub);
});

test('seat booking driver acceptance is scoped to the assigned Driver UID', async () => {
  const db = memoryD1();
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'driver', driverApproved: true, isOnline: true });
  await call(db, '/api/driver/seat-bookings/seat-1/accept', 'POST', {});
  const update = db.calls.find(entry => entry.kind === 'run' && entry.sql.includes('UPDATE seat_bookings'));
  assert.ok(update);
  assert.match(update.sql, /driver_uid = \?3/);
  assert.deepEqual(update.values, [now.toISOString(), 'seat-1', claims.sub]);
});

test('seat booking endpoint rejects unknown offers and invalid seat counts', async () => {
  const db = memoryD1();
  db.users.set(claims.sub, { uid: claims.sub, email: claims.email, role: 'customer', name: 'Customer' });
  await assert.rejects(call(db, '/api/ride-offers/not-found/seat-bookings', 'POST', { pickup: 'A', drop: 'B', seatCount: 1 }), { status: 404 });
});

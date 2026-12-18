import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepository } from '../worker/db/repository.mjs';

function fakeD1(rows = {}) {
  const calls = [];
  return {
    calls,
    async batch(statements) {
      calls.push({ batch: statements.map(statement => ({ sql: statement.sql, values: statement.values })) });
      return [{ meta: { changes: rows.eventChanges ?? 1 } }, { meta: { changes: rows.bookingChanges ?? 1 } }];
    },
    prepare(sql) {
      return {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() { calls.push({ sql, values: this.values }); return rows.first || null; },
        async run() { calls.push({ sql, values: this.values }); return { meta: { changes: rows.changes ?? 1 } }; }
      };
    }
  };
}

test('looks up booking by ID and scopes customer lookup to authenticated UID', async () => {
  const db = fakeD1({ first: { id: 'b1', customer_uid: 'u1', booking_json: '{"from":"A","to":"B"}' } });
  const repo = createRepository(db);
  const booking = await repo.getBooking('b1');
  assert.equal(booking.booking.from, 'A');
  const owned = await repo.getCustomerBooking('b1', 'u1');
  assert.equal(owned.customer_uid, 'u1');
  assert.match(db.calls[1].sql, /customer_uid = \?2/);
  assert.deepEqual(db.calls[1].values, ['b1', 'u1']);
});

test('returns null for missing booking and missing fare settings', async () => {
  const repo = createRepository(fakeD1());
  assert.equal(await repo.getBooking('missing'), null);
  assert.equal(await repo.getFareSettings(), null);
});

test('stores payment order only for pending unpaid booking and validates paise totals', async () => {
  const db = fakeD1({ changes: 1 });
  const repo = createRepository(db);
  await repo.saveBookingPaymentOrder({
    bookingId: 'b1', customerUid: 'u1', orderId: 'order_1',
    amountPaise: 10000, farePaise: 10000, commissionPaise: 1000, ownerPayablePaise: 9000
  });
  assert.match(db.calls[0].sql, /status = 'pending'/);
  assert.match(db.calls[0].sql, /payment_status IN \('unpaid', 'failed'\)/);
  await assert.rejects(repo.saveBookingPaymentOrder({
    bookingId: 'b1', customerUid: 'u1', orderId: 'order_2',
    amountPaise: 10000, farePaise: 10000, commissionPaise: 2000, ownerPayablePaise: 7000
  }), { status: 409 });
});

test('rejects a payment-order update when no eligible booking row changed', async () => {
  const repo = createRepository(fakeD1({ changes: 0 }));
  await assert.rejects(repo.saveBookingPaymentOrder({
    bookingId: 'b1', customerUid: 'u1', orderId: 'order_1',
    amountPaise: 10000, farePaise: 10000, commissionPaise: 1000, ownerPayablePaise: 9000
  }), { status: 409 });
});

test('records webhook event once and reports duplicate delivery', async () => {
  const first = createRepository(fakeD1({ changes: 1 }));
  const duplicate = createRepository(fakeD1({ changes: 0 }));
  const event = { eventDigest: 'digest', eventId: 'evt_1', eventType: 'payment.captured', paymentId: 'pay_1', orderId: 'order_1' };
  assert.equal(await first.recordWebhookEvent(event), true);
  assert.equal(await duplicate.recordWebhookEvent(event), false);
});

test('settles a captured payment with a D1 batch guarded by exact order, amount and currency', async () => {
  const db = fakeD1({ eventChanges: 1, bookingChanges: 1 });
  const repo = createRepository(db);
  const result = await repo.settleCapturedPaymentWithWebhook({
    eventDigest: 'digest-1', eventId: 'evt-1', eventType: 'payment.captured',
    paymentId: 'pay-1', orderId: 'order-1', amountPaise: 12500, currency: 'INR'
  });
  assert.deepEqual(result, { eventRecorded: true, bookingSettled: true });
  const [insert, update] = db.calls[0].batch;
  assert.match(insert.sql, /payment_amount_paise = \?7/);
  assert.match(insert.sql, /payment_currency = \?8/);
  assert.match(update.sql, /payment_amount_paise = \?4/);
  assert.match(update.sql, /payment_currency = \?5/);
  assert.match(update.sql, /payment_status = 'created'/);
});

test('does not settle when the webhook event cannot be inserted for a matching amount', async () => {
  const db = fakeD1({ eventChanges: 0, bookingChanges: 0 });
  const repo = createRepository(db);
  const result = await repo.settleCapturedPaymentWithWebhook({
    eventDigest: 'digest-2', eventId: 'evt-2', eventType: 'payment.captured',
    paymentId: 'pay-2', orderId: 'order-2', amountPaise: 99999, currency: 'INR'
  });
  assert.deepEqual(result, { eventRecorded: false, bookingSettled: false });
});

test('Checkout capture update accepts a retry only for the same already-paid payment', async () => {
  const db = fakeD1({ changes: 1 });
  const repo = createRepository(db);
  const result = await repo.markCapturedPayment({
    bookingId: 'b1', customerUid: 'u1', orderId: 'order_1',
    paymentId: 'pay_1', amountPaise: 23000
  });
  assert.equal(result, true);
  assert.match(db.calls[0].sql, /payment_status = 'paid' AND razorpay_payment_id = \?1/);
});


test('admin booking detail loads the booking and returns a limited customer profile summary', async () => {
  const calls = [];
  const bookingRow = {
    id: 'b-detail', customer_uid: 'customer-1', owner_uid: null,
    status: 'pending', payment_status: 'unpaid', payment_provider: 'razorpay',
    razorpay_order_id: 'order_test', razorpay_payment_id: null,
    payment_amount_paise: 12500, payment_currency: 'INR',
    commission_paise: 1250, owner_payable_paise: 11250, paid_at: null,
    route_distance_verified: 0,
    booking_json: JSON.stringify({ pickup: 'A', drop: 'B', customerPhone: '9999999999' }),
    created_at: '2026-12-18T03:00:00.000Z', updated_at: '2026-12-18T03:00:00.000Z'
  };
  const customerProfile = {
    uid: 'customer-1', name: 'Customer', email: 'customer@example.test',
    phone: '9999999999', role: 'customer', secretField: 'must-not-leak'
  };
  const db = {
    prepare(sql) {
      const statement = { sql, values: [], bind(...values) { this.values = values; return this; } };
      statement.first = async () => {
        calls.push({ sql, values: statement.values });
        if (sql.includes('FROM bookings')) return bookingRow;
        if (sql.includes('FROM users')) return { profile_json: JSON.stringify(customerProfile) };
        return null;
      };
      return statement;
    }
  };
  const detail = await createRepository(db).getAdminBookingDetails('b-detail');
  assert.equal(detail.booking.id, 'b-detail');
  assert.equal(detail.booking.customerUid, 'customer-1');
  assert.equal(detail.customer.name, 'Customer');
  assert.deepEqual(detail.payment, {
    provider: 'razorpay', orderId: 'order_test', paymentId: null,
    amountPaise: 12500, currency: 'INR', commissionPaise: 1250,
    ownerPayablePaise: 11250, paidAt: null, routeDistanceVerified: false
  });
  assert.equal(detail.customer.secretField, undefined);
  assert.equal(detail.driver, null);
  assert.equal(detail.driverApplication, null);
  assert.deepEqual(calls[0].values, ['b-detail']);
  assert.deepEqual(calls[1].values, ['customer-1']);
});

test('admin reports aggregate all booking states and captured payment totals in D1', async () => {
  const db = fakeD1({ first: {
    totalBookings: 12, pendingBookings: 2, acceptedBookings: 1, startedBookings: 1,
    completedBookings: 6, cancelledBookings: 2, paidAmountPaise: 125000,
    commissionPaise: 12500, ownerPayablePaise: 112500, goodsBookings: 3,
    goodsCompleted: 2, goodsWeightKg: 750, approvedDrivers: 4, onlineDrivers: 2
  }});
  const repo = createRepository(db);
  const report = await repo.getAdminReports();
  assert.equal(report.paidAmountPaise, 125000);
  assert.equal(report.commissionPaise, 12500);
  assert.equal(report.ownerPayablePaise, 112500);
  assert.equal(report.goodsWeightKg, 750);
  assert.match(db.calls[0].sql, /payment_status = 'paid'/);
  assert.match(db.calls[0].sql, /json_extract/);
});

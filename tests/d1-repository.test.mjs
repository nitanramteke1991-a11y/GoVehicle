import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepository } from '../worker/db/repository.mjs';

function fakeD1(rows = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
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

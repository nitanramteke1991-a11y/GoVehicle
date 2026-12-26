'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validBookingId, bookingNotificationEventId, isNotificationClaimActive, getBookingEventEligibility,
  getBookingNotificationTargets, buildBookingPushMessage,
} = require('../api/_lib/booking-notifications');

const base = { id: 'booking_1', customerId: 'customer-1', assignedDriverId: 'driver-1', status: 'accepted' };

test('booking event eligibility is tied to authenticated participant and canonical state', () => {
  assert.equal(getBookingEventEligibility({ uid: 'driver-1' }, base, 'accepted').allowed, true);
  assert.equal(getBookingEventEligibility({ uid: 'attacker' }, base, 'accepted').allowed, false);
  assert.equal(getBookingEventEligibility({ uid: 'customer-1' }, base, 'accepted').allowed, false);
  assert.equal(getBookingEventEligibility({ uid: 'customer-1' }, { ...base, paymentStatus: 'paid' }, 'payment_paid').allowed, true);
  assert.equal(getBookingEventEligibility({ uid: 'driver-1' }, { ...base, status: 'started' }, 'started').allowed, true);
  assert.equal(getBookingEventEligibility({ uid: 'driver-1' }, { ...base, deliveryStatus: 'awaiting_customer_confirmation' }, 'delivery_marked').allowed, true);
  assert.equal(getBookingEventEligibility({ uid: 'customer-1' }, { ...base, status: 'pending' }, 'booking_created').allowed, true);
  assert.equal(getBookingEventEligibility({ uid: 'driver-1' }, { ...base, status: 'started', deliveryStatus: 'awaiting_customer_confirmation', deliveryMarkedBy: 'driver-1' }, 'delivery_marked').allowed, true);
  assert.equal(getBookingEventEligibility({ uid: 'driver-1' }, { ...base, status: 'completed' }, 'completed').allowed, true);
  assert.equal(getBookingEventEligibility({ uid: 'customer-1' }, { ...base, status: 'cancelled', cancelledBy: 'customer-1' }, 'cancelled').allowed, true);
});

test('trip-start notification idempotency is unique to each request attempt', () => {
  const first = 'a'.repeat(32);
  const second = 'b'.repeat(32);
  assert.equal(bookingNotificationEventId('booking_1', { startRequestId: first }, 'start_requested'), `booking_1_start_requested_${first}`);
  assert.equal(bookingNotificationEventId('booking_1', { startRequestId: second }, 'start_requested'), `booking_1_start_requested_${second}`);
  assert.notEqual(
    bookingNotificationEventId('booking_1', { startRequestId: first }, 'start_confirmed'),
    bookingNotificationEventId('booking_1', { startRequestId: second }, 'start_confirmed'),
  );
  assert.equal(bookingNotificationEventId('booking_1', base, 'accepted'), 'booking_1_accepted');
  assert.throws(() => bookingNotificationEventId('booking_1', {}, 'start_requested'));
});

test('trip-start request and confirmation events require the expected actor and state', () => {
  const request = { ...base, startRequestId: 'a'.repeat(32), startRequestBy: 'driver-1', customerStartDecision: 'pending' };
  assert.equal(getBookingEventEligibility({ uid: 'driver-1' }, request, 'start_requested').allowed, true);
  assert.equal(getBookingEventEligibility({ uid: 'customer-1' }, request, 'start_requested').allowed, false);
  assert.equal(getBookingEventEligibility({ uid: 'customer-1' }, { ...base, startRequestId: 'a'.repeat(32), startRequestBy: 'driver-1', customerStartDecision: 'confirmed' }, 'start_confirmed').allowed, true);
});

test('notification targets exclude the actor and include the relevant participant and Admin', () => {
  assert.deepEqual(getBookingNotificationTargets({ uid: 'driver-1' }, base, 'accepted'), {
    userIds: ['customer-1'], notifyAdmins: true,
  });
  assert.deepEqual(getBookingNotificationTargets({ uid: 'customer-1' }, { ...base, status: 'cancelled' }, 'cancelled'), {
    userIds: ['driver-1'], notifyAdmins: true,
  });
  assert.equal(getBookingNotificationTargets({ uid: 'customer-1' }, base, 'booking_created').notifyAdmins, true);
});

test('push payload is generic and contains only booking reference and event', () => {
  const payload = buildBookingPushMessage('started', 'booking_1');
  assert.deepEqual(payload.data, { type: 'booking_status', event: 'started', bookingId: 'booking_1' });
  assert.equal(JSON.stringify(payload).includes('customerPhone'), false);
  assert.throws(() => buildBookingPushMessage('../private', 'booking_1'));
  assert.throws(() => buildBookingPushMessage('started', '../private'));
  assert.equal(validBookingId('booking_1'), true);
  assert.equal(validBookingId('../private'), false);
});

test('notification claims expire so abandoned sending events can be retried', () => {
  const now = 1_800_000_000_000;
  const fresh = { status: 'sending', updatedAt: { toMillis: () => now - 60_000 } };
  const stale = { status: 'sending', updatedAt: { toMillis: () => now - 6 * 60_000 } };

  assert.equal(isNotificationClaimActive(fresh, now), true);
  assert.equal(isNotificationClaimActive(stale, now), false);
  assert.equal(isNotificationClaimActive({ status: 'sent' }, now), true);
  assert.equal(isNotificationClaimActive({ status: 'failed' }, now), false);
  assert.equal(isNotificationClaimActive({ status: 'sending' }, now), false);
});

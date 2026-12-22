'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildSosPushMessage,
  isSosAlertOwner,
  canDispatchSosPush,
} = require('../api/_lib/sos-notifications.js');

test('mobile SOS push payload contains only a generic message and alert reference', () => {
  const message = buildSosPushMessage('alert-123');
  assert.deepEqual(message.notification, {
    title: 'GoVehicle SOS',
    body: 'नवीन SOS अलर्ट आला आहे. कृपया Admin अॅपमध्ये तपासा.',
  });
  assert.deepEqual(message.data, { type: 'sos_alert', alertId: 'alert-123' });
  assert.equal(JSON.stringify(message).includes('contactPhone'), false);
  assert.equal(JSON.stringify(message).includes('latitude'), false);
  assert.equal(JSON.stringify(message).includes('longitude'), false);
});

test('mobile SOS push payload rejects an empty or malformed alert ID', () => {
  assert.throws(() => buildSosPushMessage(''));
  assert.throws(() => buildSosPushMessage('../admin'));
});

test('only the account that created an SOS alert may request its notification', () => {
  assert.equal(isSosAlertOwner({ uid: 'owner-1' }, { ownerUid: 'owner-1' }), true);
  assert.equal(isSosAlertOwner({ uid: 'other-1' }, { ownerUid: 'owner-1' }), false);
  assert.equal(isSosAlertOwner({ uid: '' }, { ownerUid: 'owner-1' }), false);
});

test('SOS push retries skip already-sent or currently-dispatching alerts', () => {
  assert.equal(canDispatchSosPush('sent'), false);
  assert.equal(canDispatchSosPush('sending'), false);
  assert.equal(canDispatchSosPush('failed'), true);
  assert.equal(canDispatchSosPush(undefined), true);
});

'use strict';

function buildSosPushMessage(alertId) {
  if (typeof alertId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(alertId)) {
    throw new TypeError('A valid SOS alert ID is required.');
  }
  return {
    notification: {
      title: 'GoVehicle SOS',
      body: 'नवीन SOS अलर्ट आला आहे. कृपया Admin अॅपमध्ये तपासा.',
    },
    data: {
      type: 'sos_alert',
      alertId,
    },
    android: {
      priority: 'high',
      notification: { sound: 'default' },
    },
  };
}

function isSosAlertOwner(user, alert) {
  return typeof user?.uid === 'string' &&
    user.uid.length > 0 &&
    typeof alert?.ownerUid === 'string' &&
    alert.ownerUid === user.uid;
}

function canDispatchSosPush(state) {
  return state !== 'sent' && state !== 'sending';
}

module.exports = { buildSosPushMessage, isSosAlertOwner, canDispatchSosPush };

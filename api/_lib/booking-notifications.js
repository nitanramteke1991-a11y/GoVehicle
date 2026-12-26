'use strict';

const EVENT_CONFIG = {
  booking_created: { title: 'नवीन बुकिंग', body: 'तुमची बुकिंग नोंदवली आहे.', actor: 'customer', recipients: 'admin' },
  payment_paid: { title: 'पेमेंट यशस्वी', body: 'बुकिंगचे पेमेंट यशस्वी झाले आहे.', actor: 'customer', recipients: 'driver_admin' },
  accepted: { title: 'बुकिंग स्वीकारली', body: 'Driver ने तुमची बुकिंग स्वीकारली आहे.', actor: 'driver', recipients: 'customer_admin' },
  start_requested: { title: 'ट्रिप सुरू करण्याची विनंती', body: 'Driver ने ट्रिप सुरू करण्याची विनंती केली आहे.', actor: 'driver', recipients: 'customer' },
  started: { title: 'ट्रिप सुरू झाली', body: 'तुमची ट्रिप सुरू झाली आहे.', actor: 'driver', recipients: 'customer_admin' },
  delivery_marked: { title: 'डिलिव्हरी पुष्टी आवश्यक', body: 'Driver ने डिलिव्हरी पूर्ण झाल्याचे कळवले आहे. कृपया पुष्टी करा.', actor: 'driver', recipients: 'customer' },
  start_confirmed: { title: 'ट्रिप सुरू करण्यास मंजुरी', body: 'ग्राहकाने ट्रिप सुरू करण्यास मंजुरी दिली आहे.', actor: 'customer', recipients: 'driver' },
  completed: { title: 'ट्रिप पूर्ण झाली', body: 'तुमची ट्रिप पूर्ण झाली आहे.', actor: 'participant', recipients: 'other_admin' },
  cancelled: { title: 'बुकिंग रद्द झाली', body: 'बुकिंग रद्द करण्यात आली आहे.', actor: 'customer', recipients: 'driver_admin' },
};

function validBookingEvent(value) { return typeof value === 'string' && Object.hasOwn(EVENT_CONFIG, value); }

function bookingNotificationEventId(bookingId, booking, event) {
  if (!validBookingId(bookingId) || !validBookingEvent(event)) {
    throw new TypeError('A valid booking ID and event are required.');
  }
  if (event === 'start_requested' || event === 'start_confirmed') {
    const requestId = booking?.startRequestId;
    if (typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId)) {
      throw new TypeError('A valid trip start request ID is required.');
    }
    return bookingId + '_' + event + '_' + requestId;
  }
  return bookingId + '_' + event;
}

function isNotificationClaimActive(eventData, nowMs = Date.now(), leaseMs = 5 * 60 * 1000) {
  if (eventData?.status === 'sent') return true;
  if (eventData?.status !== 'sending') return false;
  const updatedAtMs = typeof eventData.updatedAt?.toMillis === 'function'
    ? eventData.updatedAt.toMillis()
    : NaN;
  return Number.isFinite(updatedAtMs) && nowMs - updatedAtMs < leaseMs;
}

function validBookingId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function getBookingEventEligibility(user, booking, event) {
  const config = EVENT_CONFIG[event];
  if (!config || !validBookingId(booking?.id) || typeof user?.uid !== 'string' || !user.uid) {
    return { allowed: false, reason: 'invalid_event' };
  }
  const customer = booking.customerId === user.uid;
  const driver = booking.assignedDriverId === user.uid;
  switch (event) {
    case 'booking_created':
      return customer && booking.status === 'pending'
        ? { allowed: true, reason: null } : { allowed: false, reason: 'actor_or_state_invalid' };
    case 'payment_paid':
      return customer && booking.paymentStatus === 'paid'
        ? { allowed: true, reason: null } : { allowed: false, reason: 'actor_or_state_invalid' };
    case 'accepted':
      return driver && booking.status === 'accepted'
        ? { allowed: true, reason: null } : { allowed: false, reason: 'actor_or_state_invalid' };
    case 'start_requested':
      return driver && booking.status === 'accepted' &&
        typeof booking.startRequestId === 'string' && /^[a-f0-9]{32}$/.test(booking.startRequestId) &&
        booking.startRequestBy === user.uid && booking.customerStartDecision === 'pending'
        ? { allowed: true, reason: null } : { allowed: false, reason: 'actor_or_state_invalid' };
    case 'started':
      return driver && booking.status === 'started'
        ? { allowed: true, reason: null } : { allowed: false, reason: 'actor_or_state_invalid' };
    case 'delivery_marked':
      return driver && booking.deliveryStatus === 'awaiting_customer_confirmation' && (
        (booking.status === 'accepted' && (!booking.deliveryMarkedBy || booking.deliveryMarkedBy === user.uid)) ||
        (booking.status === 'started' && booking.deliveryMarkedBy === user.uid)
      ) ? { allowed: true, reason: null } : { allowed: false, reason: 'actor_or_state_invalid' };
    case 'start_confirmed':
      return customer && booking.status === 'accepted' &&
        typeof booking.startRequestId === 'string' && /^[a-f0-9]{32}$/.test(booking.startRequestId) &&
        booking.startRequestBy === booking.assignedDriverId && booking.customerStartDecision === 'confirmed'
        ? { allowed: true, reason: null } : { allowed: false, reason: 'actor_or_state_invalid' };
    case 'completed':
      return booking.status === 'completed' && (customer || driver)
        ? { allowed: true, reason: null } : { allowed: false, reason: 'actor_or_state_invalid' };
    case 'cancelled':
      return customer && booking.status === 'cancelled' && booking.cancelledBy === user.uid
        ? { allowed: true, reason: null } : { allowed: false, reason: 'actor_or_state_invalid' };
    default:
      return { allowed: false, reason: 'invalid_event' };
  }
}

function getBookingNotificationTargets(user, booking, event) {
  const customerId = booking.customerId;
  const driverId = booking.assignedDriverId;
  const targets = new Set();
  const config = EVENT_CONFIG[event];
  if (!config) return { userIds: [], notifyAdmins: false };
  if (config.recipients === 'customer_admin' && customerId !== user.uid) targets.add(customerId);
  if (config.recipients === 'driver_admin' && driverId && driverId !== user.uid) targets.add(driverId);
  if (config.recipients === 'other_admin') {
    if (customerId !== user.uid) targets.add(customerId);
    if (driverId && driverId !== user.uid) targets.add(driverId);
  }
  if (config.recipients === 'customer') targets.add(customerId);
  if (config.recipients === 'driver' && driverId) targets.add(driverId);
  return {
    userIds: [...targets].filter(id => typeof id === 'string' && id.length > 0),
    notifyAdmins: config.recipients.includes('admin'),
  };
}

function buildBookingPushMessage(event, bookingId) {
  const config = EVENT_CONFIG[event];
  if (!config || !validBookingId(bookingId)) throw new TypeError('A valid booking event and ID are required.');
  return {
    notification: { title: config.title, body: config.body },
    data: { type: 'booking_status', event, bookingId },
    android: { priority: 'high', notification: { sound: 'default' } },
  };
}

module.exports = {
  EVENT_CONFIG,
  validBookingId,
  validBookingEvent,
  bookingNotificationEventId,
  isNotificationClaimActive,
  getBookingEventEligibility,
  getBookingNotificationTargets,
  buildBookingPushMessage,
};

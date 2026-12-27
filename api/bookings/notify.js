'use strict';

const { json, getAdmin, authenticate } = require('../_lib/razorpay');

const EVENTS = {
  new_booking: { title: 'नवीन बुकिंग', body: 'तुमच्यासाठी नवीन बुकिंग उपलब्ध आहे.', status: 'pending', sender: 'customer' },
  driver_accepted: { title: 'Driver मिळाला', body: 'तुमची बुकिंग Driver ने स्वीकारली आहे.', status: 'accepted', sender: 'driver' },
  trip_started: { title: 'ट्रिप सुरू झाली', body: 'तुमची ट्रिप सुरू झाली आहे. Live Tracking पाहा.', status: 'started', sender: 'driver' },
  trip_completed: { title: 'ट्रिप पूर्ण', body: 'तुमची ट्रिप पूर्ण झाली आहे.', status: 'completed', sender: 'party' },
  trip_cancelled: { title: 'बुकिंग रद्द', body: 'तुमची बुकिंग रद्द करण्यात आली आहे.', status: 'cancelled', sender: 'party' },
  payment_received: { title: 'पेमेंट यशस्वी', body: 'तुमचे पेमेंट GoVehicle वर नोंद झाले आहे.', status: null, sender: 'customer' },
};

module.exports = async function notifyBooking(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  let eventRef;
  let dispatchClaimed = false;
  let admin;
  try {
    const user = await authenticate(req);
    const bookingId = String(req.body?.bookingId || '').trim();
    const event = String(req.body?.event || '').trim();
    const config = EVENTS[event];
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(bookingId) || !config) {
      return json(res, 400, { error: 'Valid bookingId and notification event are required.' });
    }
    admin = getAdmin();
    const db = admin.firestore();
    const ref = db.collection('bookings').doc(bookingId);
    const snap = await ref.get();
    if (!snap.exists) return json(res, 404, { error: 'Booking not found.' });
    const booking = snap.data();
    if (config.status && booking.status !== config.status) {
      return json(res, 409, { error: 'Booking status does not match this notification.' });
    }
    if ((event === 'new_booking' || event === 'payment_received') && booking.paymentStatus !== 'paid') {
      return json(res, 409, { error: 'Booking payment is not confirmed.' });
    }
    const customerId = booking.customerId;
    const driverId = booking.assignedDriverId;
    const isCustomer = user.uid === customerId;
    const isDriver = typeof driverId === 'string' && user.uid === driverId;
    if ((config.sender === 'customer' && !isCustomer) ||
        (config.sender === 'driver' && !isDriver) ||
        (config.sender === 'party' && !isCustomer && !isDriver)) {
      return json(res, 403, { error: 'You cannot send this booking notification.' });
    }

    let recipientIds = [];
    if (event === 'new_booking') {
      if (booking.serviceType === 'goods' && typeof booking.goodsVehicleOwnerUid === 'string') {
        recipientIds = [booking.goodsVehicleOwnerUid];
      } else {
        const drivers = await db.collection('users')
          .where('isOnline', '==', true).limit(200).get();
        recipientIds = drivers.docs
          .filter(doc => doc.data().role === 'driver' && doc.data().driverApproved === true)
          .map(doc => doc.id);
      }
    } else if (event === 'payment_received') {
      recipientIds = [customerId];
    } else if (event === 'driver_accepted' || event === 'trip_started' || event === 'trip_completed' || event === 'trip_cancelled') {
      recipientIds = isCustomer ? [driverId].filter(Boolean) : [customerId].filter(Boolean);
    }

    recipientIds = [...new Set(recipientIds.filter(id => typeof id === 'string' && id && id !== user.uid))];
    if (!recipientIds.length) return json(res, 200, { sent: false, devices: 0, reason: 'no_recipients' });

    const tokenDocs = [];
    for (let index = 0; index < recipientIds.length; index += 30) {
      const recipientChunk = recipientIds.slice(index, index + 30);
      const tokenSnapshot = await db.collection('userDeviceTokens')
        .where('ownerUid', 'in', recipientChunk)
        .limit(500 - tokenDocs.length)
        .get();
      tokenDocs.push(...tokenSnapshot.docs.filter(doc => {
        const data = doc.data();
        return data.active === true && typeof data.token === 'string' && data.token.length > 0;
      }));
      if (tokenDocs.length >= 500) break;
    }
    if (!tokenDocs.length) return json(res, 200, { sent: false, devices: 0, reason: 'no_registered_devices' });

    eventRef = db.collection('bookingNotificationEvents').doc(bookingId + '_' + event);
    const claimed = await db.runTransaction(async transaction => {
      const previous = await transaction.get(eventRef);
      if (previous.exists && ['sent', 'sending'].includes(previous.data().status)) return false;
      const update = {
        bookingId, event, senderUid: user.uid,
        status: 'sending',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      if (previous.exists) transaction.update(eventRef, update);
      else transaction.create(eventRef, { ...update, createdAt: admin.firestore.FieldValue.serverTimestamp() });
      return true;
    });
    if (!claimed) return json(res, 200, { sent: false, alreadySent: true, devices: 0 });
    dispatchClaimed = true;

    const result = await admin.messaging().sendEachForMulticast({
      tokens: tokenDocs.map(doc => doc.data().token),
      notification: { title: config.title, body: config.body },
      data: { type: 'booking_update', bookingId, event },
      android: { priority: 'high', notification: { sound: 'default' } },
    });
    const stale = [];
    result.responses.forEach((response, index) => {
      const code = response.error?.code || '';
      if (!response.success && ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(code)) {
        stale.push(tokenDocs[index].ref.update({ active: false, updatedAt: admin.firestore.FieldValue.serverTimestamp() }));
      }
    });
    await Promise.all(stale);
    await eventRef.update({
      status: result.successCount > 0 ? 'sent' : 'failed',
      sentAt: result.successCount > 0 ? admin.firestore.FieldValue.serverTimestamp() : null,
      failureCount: result.failureCount,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return json(res, 200, { sent: result.successCount > 0, devices: result.successCount, failed: result.failureCount });
  } catch (error) {
    if (dispatchClaimed && eventRef && admin) {
      try {
        await eventRef.update({
          status: 'failed',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      } catch (_) {}
    }
    console.error('Booking notification dispatch failed:', error.message);
    return json(res, error.status || 503, {
      error: error.status ? error.message : 'Booking notification service is temporarily unavailable.',
    });
  }
};

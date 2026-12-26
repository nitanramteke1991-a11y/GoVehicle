'use strict';

const crypto = require('node:crypto');
const admin = require('firebase-admin');
const { calculateFare, createDefaultFareSettings } = require('../../fare-pricing.js');

function json(res, status, payload) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function getAdmin() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured.');
    const serviceAccount = JSON.parse(raw);
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  }
  return admin;
}

async function authenticate(req) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    const error = new Error('Authentication required.');
    error.status = 401;
    throw error;
  }
  const decoded = await getAdmin().auth().verifyIdToken(match[1]);
  return decoded;
}

function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new Error('Razorpay Test Mode credentials are not configured in the payment service environment.');
  return { keyId, keySecret };
}

async function getFareQuote(db, booking) {
  let settings = createDefaultFareSettings();
  const settingsSnap = await db.collection('fareSettings').doc('default').get();
  if (settingsSnap.exists) settings = { ...settings, ...settingsSnap.data() };
  const quote = calculateFare({
    serviceType: booking.serviceType || booking.service || 'ride',
    vehicle: booking.vehicle,
    distanceKm: booking.distanceKm,
    tripType: booking.tripType || 'local',
    tripPlan: booking.tripPlan || 'one_way',
    bookingMode: booking.bookingMode || 'now',
    goodsDetails: booking.goodsDetails || {},
    waitingMinutes: booking.waitingMinutes
  }, settings);
  return { quote, settingsVersion: quote.settingsVersion };
}

async function createOrder({ bookingId, booking, db }) {
  const { keyId, keySecret } = getRazorpayCredentials();
  const { quote } = await getFareQuote(db, booking);
  if (!Number.isSafeInteger(quote.totalFare) || quote.totalFare < 1 || quote.totalFare > 500000) {
    const error = new Error('Booking fare is outside the supported payment range.');
    error.status = 400;
    throw error;
  }
  const commissionPercent = Number(process.env.GOVEHICLE_COMMISSION_PERCENT || 10);
  if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 30) {
    throw new Error('GOVEHICLE_COMMISSION_PERCENT must be between 0 and 30.');
  }
  const amount = quote.totalFare * 100;
  const receipt = ('gv_' + bookingId).slice(0, 40);
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64'),
      'Content-Type': 'application/json'
    },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ amount, currency: 'INR', receipt, notes: { bookingId, platform: 'GoVehicle' } })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.id) {
    const error = new Error(result.error?.description || 'Razorpay order could not be created.');
    error.status = 502;
    throw error;
  }
  const commissionAmount = Math.round(quote.totalFare * commissionPercent) / 100;
  return {
    keyId, orderId: result.id, amount, currency: 'INR', quote,
    commissionPercent, commissionAmount,
    ownerPayableAmount: Number((quote.totalFare - commissionAmount).toFixed(2))
  };
}

function paymentMatchesOrderAmount(payment, expectedAmount) {
  if (!payment || !Number.isSafeInteger(expectedAmount) || expectedAmount < 1) return false;
  // When the customer bears Razorpay fees, the captured amount includes the
  // processing fee and GST. Validate the original order amount after subtracting
  // those explicitly reported fee components; never accept an arbitrary excess.
  const fee = payment.fee;
  const tax = payment.tax;
  if (payment.amount === expectedAmount) return true;
  return Number.isSafeInteger(fee) && fee >= 0 && Number.isSafeInteger(tax) && tax >= 0 &&
    payment.amount === expectedAmount + fee + tax;
}

async function fetchRazorpayOrder(orderId, expectedAmount) {
  if (typeof orderId !== 'string' || !/^order_[A-Za-z0-9]+$/.test(orderId) ||
      !Number.isSafeInteger(expectedAmount) || expectedAmount < 1) {
    throw Object.assign(new Error('Valid Razorpay order ID and amount are required.'), { status: 400 });
  }
  const { keyId, keySecret } = getRazorpayCredentials();
  const response = await fetch('https://api.razorpay.com/v1/orders/' + encodeURIComponent(orderId), {
    headers: { Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64') }
  });
  const order = await response.json().catch(() => ({}));
  if (!response.ok || order.id !== orderId) {
    throw Object.assign(new Error('Existing Razorpay order could not be confirmed.'), { status: 502 });
  }
  if (order.amount !== expectedAmount || order.currency !== 'INR') {
    throw Object.assign(new Error('Existing Razorpay order amount does not match this booking.'), { status: 409 });
  }
  return order;
}

async function fetchCapturedPayment(paymentId, expectedOrderId, expectedAmount) {
  if (typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
      typeof expectedOrderId !== 'string' || !/^order_[A-Za-z0-9]+$/.test(expectedOrderId)) {
    throw Object.assign(new Error('Valid Razorpay payment and order IDs are required.'), { status: 400 });
  }
  const { keyId, keySecret } = getRazorpayCredentials();
  const auth = { Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64') };
  const paymentResponse = await fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(paymentId), { headers: auth });
  const payment = await paymentResponse.json().catch(() => ({}));
  if (!paymentResponse.ok || !payment.id) {
    throw Object.assign(new Error('Razorpay payment status could not be confirmed.'), { status: 502 });
  }
  if (payment.order_id !== expectedOrderId || payment.currency !== 'INR') {
    throw Object.assign(new Error('Payment order or currency does not match this booking.'), { status: 409 });
  }
  if (payment.status !== 'captured') {
    throw Object.assign(new Error('Payment is not captured yet. Please wait for confirmation.'), { status: 409 });
  }

  // Validate the original server-created order amount. Customer-paid Razorpay
  // processing fees can increase payment.amount, and fee/tax may be absent from
  // the payment entity until settlement. The order amount remains authoritative.
  const orderResponse = await fetch('https://api.razorpay.com/v1/orders/' + encodeURIComponent(expectedOrderId), { headers: auth });
  const order = await orderResponse.json().catch(() => ({}));
  if (!orderResponse.ok || order.id !== expectedOrderId ||
      order.amount !== expectedAmount || order.currency !== 'INR') {
    throw Object.assign(new Error('Razorpay order amount does not match this booking.'), { status: 409 });
  }

  const reportedFeeMatches = paymentMatchesOrderAmount(payment, expectedAmount);
  const boundedProviderFeeMatches = Number.isSafeInteger(payment.amount) &&
    payment.amount >= expectedAmount &&
    payment.amount <= expectedAmount + Math.ceil(expectedAmount * 0.05);
  if (!reportedFeeMatches && !boundedProviderFeeMatches) {
    throw Object.assign(new Error('Captured payment amount is outside the permitted order and fee range.'), { status: 409 });
  }
  return payment;
}

async function fetchCapturedPaymentForOrder(orderId, expectedAmount) {
  const { keyId, keySecret } = getRazorpayCredentials();
  const response = await fetch('https://api.razorpay.com/v1/orders/' + encodeURIComponent(orderId) + '/payments', {
    headers: { Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64') }
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !Array.isArray(result.items)) {
    throw Object.assign(new Error('Razorpay order payments could not be retrieved.'), { status: 502 });
  }
  const candidates = result.items.filter(payment =>
    payment && payment.status === 'captured' && payment.order_id === orderId &&
    typeof payment.id === 'string' && payment.currency === 'INR'
  );
  const captured = [];
  for (const candidate of candidates) {
    try {
      captured.push(await fetchCapturedPayment(candidate.id, orderId, expectedAmount));
    } catch (error) {
      if (error.status === 502) throw error;
      // Ignore payments that fail canonical order, amount, currency, or status checks.
    }
  }
  if (captured.length !== 1) {
    throw Object.assign(new Error(captured.length ? 'More than one captured payment matches this booking. Support review is required.' : 'No captured payment matching this booking was found.'), { status: 409 });
  }
  return captured[0];
}

function verifyCheckoutSignature(orderId, paymentId, signature, secret) {
  if (![orderId, paymentId, signature, secret].every(value => typeof value === 'string' && value.length)) return false;
  const expected = crypto.createHmac('sha256', secret).update(orderId + '|' + paymentId).digest();
  let actual;
  try { actual = Buffer.from(signature, 'hex'); } catch (_) { return false; }
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function verifyWebhookSignature(rawBody, signature, secret) {
  if (!Buffer.isBuffer(rawBody) || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature) || typeof secret !== 'string' || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest();
  const actual = Buffer.from(signature, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

module.exports = { json, getAdmin, authenticate, getRazorpayCredentials, getFareQuote, createOrder, fetchRazorpayOrder, fetchCapturedPayment, fetchCapturedPaymentForOrder, paymentMatchesOrderAmount, verifyCheckoutSignature, verifyWebhookSignature };

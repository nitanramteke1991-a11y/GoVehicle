import { createRepository } from '../db/repository.mjs';

const API_BASE = 'https://api.razorpay.com/v1';
const MAX_FARE_RUPEES = 500000;

function httpError(status, message) { return Object.assign(new Error(message), { status }); }
function hexToBytes(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) return null;
  return Uint8Array.from(value.match(/.{2}/g), pair => parseInt(pair, 16));
}
async function hmacSha256(secret, message, cryptoApi = crypto) {
  const key = await cryptoApi.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await cryptoApi.subtle.sign('HMAC', key, typeof message === 'string' ? new TextEncoder().encode(message) : message));
}
function constantTimeEqual(left, right) {
  if (!(left instanceof Uint8Array) || !(right instanceof Uint8Array) || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}
export async function verifyCheckoutSignature(orderId, paymentId, signature, secret, cryptoApi = crypto) {
  if (![orderId, paymentId, signature, secret].every(value => typeof value === 'string' && value.length)) return false;
  const actual = hexToBytes(signature);
  return actual ? constantTimeEqual(await hmacSha256(secret, orderId + '|' + paymentId, cryptoApi), actual) : false;
}
export async function verifyWebhookSignature(rawBody, signature, secret, cryptoApi = crypto) {
  if (!(rawBody instanceof Uint8Array) || !secret) return false;
  const actual = hexToBytes(signature);
  return actual ? constantTimeEqual(await hmacSha256(secret, rawBody, cryptoApi), actual) : false;
}
function credentials(env) {
  const keyId = env.RAZORPAY_KEY_ID, keySecret = env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw httpError(503, 'Razorpay is not configured.');
  if (!keyId.startsWith('rzp_test_')) throw httpError(503, 'Only Razorpay Test Mode is enabled.');
  return { keyId, keySecret };
}
async function razorpayFetch(path, env, init = {}, fetcher = fetch) {
  const { keyId, keySecret } = credentials(env);
  const response = await fetcher(API_BASE + path, {
    ...init,
    headers: { authorization: 'Basic ' + btoa(keyId + ':' + keySecret), ...(init.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw httpError(502, data.error?.description || 'Razorpay request failed.');
  return data;
}
export function calculateFare(booking, settings) {
  const service = booking.serviceType || booking.service || 'ride';
  const vehicle = String(booking.vehicle || '');
  const rate = settings?.rates?.[service]?.[vehicle];
  if (!rate) throw httpError(400, 'Fare settings are missing for this service and vehicle.');
  const distance = Number(booking.distanceKm);
  if (!Number.isFinite(distance) || distance <= 0 || distance > 10000) throw httpError(400, 'Booking distance is invalid.');
  const nonNegative = (value, fallback = 0) => {
    const number = Number(value ?? fallback);
    if (!Number.isFinite(number) || number < 0) throw httpError(400, 'Fare settings contain an invalid value.');
    return number;
  };
  const outstation = booking.tripType === 'outstation' ? nonNegative(settings.multipliers?.outstation, 1) : 1;
  const roundTrip = booking.tripPlan === 'round_trip' ? nonNegative(settings.multipliers?.roundTrip, 1) : 1;
  const base = nonNegative(rate.baseFare), perKm = nonNegative(rate.perKm), minimum = nonNegative(rate.minimumFare);
  const fees = settings.fees || {};
  const scheduled = booking.bookingMode === 'scheduled' ? nonNegative(fees.scheduled) : 0;
  const loading = service === 'goods' && booking.goodsDetails?.loadingHelp ? nonNegative(fees.loading) : 0;
  const unloading = service === 'goods' && booking.goodsDetails?.unloadingHelp ? nonNegative(fees.unloading) : 0;
  const fare = Math.round(Math.max(base + distance * outstation * roundTrip * perKm, minimum) + scheduled + loading + unloading);
  if (!Number.isSafeInteger(fare) || fare < 1 || fare > MAX_FARE_RUPEES) throw httpError(400, 'Booking fare is outside the supported payment range.');
  return fare;
}
export async function createRazorpayOrder({ bookingId, customerUid, env, db, fetcher = fetch, now = new Date().toISOString() }) {
  const repo = createRepository(db);
  const row = await repo.getBooking(bookingId);
  if (!row) throw httpError(404, 'Booking not found.');
  if (row.customer_uid !== customerUid) throw httpError(403, 'You cannot pay for this booking.');
  if (row.status !== 'pending') throw httpError(409, 'Only pending bookings can be paid.');
  if (row.route_distance_verified !== 1) throw httpError(409, 'Route distance must be verified by the server before payment.');
  if (row.payment_status === 'paid') throw httpError(409, 'This booking is already paid.');
  const settings = await repo.getFareSettings('default');
  if (!settings) throw httpError(503, 'Fare settings are not configured yet.');
  const amountPaise = calculateFare(row.booking, settings) * 100;
  const commissionPercent = Number(env.GOVEHICLE_COMMISSION_PERCENT ?? 10);
  if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 30) throw httpError(503, 'Platform commission configuration is invalid.');
  const commissionPaise = Math.round(amountPaise * commissionPercent / 100);
  const ownerPayablePaise = amountPaise - commissionPaise;
  const order = await razorpayFetch('/orders', env, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt: ('gv_' + bookingId).slice(0, 40), notes: { bookingId, platform: 'GoVehicle' } })
  }, fetcher);
  if (!order.id || order.amount !== amountPaise || order.currency !== 'INR') throw httpError(502, 'Razorpay returned an invalid order.');
  await repo.saveBookingPaymentOrder({ bookingId, customerUid, orderId: order.id, amountPaise, currency: 'INR', farePaise: amountPaise, commissionPaise, ownerPayablePaise, now });
  return { keyId: credentials(env).keyId, orderId: order.id, amount: amountPaise, currency: 'INR', bookingId };
}
export async function verifyRazorpayCheckout({ bookingId, customerUid, orderId, paymentId, signature, env, db, fetcher = fetch, cryptoApi = crypto, now = new Date().toISOString() }) {
  const repo = createRepository(db), row = await repo.getBooking(bookingId);
  if (!row) throw httpError(404, 'Booking not found.');
  if (row.customer_uid !== customerUid) throw httpError(403, 'You cannot verify this booking.');
  if (row.razorpay_order_id !== orderId) throw httpError(409, 'Payment order does not match this booking.');
  const { keySecret } = credentials(env);
  if (!await verifyCheckoutSignature(orderId, paymentId, signature, keySecret, cryptoApi)) throw httpError(400, 'Payment signature verification failed.');
  const payment = await razorpayFetch('/payments/' + encodeURIComponent(paymentId), env, {}, fetcher);
  if (payment.order_id !== orderId || payment.amount !== row.payment_amount_paise || payment.currency !== 'INR') throw httpError(400, 'Payment details do not match the booking.');
  if (payment.status !== 'captured') throw httpError(409, 'Payment is not captured yet.');
  const updated = await repo.markCapturedPayment({ bookingId, customerUid, orderId, paymentId, amountPaise: payment.amount, now });
  if (!updated) throw httpError(409, 'Booking payment could not be confirmed.');
  return { verified: true, bookingId, paymentId };
}
export async function processRazorpayWebhook({ rawBody, signature, eventId, env, db, cryptoApi = crypto, now = new Date().toISOString() }) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) throw httpError(503, 'Razorpay webhook is not configured.');
  if (!await verifyWebhookSignature(rawBody, signature, env.RAZORPAY_WEBHOOK_SECRET, cryptoApi)) throw httpError(400, 'Invalid webhook signature.');
  let event;
  try { event = JSON.parse(new TextDecoder().decode(rawBody)); } catch { throw httpError(400, 'Invalid webhook JSON.'); }
  if (typeof eventId !== 'string' || !eventId || eventId.length > 200) throw httpError(400, 'Missing or invalid webhook event ID.');
  if (!['payment.captured', 'order.paid'].includes(event.event)) return { received: true, ignored: true };
  const payment = event.payload?.payment?.entity;
  if (!payment || payment.status !== 'captured' || !payment.id || !payment.order_id || !Number.isSafeInteger(payment.amount) || payment.amount < 1 || payment.currency !== 'INR') throw httpError(400, 'Captured payment details are incomplete.');
  const digest = await cryptoApi.subtle.digest('SHA-256', new TextEncoder().encode(eventId));
  const eventDigest = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const result = await createRepository(db).settleCapturedPaymentWithWebhook({ eventDigest, eventId, eventType: event.event, paymentId: payment.id, orderId: payment.order_id, amountPaise: payment.amount, currency: payment.currency, now });
  if (!result.eventRecorded && !result.bookingSettled) return { received: true, duplicateOrUnmatched: true };
  if (!result.bookingSettled && result.eventRecorded) throw httpError(409, 'Payment event was recorded but the booking could not be settled.');
  return { received: true, processed: true };
}

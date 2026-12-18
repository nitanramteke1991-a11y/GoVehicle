import { createRepository } from './db/repository.mjs';

const PROFILE_FIELDS = new Set([
  'name', 'phone', 'registration', 'vehicleType', 'capacity',
  'emergencyContactName', 'emergencyContactPhone'
]);

function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function cleanString(value, max, label, required = false) {
  if (value == null && !required) return '';
  if (typeof value !== 'string') fail(400, label + ' अवैध आहे.');
  const result = value.trim();
  if (result.length > max || (required && !result)) fail(400, label + ' योग्य भरा.');
  return result;
}
function validateFareSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.currency !== 'INR' ||
      !value.rates || typeof value.rates !== 'object' || !value.rates.ride || !value.rates.goods ||
      !value.multipliers || !value.fees) fail(400, 'भाडे सेटिंग्जचा फॉरमॅट योग्य नाही.');
  const services = { ride: ['Auto', 'Hatchback', 'Sedan', 'SUV', 'Premium'], goods: ['Pickup', 'Mini Truck', 'Truck'] };
  for (const [service, vehicles] of Object.entries(services)) {
    for (const vehicle of vehicles) {
      const rate = value.rates[service][vehicle];
      if (!rate || !['baseFare', 'perKm', 'minimumFare'].every(key =>
        Number.isFinite(rate[key]) && rate[key] >= 0 && rate[key] <= 500000)) {
        fail(400, service + ' / ' + vehicle + ' चे दर योग्य भरा.');
      }
    }
  }
  for (const key of ['outstation', 'roundTrip']) {
    if (!Number.isFinite(value.multipliers[key]) || value.multipliers[key] < 1 || value.multipliers[key] > 10) {
      fail(400, key + ' गुणक 1 ते 10 दरम्यान असावा.');
    }
  }
  for (const key of ['scheduled', 'loading', 'unloading']) {
    if (!Number.isFinite(value.fees[key]) || value.fees[key] < 0 || value.fees[key] > 500000) {
      fail(400, key + ' शुल्क योग्य भरा.');
    }
  }
  return {
    currency: 'INR',
    rates: Object.fromEntries(Object.entries(services).map(([service, vehicles]) => [
      service, Object.fromEntries(vehicles.map(vehicle => [vehicle, {
        baseFare: value.rates[service][vehicle].baseFare,
        perKm: value.rates[service][vehicle].perKm,
        minimumFare: value.rates[service][vehicle].minimumFare
      }]))
    ])),
    multipliers: { outstation: value.multipliers.outstation, roundTrip: value.multipliers.roundTrip },
    fees: { scheduled: value.fees.scheduled, loading: value.fees.loading, unloading: value.fees.unloading }
  };
}
function validateBooking(input, profile, claims, now) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'बुकिंग तपशील आवश्यक आहेत.');
  const serviceType = input.serviceType || input.service;
  if (!['ride', 'goods'].includes(serviceType)) fail(400, 'सेवा प्रकार निवडा.');
  if (serviceType === 'goods') fail(409, 'Goods booking API मालवाहू वाहनाची मालकी व मंजुरी D1 मध्ये पडताळल्यानंतरच सुरू होईल.');
  const tripType = input.tripType || 'local';
  const bookingMode = input.bookingMode || 'now';
  const tripPlan = input.tripPlan || 'one_way';
  if (!['local', 'outstation'].includes(tripType) ||
      !['now', 'scheduled'].includes(bookingMode) ||
      !['one_way', 'round_trip', 'multi_city'].includes(tripPlan) ||
      (tripType === 'local' && tripPlan !== 'one_way')) fail(400, 'प्रवासाचा प्रकार योग्य निवडा.');
  const pickup = cleanString(input.pickup, 300, 'Pickup', true);
  const drop = cleanString(input.drop, 300, 'Destination', true);
  const vehicle = cleanString(input.vehicle, 80, 'वाहन', true);
  const date = cleanString(input.date, 10, 'तारीख', true);
  const time = cleanString(input.time, 5, 'वेळ', true);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) fail(400, 'तारीख किंवा वेळ योग्य नाही.');
  let scheduleAt = null;
  if (bookingMode === 'scheduled') {
    const scheduled = new Date(date + 'T' + time + ':00+05:30');
    if (!Number.isFinite(scheduled.getTime()) || scheduled.getTime() <= now.getTime()) fail(400, 'Scheduled बुकिंगची वेळ भविष्यात असावी.');
    scheduleAt = scheduled.toISOString();
  }
  const stops = Array.isArray(input.stops) ? input.stops.slice(0, 10).map(x => cleanString(x, 300, 'मधले ठिकाण')).filter(Boolean) : [];
  if (tripPlan === 'multi_city' && stops.length === 0) fail(400, 'Multi-city साठी मधले ठिकाण आवश्यक आहे.');
  const returnAt = input.returnAt == null ? null : cleanString(input.returnAt, 40, 'परतीची तारीख');
  if (tripPlan === 'round_trip' && tripType === 'outstation') {
    if (!returnAt) fail(400, 'Round Trip साठी परतीची तारीख आवश्यक आहे.');
    const parsedReturn = new Date(returnAt);
    if (!Number.isFinite(parsedReturn.getTime()) || parsedReturn.getTime() <= (scheduleAt ? new Date(scheduleAt).getTime() : now.getTime())) {
      fail(400, 'परतीची तारीख प्रवासाच्या तारखेनंतर असावी.');
    }
  }
  const goodsDetails = serviceType === 'goods' ? {
    category: cleanString(input.goodsDetails?.category, 100, 'मालाचा प्रकार', true),
    weight: cleanString(input.goodsDetails?.weight, 60, 'मालाचे वजन', true),
    dimensions: cleanString(input.goodsDetails?.dimensions, 100, 'मालाचे आकारमान'),
    loadingHelp: input.goodsDetails?.loadingHelp === true,
    unloadingHelp: input.goodsDetails?.unloadingHelp === true
  } : null;
  const distanceKm = Number(input.distanceKm);
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 10000) fail(400, 'मार्गाचे अंतर योग्य नाही.');
  const pickupCoords = input.pickupCoords && Number.isFinite(Number(input.pickupCoords.lat)) && Number.isFinite(Number(input.pickupCoords.lon))
    ? { lat: Number(input.pickupCoords.lat), lon: Number(input.pickupCoords.lon) } : null;
  const dropCoords = input.dropCoords && Number.isFinite(Number(input.dropCoords.lat)) && Number.isFinite(Number(input.dropCoords.lon))
    ? { lat: Number(input.dropCoords.lat), lon: Number(input.dropCoords.lon) } : null;
  if (!pickupCoords || !dropCoords ||
      Math.abs(pickupCoords.lat) > 90 || Math.abs(dropCoords.lat) > 90 ||
      Math.abs(pickupCoords.lon) > 180 || Math.abs(dropCoords.lon) > 180) fail(400, 'Pickup आणि Destination चे नकाशा coordinates आवश्यक आहेत.');
  return {
    service: serviceType, serviceType, tripType, bookingMode, tripPlan,
    pickup, drop, vehicle, date, time, scheduleAt, returnAt,
    stops: tripPlan === 'multi_city' ? stops : [],
    quantity: cleanString(input.quantity, 60, 'प्रमाण'),
    goodsDetails, pickupCoords, dropCoords, distanceKm,
    estimatedDurationMin: Number.isFinite(Number(input.estimatedDurationMin)) ? Math.max(1, Math.min(100000, Math.round(Number(input.estimatedDurationMin)))) : null,
    // Client quote is display-only. Payment is blocked until a trusted route provider verifies distance.
    estimatedFare: Number.isFinite(Number(input.estimatedFare)) ? Math.max(0, Math.min(500000, Number(input.estimatedFare))) : null,
    fareSettingsVersion: Number.isSafeInteger(input.fareSettingsVersion) ? input.fareSettingsVersion : null,
    customerId: claims.sub, customerEmail: cleanString(claims.email || '', 254, 'Email'),
    customerName: profile.name || claims.name || '', customerPhone: profile.phone || '',
    paymentRequired: true, paymentStatus: 'unpaid', status: 'pending',
    assignedDriverId: null, createdAt: now.toISOString(),
    routeDistanceVerified: false
  };
}

export async function handlePortalRequest({ request, url, env, claims, db, body, now = new Date() }) {
  const repo = createRepository(db);
  const uid = claims.sub;
  const method = request.method;

  if (url.pathname === '/api/profile' && method === 'GET') {
    let profile = await repo.getUserProfile(uid);
    if (!profile) {
      profile = {
        uid, email: cleanString(claims.email || '', 254, 'Email'),
        role: 'customer', name: cleanString(claims.name || '', 100, 'नाव'),
        phone: '', driverApproved: false, isOnline: false
      };
      await repo.createUserProfile(profile, now.toISOString());
      profile = await repo.getUserProfile(uid);
    }
    return { profile };
  }

  if (url.pathname === '/api/profile' && method === 'PATCH') {
    const current = await repo.getUserProfile(uid);
    if (!current) fail(404, 'प्रोफाइल सापडले नाही.');
    const input = body;
    const keys = Object.keys(input || {});
    if (!keys.length || keys.some(key => !PROFILE_FIELDS.has(key))) fail(400, 'प्रोफाइलमध्ये बदलण्यास परवानगी नसलेले फील्ड आहे.');
    const patch = {};
    if (Object.hasOwn(input, 'name')) patch.name = cleanString(input.name, 100, 'पूर्ण नाव', true);
    if (Object.hasOwn(input, 'phone')) {
      patch.phone = cleanString(input.phone, 10, 'मोबाईल नंबर');
      if (patch.phone && !/^\d{10}$/.test(patch.phone)) fail(400, 'मोबाईल नंबर 10 अंकी असावा.');
    }
    for (const key of ['registration', 'vehicleType', 'capacity', 'emergencyContactName', 'emergencyContactPhone']) {
      if (Object.hasOwn(input, key)) patch[key] = cleanString(input[key], key === 'registration' ? 20 : 100, key);
    }
    const profile = await repo.updateUserProfile(uid, patch, now.toISOString());
    return { profile };
  }

  if (url.pathname === '/api/fare-settings' && method === 'GET') {
    const settings = await repo.getFareSettings('default');
    if (!settings) fail(503, 'भाडे दर अद्याप Admin ने सेट केलेले नाहीत.');
    return { settings };
  }

  if (url.pathname === '/api/admin/fare-settings' && method === 'PUT') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const input = body;
    const settings = validateFareSettings(input);
    const saved = await repo.saveFareSettings(settings, uid, now.toISOString());
    return { settings: saved };
  }

  if (url.pathname === '/api/bookings' && method === 'POST') {
    const profile = await repo.getUserProfile(uid);
    if (!profile || profile.role !== 'customer') fail(403, 'ग्राहक खात्यातूनच बुकिंग करता येईल.');
    const input = body;
    const booking = validateBooking(input, profile, claims, now);
    const bookingId = crypto.randomUUID();
    await repo.createBooking({ bookingId, customerUid: uid, booking, now: now.toISOString() });
    return { bookingId, booking };
  }

  if (url.pathname === '/api/bookings/mine' && method === 'GET') {
    const bookings = await repo.listCustomerBookings(uid);
    return { bookings };
  }

  if (url.pathname === '/api/admin/bookings' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    return { bookings: await repo.listAdminBookings(100) };
  }

  fail(404, 'API मार्ग सापडला नाही.');
}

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

async function requireProfileRole(repo, uid, roles) {
  const profile = await repo.getUserProfile(uid);
  if (!profile || !roles.includes(profile.role)) fail(403, 'या सुविधेसाठी योग्य खाते आवश्यक आहे.');
  return profile;
}
function validateApplication(input, profile, claims) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'Driver अर्ज तपशील आवश्यक आहेत.');
  const name = cleanString(input.name || profile.name, 100, 'पूर्ण नाव', true);
  const phone = cleanString(input.phone || profile.phone, 10, 'मोबाईल नंबर', true);
  const registration = cleanString(input.registration, 20, 'वाहन क्रमांक', true).toUpperCase();
  const vehicleType = cleanString(input.vehicleType, 40, 'वाहन प्रकार', true);
  const capacity = cleanString(String(input.capacity ?? ''), 40, 'वाहन क्षमता', true);
  if (!/^[0-9]{10}$/.test(phone)) fail(400, 'मोबाईल नंबर 10 अंकी असावा.');
  if (!/^[A-Z0-9 -]{5,20}$/.test(registration)) fail(400, 'वाहन क्रमांक योग्य भरा.');
  if (!['Auto', 'Hatchback', 'Sedan', 'SUV', 'Premium', 'Pickup', 'Mini Truck', 'Truck'].includes(vehicleType)) fail(400, 'वाहन प्रकार योग्य निवडा.');
  if (!/^[0-9]+([.][0-9]+)?([ ]?(kg|ton|seats?))?$/i.test(capacity)) fail(400, 'वाहन क्षमता योग्य भरा.');
  return { ownerUid: claims.sub, applicantEmail: cleanString(claims.email || '', 254, 'Email', true),
    name, phone, registration, vehicleType, capacity };
}


function validateGoodsVehicle(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'वाहन तपशील आवश्यक आहेत.');
  const registration = cleanString(input.registration, 20, 'वाहन क्रमांक', true).toUpperCase();
  const vehicleType = cleanString(input.vehicleType, 30, 'वाहन प्रकार', true);
  const capacityKg = Number(input.capacityKg);
  if (!/^[A-Z0-9 -]{5,20}$/.test(registration)) fail(400, 'वाहन क्रमांक योग्य भरा.');
  if (!['Pickup', 'Mini Truck', 'Truck'].includes(vehicleType)) fail(400, 'मालवाहू वाहन प्रकार योग्य निवडा.');
  if (!Number.isFinite(capacityKg) || capacityKg <= 0 || capacityKg > 100000) fail(400, 'वाहनाची क्षमता 1 ते 100000 किलो दरम्यान असावी.');
  return { registration, vehicleType, capacityKg,
    makeModel: cleanString(input.makeModel || '', 80, 'कंपनी व मॉडेल'),
    bodyType: cleanString(input.bodyType || '', 60, 'बॉडी प्रकार') };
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
function validateBooking(input, profile, claims, now, goodsVehicle = null) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'बुकिंग तपशील आवश्यक आहेत.');
  const serviceType = input.serviceType || input.service;
  if (!['ride', 'goods'].includes(serviceType)) fail(400, 'सेवा प्रकार निवडा.');
  const tripType = input.tripType || 'local';
  const bookingMode = input.bookingMode || 'now';
  const tripPlan = input.tripPlan || 'one_way';
  if (!['local', 'outstation'].includes(tripType) ||
      !['now', 'scheduled'].includes(bookingMode) ||
      !['one_way', 'round_trip', 'multi_city'].includes(tripPlan) ||
      (tripType === 'local' && tripPlan !== 'one_way')) fail(400, 'प्रवासाचा प्रकार योग्य निवडा.');
  const pickup = cleanString(input.pickup, 300, 'Pickup', true);
  const drop = cleanString(input.drop, 300, 'Destination', true);
  const vehicle = cleanString(input.vehicle || goodsVehicle?.vehicleType, 80, 'वाहन', true);
  if (serviceType === 'goods' && (!goodsVehicle || vehicle !== goodsVehicle.vehicleType)) fail(409, 'मंजूर मालवाहू वाहन निवडा.');
  const date = cleanString(input.date, 10, 'तारीख', true);
  const time = cleanString(input.time, 5, 'वेळ', true);
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time)) fail(400, 'तारीख किंवा वेळ योग्य नाही.');
  const [year, month, day] = date.split('-').map(Number);
  const dateCheck = new Date(Date.UTC(year, month - 1, day));
  if (dateCheck.getUTCFullYear() !== year || dateCheck.getUTCMonth() !== month - 1 || dateCheck.getUTCDate() !== day) fail(400, 'तारीख अवैध आहे.');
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
    weightKg: Number(input.goodsDetails?.weightKg),
    dimensions: cleanString(input.goodsDetails?.dimensions, 100, 'मालाचे आकारमान'),
    loadingHelp: input.goodsDetails?.loadingHelp === true,
    unloadingHelp: input.goodsDetails?.unloadingHelp === true
  } : null;
  if (serviceType === 'goods' && (!Number.isFinite(goodsDetails.weightKg) || goodsDetails.weightKg <= 0 ||
      goodsDetails.weightKg > goodsVehicle.capacityKg)) fail(400, 'मालाचे वजन निवडलेल्या वाहनाच्या क्षमतेत असावे.');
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
    goodsDetails, goodsVehicleId: goodsVehicle?.id || null,
    goodsVehicleOwnerUid: goodsVehicle?.ownerUid || null,
    goodsVehicleRegistration: goodsVehicle?.registration || null,
    pickupCoords, dropCoords, distanceKm,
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



  if (url.pathname === '/api/goods-vehicles/available' && method === 'GET') {
    const vehicleType = url.searchParams.get('vehicleType');
    if (vehicleType && !['Pickup', 'Mini Truck', 'Truck'].includes(vehicleType)) fail(400, 'वाहन प्रकार योग्य निवडा.');
    const minCapacityKg = Number(url.searchParams.get('minCapacityKg') || 0);
    if (!Number.isFinite(minCapacityKg) || minCapacityKg < 0 || minCapacityKg > 100000) fail(400, 'किमान क्षमता योग्य भरा.');
    return { vehicles: await repo.listAvailableGoodsVehicles({ vehicleType: vehicleType || null, minCapacityKg, limit: 100 }) };
  }

  if (url.pathname === '/api/driver/goods-vehicles' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { vehicles: await repo.listOwnerGoodsVehicles(uid, 100) };
  }

  if (url.pathname === '/api/driver/goods-vehicles' && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'Admin मंजुरीनंतरच वाहन नोंदवता येईल.');
    const vehicle = validateGoodsVehicle(body);
    const created = await repo.registerGoodsVehicle({ vehicleId: crypto.randomUUID(), ownerUid: uid,
      ...vehicle, details: { makeModel: vehicle.makeModel, bodyType: vehicle.bodyType },
      now: now.toISOString() });
    return { vehicle: created };
  }

  const ownerVehicleMatch = url.pathname.match(new RegExp('^/api/driver/goods-vehicles/([A-Za-z0-9_-]{1,128})
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    return { application: await repo.getLatestDriverApplication(uid), driverApproved: profile.driverApproved === true };
  }

  if (url.pathname === '/api/driver/application' && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    if (profile.driverApproved === true) fail(409, 'तुमचे Driver खाते आधीच मंजूर आहे.');
    const application = validateApplication(body, profile, claims);
    const created = await repo.createDriverApplication({
      applicationId: crypto.randomUUID(), ownerUid: uid, application, now: now.toISOString()
    });
    return { application: created };
  }


  if (url.pathname === '/api/admin/drivers' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    return { drivers: await repo.listDrivers(100) };
  }

  if (url.pathname === '/api/admin/driver-applications' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const status = url.searchParams.get('status') || 'pending';
    if (!['pending', 'approved', 'rejected', 'all'].includes(status)) fail(400, 'अर्जाची स्थिती योग्य नाही.');
    return { applications: await repo.listDriverApplications(status === 'all' ? null : status, 100) };
  }

  const reviewMatch = url.pathname.match(new RegExp('^/api/admin/driver-applications/([A-Za-z0-9_-]{1,128})/review$'));
  if (reviewMatch && method === 'POST') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const decision = body?.decision;
    if (!['approved', 'rejected'].includes(decision)) fail(400, 'Approve किंवा Reject निवडा.');
    const reason = cleanString(body?.reason || '', 500, 'Reject कारण');
    const result = await repo.reviewDriverApplication({
      applicationId: reviewMatch[1], reviewerUid: uid, decision, reason, now: now.toISOString()
    });
    return result;
  }

  if (url.pathname === '/api/driver/availability' && method === 'PATCH') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'Admin मंजुरीनंतरच Online होता येईल.');
    if (typeof body?.isOnline !== 'boolean') fail(400, 'Online किंवा Offline स्थिती निवडा.');
    return repo.setDriverAvailability(uid, body.isOnline, now.toISOString());
  }

  if (url.pathname === '/api/bookings/available' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true || profile.isOnline !== true) fail(403, 'मंजूर आणि Online Driver असणे आवश्यक आहे.');
    return { bookings: await repo.listAvailableBookings(uid, 100) };
  }

  if (url.pathname === '/api/bookings/assigned' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { bookings: await repo.listAssignedBookings(uid, 100) };
  }

  const bookingAction = url.pathname.match(new RegExp('^/api/bookings/([A-Za-z0-9_-]{1,128})/(accept|start-request|start-decision|start|status)$'));
  if (bookingAction && (method === 'POST' || method === 'PATCH')) {
    const [, bookingId, action] = bookingAction;
    if (action === 'start-decision') {
      const result = await repo.decideStartRequest({
        bookingId, customerUid: uid, requestId: cleanString(body?.requestId, 64, 'Start Request ID', true),
        decision: body?.decision, now: now.toISOString()
      });
      return { booking: result };
    }
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    if (action === 'accept') {
      if (profile.isOnline !== true) fail(403, 'बुकिंग स्वीकारण्यासाठी Online व्हा.');
      return { booking: await repo.acceptBooking({ bookingId, driverUid: uid, driverEmail: claims.email || '', now: now.toISOString() }) };
    }
    if (action === 'start-request') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'start') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'status') {
      if (body?.status !== 'completed') fail(400, 'फक्त Trip Complete स्थिती परवानगी आहे.');
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action: 'complete', now: now.toISOString() }) };
    }
  }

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
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    const input = body;
    const serviceType = input?.serviceType || input?.service;
    let goodsVehicle = null;
    if (serviceType === 'goods') {
      const vehicleId = cleanString(input?.goodsVehicleId, 128, 'मालवाहू वाहन', true);
      goodsVehicle = await repo.getAvailableGoodsVehicle(vehicleId);
      if (!goodsVehicle) fail(409, 'हे मालवाहू वाहन मंजूर किंवा Online उपलब्ध नाही.');
    }
    const booking = validateBooking(input, profile, claims, now, goodsVehicle);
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
));
  if (ownerVehicleMatch && method === 'PATCH') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    const vehicle = validateGoodsVehicle(body);
    return { vehicle: await repo.updateOwnerGoodsVehicle({ vehicleId: ownerVehicleMatch[1], ownerUid: uid,
      ...vehicle, details: { makeModel: vehicle.makeModel, bodyType: vehicle.bodyType }, now: now.toISOString() }) };
  }

  if (url.pathname === '/api/admin/goods-vehicles' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const status = url.searchParams.get('status') || 'pending';
    if (!['pending', 'approved', 'rejected', 'all'].includes(status)) fail(400, 'वाहन स्थिती योग्य निवडा.');
    return { vehicles: await repo.listAdminGoodsVehicles(status === 'all' ? null : status, 100) };
  }

  const goodsReviewMatch = url.pathname.match(new RegExp('^/api/admin/goods-vehicles/([A-Za-z0-9_-]{1,128})/review
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    return { application: await repo.getLatestDriverApplication(uid), driverApproved: profile.driverApproved === true };
  }

  if (url.pathname === '/api/driver/application' && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    if (profile.driverApproved === true) fail(409, 'तुमचे Driver खाते आधीच मंजूर आहे.');
    const application = validateApplication(body, profile, claims);
    const created = await repo.createDriverApplication({
      applicationId: crypto.randomUUID(), ownerUid: uid, application, now: now.toISOString()
    });
    return { application: created };
  }


  if (url.pathname === '/api/admin/drivers' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    return { drivers: await repo.listDrivers(100) };
  }

  if (url.pathname === '/api/admin/driver-applications' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const status = url.searchParams.get('status') || 'pending';
    if (!['pending', 'approved', 'rejected', 'all'].includes(status)) fail(400, 'अर्जाची स्थिती योग्य नाही.');
    return { applications: await repo.listDriverApplications(status === 'all' ? null : status, 100) };
  }

  const reviewMatch = url.pathname.match(new RegExp('^/api/admin/driver-applications/([A-Za-z0-9_-]{1,128})/review$'));
  if (reviewMatch && method === 'POST') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const decision = body?.decision;
    if (!['approved', 'rejected'].includes(decision)) fail(400, 'Approve किंवा Reject निवडा.');
    const reason = cleanString(body?.reason || '', 500, 'Reject कारण');
    const result = await repo.reviewDriverApplication({
      applicationId: reviewMatch[1], reviewerUid: uid, decision, reason, now: now.toISOString()
    });
    return result;
  }

  if (url.pathname === '/api/driver/availability' && method === 'PATCH') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'Admin मंजुरीनंतरच Online होता येईल.');
    if (typeof body?.isOnline !== 'boolean') fail(400, 'Online किंवा Offline स्थिती निवडा.');
    return repo.setDriverAvailability(uid, body.isOnline, now.toISOString());
  }

  if (url.pathname === '/api/bookings/available' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true || profile.isOnline !== true) fail(403, 'मंजूर आणि Online Driver असणे आवश्यक आहे.');
    return { bookings: await repo.listAvailableBookings(uid, 100) };
  }

  if (url.pathname === '/api/bookings/assigned' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { bookings: await repo.listAssignedBookings(uid, 100) };
  }

  const bookingAction = url.pathname.match(new RegExp('^/api/bookings/([A-Za-z0-9_-]{1,128})/(accept|start-request|start-decision|start|status)$'));
  if (bookingAction && (method === 'POST' || method === 'PATCH')) {
    const [, bookingId, action] = bookingAction;
    if (action === 'start-decision') {
      const result = await repo.decideStartRequest({
        bookingId, customerUid: uid, requestId: cleanString(body?.requestId, 64, 'Start Request ID', true),
        decision: body?.decision, now: now.toISOString()
      });
      return { booking: result };
    }
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    if (action === 'accept') {
      if (profile.isOnline !== true) fail(403, 'बुकिंग स्वीकारण्यासाठी Online व्हा.');
      return { booking: await repo.acceptBooking({ bookingId, driverUid: uid, driverEmail: claims.email || '', now: now.toISOString() }) };
    }
    if (action === 'start-request') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'start') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'status') {
      if (body?.status !== 'completed') fail(400, 'फक्त Trip Complete स्थिती परवानगी आहे.');
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action: 'complete', now: now.toISOString() }) };
    }
  }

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
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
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
));
  if (goodsReviewMatch && method === 'POST') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const decision = body?.decision;
    if (!['approved', 'rejected'].includes(decision)) fail(400, 'Approve किंवा Reject निवडा.');
    const reason = cleanString(body?.reason || '', 500, 'Reject कारण');
    return repo.reviewGoodsVehicle({ vehicleId: goodsReviewMatch[1], reviewerUid: uid, decision, reason, now: now.toISOString() });
  }

  if (url.pathname === '/api/driver/location' && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    const bookingId = cleanString(body?.bookingId, 128, 'Booking ID', true);
    const latitude = Number(body?.latitude), longitude = Number(body?.longitude);
    const accuracyM = body?.accuracyM == null ? null : Number(body.accuracyM);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
        (accuracyM !== null && (!Number.isFinite(accuracyM) || accuracyM < 0 || accuracyM > 10000))) {
      fail(400, 'GPS coordinates किंवा accuracy योग्य नाही.');
    }
    return repo.recordDriverLocation({ bookingId, driverUid: uid, latitude, longitude, accuracyM, now: now.toISOString() });
  }

  const bookingLocationMatch = url.pathname.match(new RegExp('^/api/bookings/([A-Za-z0-9_-]{1,128})/location
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    return { application: await repo.getLatestDriverApplication(uid), driverApproved: profile.driverApproved === true };
  }

  if (url.pathname === '/api/driver/application' && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    if (profile.driverApproved === true) fail(409, 'तुमचे Driver खाते आधीच मंजूर आहे.');
    const application = validateApplication(body, profile, claims);
    const created = await repo.createDriverApplication({
      applicationId: crypto.randomUUID(), ownerUid: uid, application, now: now.toISOString()
    });
    return { application: created };
  }


  if (url.pathname === '/api/admin/drivers' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    return { drivers: await repo.listDrivers(100) };
  }

  if (url.pathname === '/api/admin/driver-applications' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const status = url.searchParams.get('status') || 'pending';
    if (!['pending', 'approved', 'rejected', 'all'].includes(status)) fail(400, 'अर्जाची स्थिती योग्य नाही.');
    return { applications: await repo.listDriverApplications(status === 'all' ? null : status, 100) };
  }

  const reviewMatch = url.pathname.match(new RegExp('^/api/admin/driver-applications/([A-Za-z0-9_-]{1,128})/review$'));
  if (reviewMatch && method === 'POST') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const decision = body?.decision;
    if (!['approved', 'rejected'].includes(decision)) fail(400, 'Approve किंवा Reject निवडा.');
    const reason = cleanString(body?.reason || '', 500, 'Reject कारण');
    const result = await repo.reviewDriverApplication({
      applicationId: reviewMatch[1], reviewerUid: uid, decision, reason, now: now.toISOString()
    });
    return result;
  }

  if (url.pathname === '/api/driver/availability' && method === 'PATCH') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'Admin मंजुरीनंतरच Online होता येईल.');
    if (typeof body?.isOnline !== 'boolean') fail(400, 'Online किंवा Offline स्थिती निवडा.');
    return repo.setDriverAvailability(uid, body.isOnline, now.toISOString());
  }

  if (url.pathname === '/api/bookings/available' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true || profile.isOnline !== true) fail(403, 'मंजूर आणि Online Driver असणे आवश्यक आहे.');
    return { bookings: await repo.listAvailableBookings(uid, 100) };
  }

  if (url.pathname === '/api/bookings/assigned' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { bookings: await repo.listAssignedBookings(uid, 100) };
  }

  const bookingAction = url.pathname.match(new RegExp('^/api/bookings/([A-Za-z0-9_-]{1,128})/(accept|start-request|start-decision|start|status)$'));
  if (bookingAction && (method === 'POST' || method === 'PATCH')) {
    const [, bookingId, action] = bookingAction;
    if (action === 'start-decision') {
      const result = await repo.decideStartRequest({
        bookingId, customerUid: uid, requestId: cleanString(body?.requestId, 64, 'Start Request ID', true),
        decision: body?.decision, now: now.toISOString()
      });
      return { booking: result };
    }
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    if (action === 'accept') {
      if (profile.isOnline !== true) fail(403, 'बुकिंग स्वीकारण्यासाठी Online व्हा.');
      return { booking: await repo.acceptBooking({ bookingId, driverUid: uid, driverEmail: claims.email || '', now: now.toISOString() }) };
    }
    if (action === 'start-request') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'start') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'status') {
      if (body?.status !== 'completed') fail(400, 'फक्त Trip Complete स्थिती परवानगी आहे.');
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action: 'complete', now: now.toISOString() }) };
    }
  }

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
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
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
));
  if (bookingLocationMatch && method === 'GET') {
    const location = await repo.getCustomerTripLocation({ bookingId: bookingLocationMatch[1], customerUid: uid });
    if (!location) fail(404, 'या बुकिंगचे Live Location सध्या उपलब्ध नाही.');
    return { location };
  }

  const deliveryArrivedMatch = url.pathname.match(new RegExp('^/api/bookings/([A-Za-z0-9_-]{1,128})/delivery/arrived
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    return { application: await repo.getLatestDriverApplication(uid), driverApproved: profile.driverApproved === true };
  }

  if (url.pathname === '/api/driver/application' && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    if (profile.driverApproved === true) fail(409, 'तुमचे Driver खाते आधीच मंजूर आहे.');
    const application = validateApplication(body, profile, claims);
    const created = await repo.createDriverApplication({
      applicationId: crypto.randomUUID(), ownerUid: uid, application, now: now.toISOString()
    });
    return { application: created };
  }


  if (url.pathname === '/api/admin/drivers' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    return { drivers: await repo.listDrivers(100) };
  }

  if (url.pathname === '/api/admin/driver-applications' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const status = url.searchParams.get('status') || 'pending';
    if (!['pending', 'approved', 'rejected', 'all'].includes(status)) fail(400, 'अर्जाची स्थिती योग्य नाही.');
    return { applications: await repo.listDriverApplications(status === 'all' ? null : status, 100) };
  }

  const reviewMatch = url.pathname.match(new RegExp('^/api/admin/driver-applications/([A-Za-z0-9_-]{1,128})/review$'));
  if (reviewMatch && method === 'POST') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const decision = body?.decision;
    if (!['approved', 'rejected'].includes(decision)) fail(400, 'Approve किंवा Reject निवडा.');
    const reason = cleanString(body?.reason || '', 500, 'Reject कारण');
    const result = await repo.reviewDriverApplication({
      applicationId: reviewMatch[1], reviewerUid: uid, decision, reason, now: now.toISOString()
    });
    return result;
  }

  if (url.pathname === '/api/driver/availability' && method === 'PATCH') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'Admin मंजुरीनंतरच Online होता येईल.');
    if (typeof body?.isOnline !== 'boolean') fail(400, 'Online किंवा Offline स्थिती निवडा.');
    return repo.setDriverAvailability(uid, body.isOnline, now.toISOString());
  }

  if (url.pathname === '/api/bookings/available' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true || profile.isOnline !== true) fail(403, 'मंजूर आणि Online Driver असणे आवश्यक आहे.');
    return { bookings: await repo.listAvailableBookings(uid, 100) };
  }

  if (url.pathname === '/api/bookings/assigned' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { bookings: await repo.listAssignedBookings(uid, 100) };
  }

  const bookingAction = url.pathname.match(new RegExp('^/api/bookings/([A-Za-z0-9_-]{1,128})/(accept|start-request|start-decision|start|status)$'));
  if (bookingAction && (method === 'POST' || method === 'PATCH')) {
    const [, bookingId, action] = bookingAction;
    if (action === 'start-decision') {
      const result = await repo.decideStartRequest({
        bookingId, customerUid: uid, requestId: cleanString(body?.requestId, 64, 'Start Request ID', true),
        decision: body?.decision, now: now.toISOString()
      });
      return { booking: result };
    }
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    if (action === 'accept') {
      if (profile.isOnline !== true) fail(403, 'बुकिंग स्वीकारण्यासाठी Online व्हा.');
      return { booking: await repo.acceptBooking({ bookingId, driverUid: uid, driverEmail: claims.email || '', now: now.toISOString() }) };
    }
    if (action === 'start-request') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'start') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'status') {
      if (body?.status !== 'completed') fail(400, 'फक्त Trip Complete स्थिती परवानगी आहे.');
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action: 'complete', now: now.toISOString() }) };
    }
  }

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
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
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
));
  if (deliveryArrivedMatch && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { booking: await repo.markGoodsDeliveryArrived({ bookingId: deliveryArrivedMatch[1], driverUid: uid, now: now.toISOString() }) };
  }

  const deliveryConfirmMatch = url.pathname.match(new RegExp('^/api/bookings/([A-Za-z0-9_-]{1,128})/delivery/confirm
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    return { application: await repo.getLatestDriverApplication(uid), driverApproved: profile.driverApproved === true };
  }

  if (url.pathname === '/api/driver/application' && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    if (profile.driverApproved === true) fail(409, 'तुमचे Driver खाते आधीच मंजूर आहे.');
    const application = validateApplication(body, profile, claims);
    const created = await repo.createDriverApplication({
      applicationId: crypto.randomUUID(), ownerUid: uid, application, now: now.toISOString()
    });
    return { application: created };
  }


  if (url.pathname === '/api/admin/drivers' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    return { drivers: await repo.listDrivers(100) };
  }

  if (url.pathname === '/api/admin/driver-applications' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const status = url.searchParams.get('status') || 'pending';
    if (!['pending', 'approved', 'rejected', 'all'].includes(status)) fail(400, 'अर्जाची स्थिती योग्य नाही.');
    return { applications: await repo.listDriverApplications(status === 'all' ? null : status, 100) };
  }

  const reviewMatch = url.pathname.match(new RegExp('^/api/admin/driver-applications/([A-Za-z0-9_-]{1,128})/review$'));
  if (reviewMatch && method === 'POST') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const decision = body?.decision;
    if (!['approved', 'rejected'].includes(decision)) fail(400, 'Approve किंवा Reject निवडा.');
    const reason = cleanString(body?.reason || '', 500, 'Reject कारण');
    const result = await repo.reviewDriverApplication({
      applicationId: reviewMatch[1], reviewerUid: uid, decision, reason, now: now.toISOString()
    });
    return result;
  }

  if (url.pathname === '/api/driver/availability' && method === 'PATCH') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'Admin मंजुरीनंतरच Online होता येईल.');
    if (typeof body?.isOnline !== 'boolean') fail(400, 'Online किंवा Offline स्थिती निवडा.');
    return repo.setDriverAvailability(uid, body.isOnline, now.toISOString());
  }

  if (url.pathname === '/api/bookings/available' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true || profile.isOnline !== true) fail(403, 'मंजूर आणि Online Driver असणे आवश्यक आहे.');
    return { bookings: await repo.listAvailableBookings(uid, 100) };
  }

  if (url.pathname === '/api/bookings/assigned' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { bookings: await repo.listAssignedBookings(uid, 100) };
  }

  const bookingAction = url.pathname.match(new RegExp('^/api/bookings/([A-Za-z0-9_-]{1,128})/(accept|start-request|start-decision|start|status)$'));
  if (bookingAction && (method === 'POST' || method === 'PATCH')) {
    const [, bookingId, action] = bookingAction;
    if (action === 'start-decision') {
      const result = await repo.decideStartRequest({
        bookingId, customerUid: uid, requestId: cleanString(body?.requestId, 64, 'Start Request ID', true),
        decision: body?.decision, now: now.toISOString()
      });
      return { booking: result };
    }
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    if (action === 'accept') {
      if (profile.isOnline !== true) fail(403, 'बुकिंग स्वीकारण्यासाठी Online व्हा.');
      return { booking: await repo.acceptBooking({ bookingId, driverUid: uid, driverEmail: claims.email || '', now: now.toISOString() }) };
    }
    if (action === 'start-request') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'start') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'status') {
      if (body?.status !== 'completed') fail(400, 'फक्त Trip Complete स्थिती परवानगी आहे.');
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action: 'complete', now: now.toISOString() }) };
    }
  }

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
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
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
));
  if (deliveryConfirmMatch && method === 'POST') {
    return { booking: await repo.confirmGoodsDelivery({ bookingId: deliveryConfirmMatch[1], customerUid: uid, now: now.toISOString() }) };
  }

  if (url.pathname === '/api/driver/application' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    return { application: await repo.getLatestDriverApplication(uid), driverApproved: profile.driverApproved === true };
  }

  if (url.pathname === '/api/driver/application' && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
    if (profile.driverApproved === true) fail(409, 'तुमचे Driver खाते आधीच मंजूर आहे.');
    const application = validateApplication(body, profile, claims);
    const created = await repo.createDriverApplication({
      applicationId: crypto.randomUUID(), ownerUid: uid, application, now: now.toISOString()
    });
    return { application: created };
  }


  if (url.pathname === '/api/admin/drivers' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    return { drivers: await repo.listDrivers(100) };
  }

  if (url.pathname === '/api/admin/driver-applications' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const status = url.searchParams.get('status') || 'pending';
    if (!['pending', 'approved', 'rejected', 'all'].includes(status)) fail(400, 'अर्जाची स्थिती योग्य नाही.');
    return { applications: await repo.listDriverApplications(status === 'all' ? null : status, 100) };
  }

  const reviewMatch = url.pathname.match(new RegExp('^/api/admin/driver-applications/([A-Za-z0-9_-]{1,128})/review$'));
  if (reviewMatch && method === 'POST') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const decision = body?.decision;
    if (!['approved', 'rejected'].includes(decision)) fail(400, 'Approve किंवा Reject निवडा.');
    const reason = cleanString(body?.reason || '', 500, 'Reject कारण');
    const result = await repo.reviewDriverApplication({
      applicationId: reviewMatch[1], reviewerUid: uid, decision, reason, now: now.toISOString()
    });
    return result;
  }

  if (url.pathname === '/api/driver/availability' && method === 'PATCH') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'Admin मंजुरीनंतरच Online होता येईल.');
    if (typeof body?.isOnline !== 'boolean') fail(400, 'Online किंवा Offline स्थिती निवडा.');
    return repo.setDriverAvailability(uid, body.isOnline, now.toISOString());
  }

  if (url.pathname === '/api/bookings/available' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true || profile.isOnline !== true) fail(403, 'मंजूर आणि Online Driver असणे आवश्यक आहे.');
    return { bookings: await repo.listAvailableBookings(uid, 100) };
  }

  if (url.pathname === '/api/bookings/assigned' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { bookings: await repo.listAssignedBookings(uid, 100) };
  }

  const bookingAction = url.pathname.match(new RegExp('^/api/bookings/([A-Za-z0-9_-]{1,128})/(accept|start-request|start-decision|start|status)$'));
  if (bookingAction && (method === 'POST' || method === 'PATCH')) {
    const [, bookingId, action] = bookingAction;
    if (action === 'start-decision') {
      const result = await repo.decideStartRequest({
        bookingId, customerUid: uid, requestId: cleanString(body?.requestId, 64, 'Start Request ID', true),
        decision: body?.decision, now: now.toISOString()
      });
      return { booking: result };
    }
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    if (action === 'accept') {
      if (profile.isOnline !== true) fail(403, 'बुकिंग स्वीकारण्यासाठी Online व्हा.');
      return { booking: await repo.acceptBooking({ bookingId, driverUid: uid, driverEmail: claims.email || '', now: now.toISOString() }) };
    }
    if (action === 'start-request') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'start') {
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action, now: now.toISOString() }) };
    }
    if (action === 'status') {
      if (body?.status !== 'completed') fail(400, 'फक्त Trip Complete स्थिती परवानगी आहे.');
      return { booking: await repo.updateAssignedBooking({ bookingId, driverUid: uid, action: 'complete', now: now.toISOString() }) };
    }
  }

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
    const profile = await requireProfileRole(repo, uid, ['customer', 'driver']);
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

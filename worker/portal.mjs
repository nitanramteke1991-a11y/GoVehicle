import { createRepository } from './db/repository.mjs';
import { verifyOsrmRoute } from './routing/osrm.mjs';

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

function validateRideOffer(input, profile, now) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'प्रवास तपशील आवश्यक आहेत.');
  const origin = cleanString(input.origin, 200, 'सुरुवातीचे ठिकाण', true);
  const destination = cleanString(input.destination, 200, 'अंतिम ठिकाण', true);
  const stops = Array.isArray(input.stops) ? input.stops.slice(0, 20).map(x => cleanString(x, 200, 'मधले ठिकाण', true)) : [];
  const route = [origin, ...stops, destination];
  if (new Set(route.map(x => x.toLocaleLowerCase())).size !== route.length) fail(400, 'मार्गात एकच ठिकाण पुन्हा देऊ नका.');
  const totalSeats = Number(input.totalSeats), farePerSeat = Number(input.farePerSeat);
  if (!Number.isInteger(totalSeats) || totalSeats < 1 || totalSeats > 50) fail(400, 'एकूण सीट्स 1 ते 50 दरम्यान असाव्यात.');
  if (!Number.isFinite(farePerSeat) || farePerSeat < 1 || farePerSeat > 100000) fail(400, 'प्रति सीट भाडे योग्य भरा.');
  const date = cleanString(input.date, 10, 'प्रवास तारीख', true);
  const time = cleanString(input.time, 5, 'प्रवास वेळ', true);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail(400, 'प्रवासाची तारीख व वेळ योग्य भरा.');
  const calendarDate = new Date(date + 'T00:00:00.000Z');
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== date) fail(400, 'प्रवासाची तारीख अवैध आहे.');
  const departure = new Date(date + 'T' + time + ':00+05:30');
  if (!Number.isFinite(departure.getTime()) || departure.getTime() <= now.getTime()) fail(400, 'प्रवासाची वेळ भविष्यात असावी.');
  if (!profile.name || !profile.registration || !profile.vehicleType) fail(400, 'Driver चे मंजूर वाहन तपशील अपूर्ण आहेत.');
  return {
    driverId: profile.uid, driverName: profile.name, vehicleType: profile.vehicleType, registration: profile.registration,
    origin, destination, stops, route, totalSeats, availableSeats: totalSeats, reservedSeats: 0,
    farePerSeat: Math.round(farePerSeat), date, time, departureAt: departure.toISOString(), status: 'open'
  };
}

function validateReportRange(url) {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (from == null && to == null) return null;
  const valid = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00.000Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!valid(from) || !valid(to) || from > to) fail(400, 'रिपोर्टसाठी तारीख योग्य निवडा.');
  const startMs = Date.parse(from + 'T00:00:00+05:30');
  const endMs = Date.parse(to + 'T00:00:00+05:30') + 86400000;
  if (endMs - startMs > 3660 * 86400000) fail(400, 'एका रिपोर्टमध्ये जास्तीत जास्त 10 वर्षांचा कालावधी निवडा.');
  return { from, to, startAt: new Date(startMs).toISOString(), endBefore: new Date(endMs).toISOString() };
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

export async function handlePortalRequest({ request, url, env, claims, db, body, now = new Date(), routeFetcher = fetch }) {
  const repo = createRepository(db);
  const uid = claims.sub;
  const method = request.method;


  if (url.pathname === '/api/driver/ride-offers' && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true || profile.isOnline !== true) fail(403, 'मंजूर आणि Online Driver खाते आवश्यक आहे.');
    const offer = validateRideOffer(body, { ...profile, uid }, now);
    return { offer: await repo.createRideOffer({ offerId: crypto.randomUUID(), driverUid: uid, offer, now: now.toISOString() }) };
  }

  if (url.pathname === '/api/driver/ride-offers' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { offers: await repo.listDriverRideOffers(uid, 100) };
  }

  if (url.pathname === '/api/ride-offers' && method === 'GET') {
    const pickup = cleanString(url.searchParams.get('pickup') || '', 200, 'Pickup', true);
    const drop = cleanString(url.searchParams.get('drop') || '', 200, 'Destination', true);
    const seats = Number(url.searchParams.get('seats') || 1);
    if (!Number.isInteger(seats) || seats < 1 || seats > 50 || pickup.toLowerCase() === drop.toLowerCase()) fail(400, 'Pickup, Destination किंवा सीट संख्या योग्य नाही.');
    const all = await repo.listRideOffers(100);
    const offers = all.filter(offer => {
      const route = Array.isArray(offer.route) ? offer.route : [offer.origin, ...(offer.stops || []), offer.destination];
      const from = route.findIndex(x => String(x).toLowerCase() === pickup.toLowerCase());
      const to = route.findIndex(x => String(x).toLowerCase() === drop.toLowerCase());
      return offer.status === 'open' && Number(offer.availableSeats) >= seats && from >= 0 && to > from && new Date(offer.departureAt).getTime() > now.getTime();
    });
    return { offers };
  }

  const seatBookingMatch = url.pathname.match(/^\/api\/ride-offers\/([A-Za-z0-9_-]{1,128})\/seat-bookings$/);
  if (seatBookingMatch && method === 'POST') {
    const profile = await repo.getUserProfile(uid);
    if (!profile) fail(404, 'वापरकर्ता प्रोफाइल उपलब्ध नाही.');
    const offer = await repo.getRideOffer(seatBookingMatch[1]);
    if (!offer || offer.status !== 'open') fail(404, 'हा प्रवास उपलब्ध नाही.');
    if (offer.driverUid === uid) fail(403, 'स्वतःच्या प्रकाशित प्रवासासाठी सीट बुक करता येणार नाही.');
    const seatCount = Number(body?.seatCount);
    if (!Number.isInteger(seatCount) || seatCount < 1 || seatCount > 50) fail(400, 'सीट संख्या 1 ते 50 दरम्यान असावी.');
    const pickup = cleanString(body?.pickup, 200, 'Pickup', true);
    const drop = cleanString(body?.drop, 200, 'Destination', true);
    const route = Array.isArray(offer.route) ? offer.route : [offer.origin, ...(offer.stops || []), offer.destination];
    const from = route.findIndex(x => String(x).toLowerCase() === pickup.toLowerCase());
    const to = route.findIndex(x => String(x).toLowerCase() === drop.toLowerCase());
    if (from < 0 || to <= from) fail(400, 'Pickup आणि Destination चालकाच्या मार्गावर योग्य क्रमाने निवडा.');
    if (new Date(offer.departureAt).getTime() <= now.getTime()) fail(409, 'या प्रवासाची वेळ निघून गेली आहे.');
    if (Number(offer.availableSeats) < seatCount) fail(409, 'आवश्यक सीट्स उपलब्ध नाहीत.');
    const booking = { customerName: cleanString(profile.name || claims.name || '', 100, 'ग्राहक नाव'),
      customerEmail: cleanString(claims.email || '', 254, 'Email'), driverId: offer.driverUid,
      pickup, drop, seatCount, farePerSeat: Number(offer.farePerSeat),
      totalFare: Math.round(Number(offer.farePerSeat) * seatCount) };
    return { booking: await repo.createSeatBooking({ bookingId: crypto.randomUUID(), offerId: offer.id,
      customerUid: uid, driverUid: offer.driverUid, booking, seatCount, now: now.toISOString() }) };
  }

  if (url.pathname === '/api/seat-bookings/mine' && method === 'GET') {
    return { bookings: await repo.listSeatBookings({ field: 'customer', uid, limit: 100 }) };
  }

  if (url.pathname === '/api/driver/seat-bookings' && method === 'GET') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { bookings: await repo.listSeatBookings({ field: 'driver', uid, limit: 100 }) };
  }

  const acceptSeatMatch = url.pathname.match(/^\/api\/driver\/seat-bookings\/([A-Za-z0-9_-]{1,128})\/accept$/);
  if (acceptSeatMatch && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { booking: await repo.acceptSeatBooking({ bookingId: acceptSeatMatch[1], driverUid: uid, now: now.toISOString() }) };
  }

  if (url.pathname === '/api/admin/ride-share' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    return repo.listAdminRideShare(100);
  }

  if (url.pathname === '/api/sos' && method === 'POST') {
    const profile = await repo.getUserProfile(uid);
    if (!profile) fail(404, 'वापरकर्ता प्रोफाइल उपलब्ध नाही.');
    const contactName = cleanString(profile.emergencyContactName || '', 100, 'Emergency Contact नाव', true);
    const contactPhone = cleanString(profile.emergencyContactPhone || '', 10, 'Emergency Contact मोबाईल', true);
    if (!/^[0-9]{10}$/.test(contactPhone)) fail(400, 'Emergency Contact चा 10 अंकी नंबर सेव्ह करा.');
    let location = null;
    if (body?.location != null) {
      const lat = Number(body.location.lat), lng = Number(body.location.lng);
      const accuracyMeters = body.location.accuracyMeters == null ? null : Number(body.location.accuracyMeters);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180 ||
          (accuracyMeters !== null && (!Number.isFinite(accuracyMeters) || accuracyMeters < 0 || accuracyMeters > 10000))) fail(400, 'GPS coordinates योग्य नाहीत.');
      location = { lat, lng, accuracyMeters };
    }
    const alert = await repo.createSosAlert({
      alertId: crypto.randomUUID(), ownerUid: uid,
      userRole: profile.role === 'driver' ? 'driver' : 'customer',
      accountName: cleanString(profile.name || claims.name || '', 100, 'नाव'),
      accountEmail: cleanString(claims.email || '', 254, 'Email'),
      contactName, contactPhone, location, now: now.toISOString()
    });
    return alert;
  }

  if (url.pathname === '/api/admin/sos-alerts' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    return { alerts: await repo.listSosAlerts(50) };
  }

  const sosStatusMatch = url.pathname.match(/^\/api\/admin\/sos-alerts\/([A-Za-z0-9_-]{1,128})\/status$/);
  if (sosStatusMatch && method === 'PATCH') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const status = body?.status;
    if (!['acknowledged', 'resolved'].includes(status)) fail(400, 'SOS स्थिती योग्य निवडा.');
    return repo.updateSosAlertStatus({ alertId: sosStatusMatch[1], status, now: now.toISOString() });
  }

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
      ...vehicle, details: { makeModel: vehicle.makeModel, bodyType: vehicle.bodyType }, now: now.toISOString() });
    return { vehicle: created };
  }

  const goodsAvailabilityMatch = url.pathname.match(/^\/api\/driver\/goods-vehicles\/([A-Za-z0-9_-]{1,128})\/availability$/);
  if (goodsAvailabilityMatch && method === 'PATCH') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true || profile.isOnline !== true) fail(403, 'मंजूर आणि Online Driver खाते आवश्यक आहे.');
    const availability = body?.availability;
    if (!['online', 'offline'].includes(availability)) fail(400, 'उपलब्धता Online किंवा Offline निवडा.');
    return { vehicle: await repo.setOwnerGoodsVehicleAvailability({ vehicleId: goodsAvailabilityMatch[1], ownerUid: uid, availability, now: now.toISOString() }) };
  }

  const ownerVehicleMatch = url.pathname.match(/^\/api\/driver\/goods-vehicles\/([A-Za-z0-9_-]{1,128})$/);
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

  const goodsReviewMatch = url.pathname.match(/^\/api\/admin\/goods-vehicles\/([A-Za-z0-9_-]{1,128})\/review$/);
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
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
        (accuracyM !== null && (!Number.isFinite(accuracyM) || accuracyM < 0 || accuracyM > 10000))) fail(400, 'GPS coordinates किंवा accuracy योग्य नाही.');
    return repo.recordDriverLocation({ bookingId, driverUid: uid, latitude, longitude, accuracyM, now: now.toISOString() });
  }

  const bookingLocationMatch = url.pathname.match(/^\/api\/bookings\/([A-Za-z0-9_-]{1,128})\/location$/);
  if (bookingLocationMatch && method === 'GET') {
    const location = await repo.getCustomerTripLocation({ bookingId: bookingLocationMatch[1], customerUid: uid });
    if (!location) fail(404, 'या बुकिंगचे Live Location सध्या उपलब्ध नाही.');
    return { location };
  }

  const deliveryArrivedMatch = url.pathname.match(/^\/api\/bookings\/([A-Za-z0-9_-]{1,128})\/delivery\/arrived$/);
  if (deliveryArrivedMatch && method === 'POST') {
    const profile = await requireProfileRole(repo, uid, ['driver']);
    if (profile.driverApproved !== true) fail(403, 'मंजूर Driver खाते आवश्यक आहे.');
    return { booking: await repo.markGoodsDeliveryArrived({ bookingId: deliveryArrivedMatch[1], driverUid: uid, now: now.toISOString() }) };
  }

  const deliveryConfirmMatch = url.pathname.match(/^\/api\/bookings\/([A-Za-z0-9_-]{1,128})\/delivery\/confirm$/);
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
    for (const key of ['registration', 'vehicleType', 'capacity', 'emergencyContactName']) {
      if (Object.hasOwn(input, key)) patch[key] = cleanString(input[key], key === 'registration' ? 20 : 100, key);
    }
    if (Object.hasOwn(input, 'emergencyContactPhone')) patch.emergencyContactPhone = cleanString(input.emergencyContactPhone, 10, 'Emergency Contact मोबाईल');
    const emergencyName = Object.hasOwn(patch, 'emergencyContactName') ? patch.emergencyContactName : String(current.emergencyContactName || '');
    const emergencyPhone = Object.hasOwn(patch, 'emergencyContactPhone') ? patch.emergencyContactPhone : String(current.emergencyContactPhone || '');
    if ((emergencyName || emergencyPhone) && (emergencyName.length < 2 || !/^[0-9]{10}$/.test(emergencyPhone))) {
      fail(400, 'Emergency Contact नाव आणि 10 अंकी मोबाईल नंबर दोन्ही योग्य भरा.');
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

  const verifyRouteMatch = url.pathname.match(new RegExp('^/api/bookings/([A-Za-z0-9_-]{1,128})/verify-route$'));
  if (verifyRouteMatch && method === 'POST') {
    const bookingId = verifyRouteMatch[1];
    const existing = await repo.getCustomerBooking(bookingId, uid);
    if (!existing) fail(404, 'बुकिंग सापडली नाही.');
    if (existing.status !== 'pending' || !['unpaid', 'failed'].includes(existing.payment_status)) {
      fail(409, 'या बुकिंगसाठी मार्ग पडताळणी करता येणार नाही.');
    }
    if (existing.booking.tripPlan === 'multi_city') {
      fail(422, 'Multi-city मार्ग पडताळणीसाठी प्रत्येक मधल्या थांब्याचे नकाशा coordinates आवश्यक आहेत.');
    }
    const route = await verifyOsrmRoute({
      pickupCoords: existing.booking.pickupCoords,
      dropCoords: existing.booking.dropCoords,
      baseUrl: env.ROUTING_BASE_URL,
      fetcher: routeFetcher
    });
    const booking = await repo.saveVerifiedBookingRoute({
      bookingId, customerUid: uid, distanceKm: route.distanceKm,
      durationSeconds: route.durationSeconds, provider: route.provider,
      now: now.toISOString()
    });
    return { bookingId, route, booking };
  }

  if (url.pathname === '/api/bookings/mine' && method === 'GET') {
    const bookings = await repo.listCustomerBookings(uid);
    return { bookings };
  }

  if (url.pathname === '/api/admin/reports' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const range = validateReportRange(url);
    return {
      summary: await repo.getAdminReports(range),
      generatedAt: now.toISOString(),
      scope: range ? 'date_range' : 'all_time',
      range: range ? { from: range.from, to: range.to, timezone: 'Asia/Kolkata' } : null
    };
  }

  if (url.pathname === '/api/admin/bookings' && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    return { bookings: await repo.listAdminBookings(100) };
  }

  const adminBookingDetailMatch = url.pathname.match(/^\/api\/admin\/bookings\/([A-Za-z0-9_-]{1,128})$/);
  if (adminBookingDetailMatch && method === 'GET') {
    if (claims.admin !== true) fail(403, 'Admin custom claim आवश्यक आहे.');
    const detail = await repo.getAdminBookingDetails(adminBookingDetailMatch[1]);
    if (!detail) fail(404, 'बुकिंग सापडली नाही.');
    return detail;
  }

  fail(404, 'API मार्ग सापडला नाही.');
}

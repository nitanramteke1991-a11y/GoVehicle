(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GoVehicleBookingModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SERVICES = ['ride', 'goods'];
  const TRIP_TYPES = ['local', 'outstation'];
  const BOOKING_MODES = ['now', 'scheduled'];
  const TRIP_PLANS = ['one_way', 'round_trip', 'multi_city'];

  function localDateTime(date, time) {
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(date || '')) || !/^\\d{2}:\\d{2}$/.test(String(time || ''))) throw new Error('बुकिंगची तारीख आणि वेळ योग्य भरा.');
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minute] = time.split(':').map(Number);
    const result = new Date(year, month - 1, day, hour, minute, 0, 0);
    if (result.getFullYear() !== year || result.getMonth() !== month - 1 || result.getDate() !== day || result.getHours() !== hour || result.getMinutes() !== minute) throw new Error('बुकिंगची तारीख किंवा वेळ अवैध आहे.');
    return result;
  }
  function getBookingServiceType(booking) {
    const value = booking && (booking.serviceType || booking.service);
    return value === 'goods' ? 'goods' : value === 'ride' || !value ? 'ride' : value;
  }
  function getBookingDisplayDetails(booking) {
    const item = booking || {}, serviceType = getBookingServiceType(item);
    if (!SERVICES.includes(serviceType)) throw new Error('असमर्थित सेवा प्रकार.');
    const tripType = item.tripType || 'local', bookingMode = item.bookingMode || 'now', tripPlan = item.tripPlan || 'one_way';
    if (!TRIP_TYPES.includes(tripType) || !BOOKING_MODES.includes(bookingMode) || !TRIP_PLANS.includes(tripPlan)) throw new Error('बुकिंगचा प्रकार वाचता येत नाही.');
    return { serviceType, tripType, bookingMode, tripPlan, scheduleAt: item.scheduleAt || null, stops: Array.isArray(item.stops) ? item.stops : [] };
  }
  function buildBookingPayload(input, now) {
    const data = input || {}, serviceType = data.serviceType || data.service || 'ride';
    const tripType = data.tripType || 'local', bookingMode = data.bookingMode || 'now', tripPlan = data.tripPlan || 'one_way';
    if (!SERVICES.includes(serviceType)) throw new Error('अवैध service प्रकार निवडला आहे.');
    if (!TRIP_TYPES.includes(tripType)) throw new Error('अवैध trip प्रकार निवडला आहे.');
    if (!BOOKING_MODES.includes(bookingMode)) throw new Error('अवैध booking प्रकार निवडला आहे.');
    if (!TRIP_PLANS.includes(tripPlan)) throw new Error('अवैध trip plan निवडला आहे.');
    const pickup = String(data.pickup || '').trim(), drop = String(data.drop || '').trim();
    if (!pickup) throw new Error('Pickup ठिकाण आवश्यक आहे.');
    if (!drop) throw new Error('Destination ठिकाण आवश्यक आहे.');
    const current = now instanceof Date ? now : new Date(), date = String(data.date || '').trim(), time = String(data.time || '').trim();
    let scheduleAt = null;
    if (bookingMode === 'scheduled') {
      scheduleAt = localDateTime(date, time);
      if (scheduleAt.getTime() <= current.getTime()) throw new Error('Scheduled बुकिंगची वेळ भविष्यात असणे आवश्यक आहे.');
    }
    const stops = Array.isArray(data.stops) ? data.stops.map(x => String(x || '').trim()).filter(Boolean) : [];
    if (tripType === 'local' && tripPlan !== 'one_way') throw new Error('Round Trip आणि Multi-city साठी Outstation निवडा.');
    if (tripPlan === 'round_trip' && tripType === 'outstation') {
      if (!data.returnDate) throw new Error('Round Trip साठी परतीची तारीख आवश्यक आहे.');
      const returnAt = localDateTime(String(data.returnDate), '00:00'), departureAt = date && time ? localDateTime(date, time) : current;
      if (returnAt.getTime() <= new Date(departureAt.getFullYear(), departureAt.getMonth(), departureAt.getDate()).getTime()) throw new Error('परतीची तारीख प्रवासाच्या तारखेनंतर असणे आवश्यक आहे.');
    }
    if (tripPlan === 'multi_city' && tripType === 'outstation' && stops.length === 0) throw new Error('Multi-city साठी किमान एक मधले ठिकाण भरा.');
    const goods = data.goodsDetails || {};
    const goodsDetails = serviceType === 'goods' ? {
      category: String(goods.category || '').trim(), weight: String(goods.weight || data.quantity || '').trim(),
      dimensions: String(goods.dimensions || '').trim(), loadingHelp: goods.loadingHelp === true, unloadingHelp: goods.unloadingHelp === true
    } : null;
    if (serviceType === 'goods' && !goodsDetails.category) throw new Error('मालाचा प्रकार निवडा.');
    if (serviceType === 'goods' && !goodsDetails.weight) throw new Error('मालाचे वजन / प्रमाण भरा.');
    const effectiveDate = date || current.getFullYear() + '-' + String(current.getMonth() + 1).padStart(2, '0') + '-' + String(current.getDate()).padStart(2, '0');
    const effectiveTime = time || String(current.getHours()).padStart(2, '0') + ':' + String(current.getMinutes()).padStart(2, '0');
    const returnAt = tripPlan === 'round_trip' && tripType === 'outstation' ? localDateTime(String(data.returnDate), '00:00') : null;
    return { service: serviceType, serviceType, tripType, bookingMode, scheduleAt, tripPlan, returnAt, stops: tripPlan === 'multi_city' ? stops : [],
      pickup, drop, date: effectiveDate, time: effectiveTime, vehicle: String(data.vehicle || '').trim(),
      quantity: String(data.quantity || '').trim(), goodsDetails };
  }
  return { buildBookingPayload, getBookingServiceType, getBookingDisplayDetails };
});
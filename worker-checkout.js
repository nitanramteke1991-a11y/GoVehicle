(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GoVehicleWorkerCheckout = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  async function prepareWorkerCheckout({ api, booking, routeInfo }) {
    if (!booking || typeof booking !== "object" ||
        !routeInfo || !routeInfo.pickupCoords || !routeInfo.dropCoords ||
        !Number.isFinite(Number(routeInfo.distanceKm)) || Number(routeInfo.distanceKm) <= 0) {
      throw new Error("बुकिंगपूर्वी Pickup, Destination आणि नकाशावरील मार्ग तपासा.");
    }
    if (!api || typeof api.createBooking !== "function" ||
        typeof api.verifyBookingRoute !== "function" ||
        typeof api.createPaymentOrder !== "function") {
      throw new Error("Worker checkout API उपलब्ध नाही.");
    }
    if (booking.tripPlan === "multi_city") {
      throw new Error("Multi-city पेमेंट पुढील टप्प्यात सुरू होईल. सध्या One Way किंवा Round Trip निवडा.");
    }
    const created = await api.createBooking({
      ...booking,
      pickupCoords: routeInfo.pickupCoords,
      dropCoords: routeInfo.dropCoords,
      distanceKm: Number(routeInfo.distanceKm),
      estimatedDurationMin: Number(routeInfo.durationMin || 0),
      estimatedFare: Number(routeInfo.estimatedFare || 0),
      fareSettingsVersion: Number.isSafeInteger(routeInfo.fareQuote?.settingsVersion)
        ? routeInfo.fareQuote.settingsVersion : null
    });
    const bookingId = created && created.bookingId;
    if (typeof bookingId !== "string" || !bookingId) {
      throw new Error("सर्व्हरने बुकिंग क्रमांक दिला नाही.");
    }
    const verification = await api.verifyBookingRoute(bookingId);
    const distanceKm = Number(verification?.route?.distanceKm);
    if (!Number.isFinite(distanceKm) || distanceKm <= 0 ||
        verification?.booking?.route_distance_verified !== 1) {
      throw new Error("सर्व्हरकडून रूट पडताळणी पूर्ण झाली नाही. पेमेंट सुरू केलेले नाही.");
    }
    const order = await api.createPaymentOrder(bookingId);
    if (!order || !order.orderId || !order.keyId ||
        !Number.isSafeInteger(order.amount) || order.amount <= 0 || order.currency !== "INR") {
      throw new Error("सर्व्हरकडून वैध पेमेंट ऑर्डर मिळाली नाही.");
    }
    return { bookingId, booking: verification.booking, route: verification.route, order };
  }
  return { prepareWorkerCheckout };
});

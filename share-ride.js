(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GoVehicleShareRide = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  function clean(value) { return String(value || "").trim(); }
  function positiveInt(value, label) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error(label + " 1 ते 50 दरम्यान पूर्णांक असणे आवश्यक आहे.");
    return n;
  }
  function buildOffer(input, driver, now) {
    const x = input || {}, d = driver || {};
    const origin = clean(x.origin), destination = clean(x.destination);
    if (!origin || !destination || origin.toLowerCase() === destination.toLowerCase()) throw new Error("सुरुवातीचे आणि अंतिम ठिकाण वेगळे भरा.");
    const stops = Array.isArray(x.stops) ? x.stops.map(clean).filter(Boolean) : clean(x.stops).split(/\r?\n/).map(clean).filter(Boolean);
    const totalSeats = positiveInt(x.totalSeats, "एकूण सीट्स");
    const farePerSeat = Number(x.farePerSeat);
    if (!Number.isFinite(farePerSeat) || farePerSeat < 1 || farePerSeat > 100000) throw new Error("प्रति सीट भाडे योग्य भरा.");
    const date = clean(x.date), time = clean(x.time);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("प्रवासाची तारीख आणि वेळ भरा.");
    const departure = new Date(date + "T" + time + ":00");
    if (!Number.isFinite(departure.getTime()) || departure.getTime() <= (now instanceof Date ? now : new Date()).getTime()) throw new Error("प्रवासाची तारीख व वेळ भविष्यात असावी.");
    if (!clean(d.name) || !clean(d.registration) || !clean(d.vehicleType)) throw new Error("वाहनमालकाचे मंजूर वाहन तपशील अपूर्ण आहेत.");
    const route = [origin, ...stops, destination];
    if (new Set(route.map(v => v.toLocaleLowerCase())).size !== route.length) throw new Error("मार्गात एकच ठिकाण पुन्हा देऊ नका.");
    return { driverId: clean(d.uid), driverName: clean(d.name), vehicleType: clean(d.vehicleType), registration: clean(d.registration),
      origin, destination, stops, route, totalSeats, availableSeats: totalSeats, reservedSeats: 0,
      farePerSeat: Math.round(farePerSeat), date, time, departureAt: departure, status: "open" };
  }
  function buildSeatBooking(input, customer, offer, now) {
    const x = input || {}, c = customer || {}, o = offer || {};
    const seatCount = positiveInt(x.seatCount, "सीट संख्या");
    if (!clean(c.uid)) throw new Error("ग्राहकाने लॉगिन करणे आवश्यक आहे.");
    if (o.status !== "open") throw new Error("हा प्रवास सध्या उपलब्ध नाही.");
    if (Number(o.availableSeats) < seatCount) throw new Error("इतक्या सीट्स उपलब्ध नाहीत.");
    const route = Array.isArray(o.route) ? o.route : [o.origin, ...(o.stops || []), o.destination];
    const pickup = clean(x.pickup), drop = clean(x.drop);
    const from = route.findIndex(v => clean(v).toLocaleLowerCase() === pickup.toLocaleLowerCase());
    const to = route.findIndex(v => clean(v).toLocaleLowerCase() === drop.toLocaleLowerCase());
    if (from < 0 || to <= from) throw new Error("Pickup आणि Destination हे चालकाच्या मार्गावर योग्य क्रमाने निवडा.");
    const departure = o.departureAt && o.departureAt.toDate ? o.departureAt.toDate() : new Date(o.departureAt || (o.date + "T" + o.time + ":00"));
    if (!Number.isFinite(departure.getTime()) || departure.getTime() <= (now instanceof Date ? now : new Date()).getTime()) throw new Error("हा प्रवास सुरू होण्याची वेळ निघून गेली आहे.");
    return { offerId: clean(x.offerId), customerId: clean(c.uid), customerName: clean(c.name), customerEmail: clean(c.email),
      driverId: clean(o.driverId), pickup, drop, seatCount, farePerSeat: Number(o.farePerSeat),
      totalFare: Math.round(Number(o.farePerSeat) * seatCount), status: "pending" };
  }
  async function reserveSeats(db, firestore, offerId, booking, bookingId) {
    const offerRef = db.collection("rideOffers").doc(offerId);
    const bookingRef = db.collection("seatBookings").doc(bookingId);
    await db.runTransaction(async tx => {
      const snap = await tx.get(offerRef);
      if (!snap.exists) throw new Error("हा प्रवास उपलब्ध नाही.");
      const offer = snap.data();
      if (offer.status !== "open" || Number(offer.availableSeats) < booking.seatCount) throw new Error("आवश्यक तेवढ्या सीट्स आता उपलब्ध नाहीत.");
      const next = Number(offer.availableSeats) - booking.seatCount;
      tx.update(offerRef, { availableSeats: next, reservedSeats: Number(offer.reservedSeats || 0) + booking.seatCount,
        status: next === 0 ? "full" : "open", lastSeatBookingId: bookingId, updatedAt: firestore.FieldValue.serverTimestamp() });
      tx.set(bookingRef, { ...booking, createdAt: firestore.FieldValue.serverTimestamp() });
    });
    return bookingId;
  }
  return { buildOffer, buildSeatBooking, reserveSeats, positiveInt };
});

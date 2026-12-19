// Authenticated GoVehicle Worker API client. Safe to load before the API is deployed.
(function (root) {
  "use strict";
  function createClient({ auth, config, fetchImpl }) {
    const fetcher = fetchImpl || root.fetch.bind(root);
    const settings = config || root.GV_WORKER_API_CONFIG || {};
    const baseUrl = String(settings.baseUrl || "").trim().replace(/\/+$/, "");
    const enabled = settings.enabled === true && /^https:\/\//i.test(baseUrl);
    async function request(path, options = {}) {
      if (!enabled) throw new Error("GoVehicle Worker API अजून कॉन्फिगर किंवा सक्रिय केलेला नाही.");
      const currentUser = auth && auth.currentUser;
      if (!currentUser) throw new Error("Google Login आवश्यक आहे.");
      const token = await currentUser.getIdToken();
      const method = options.method || "GET";
      const headers = { Accept: "application/json", Authorization: "Bearer " + token };
      const init = { method, headers };
      if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(options.body);
      }
      const response = await fetcher(baseUrl + path, init);
      let data = {};
      try { data = await response.json(); } catch (_) { data = {}; }
      if (!response.ok) {
        const error = new Error(data.error || data.message || ("Worker API error " + response.status));
        error.status = response.status;
        throw error;
      }
      return data;
    }
    return Object.freeze({
      isEnabled: () => enabled,
      request,
      getProfile: () => request("/api/profile"),
      updateProfile: body => request("/api/profile", { method: "PATCH", body }),
      getFareSettings: () => request("/api/fare-settings"),
      saveFareSettings: body => request("/api/admin/fare-settings", { method: "PUT", body }),
      createBooking: body => request("/api/bookings", { method: "POST", body }),
      getMyBookings: () => request("/api/bookings/mine"),
      verifyBookingRoute: id => request("/api/bookings/" + encodeURIComponent(id) + "/verify-route", { method: "POST", body: {} }),
      createPaymentOrder: bookingId => request("/api/payments/create-order", { method: "POST", body: { bookingId } }),
      verifyPayment: body => request("/api/payments/verify-payment", { method: "POST", body }),
      getAdminBookings: () => request("/api/admin/bookings"),
       getAdminReports: range => { const query = range && range.from && range.to ? "?from=" + encodeURIComponent(range.from) + "&to=" + encodeURIComponent(range.to) : ""; return request("/api/admin/reports" + query); },
      getAdminBookingDetails: id => request("/api/admin/bookings/" + encodeURIComponent(id)),
      getDriverApplication: () => request("/api/driver/application"),
      applyAsDriver: body => request("/api/driver/application", { method: "POST", body }),
      getAdminDriverApplications: status => request("/api/admin/driver-applications" + (status ? "?status=" + encodeURIComponent(status) : "")),
      reviewDriverApplication: (id, body) => request("/api/admin/driver-applications/" + encodeURIComponent(id) + "/review", { method: "POST", body }),
      getAdminDrivers: () => request("/api/admin/drivers"),
      setDriverAvailability: isOnline => request("/api/driver/availability", { method: "PATCH", body: { isOnline } }),
      getAvailableBookings: () => request("/api/bookings/available"),
      getAssignedBookings: () => request("/api/bookings/assigned"),
      acceptBooking: id => request("/api/bookings/" + encodeURIComponent(id) + "/accept", { method: "POST", body: {} }),
      requestTripStart: id => request("/api/bookings/" + encodeURIComponent(id) + "/start-request", { method: "POST", body: {} }),
      decideTripStart: (id, requestId, decision) => request("/api/bookings/" + encodeURIComponent(id) + "/start-decision", { method: "POST", body: { requestId, decision } }),
      startTrip: id => request("/api/bookings/" + encodeURIComponent(id) + "/start", { method: "POST", body: {} }),
      completeTrip: id => request("/api/bookings/" + encodeURIComponent(id) + "/status", { method: "PATCH", body: { status: "completed" } }),
      getAvailableGoodsVehicles: query => request("/api/goods-vehicles/available" + (query ? "?" + new URLSearchParams(query).toString() : "")),
      getOwnerGoodsVehicles: () => request("/api/driver/goods-vehicles"),
      registerGoodsVehicle: body => request("/api/driver/goods-vehicles", { method: "POST", body }),
      updateGoodsVehicle: (id, body) => request("/api/driver/goods-vehicles/" + encodeURIComponent(id), { method: "PATCH", body }),
      setGoodsVehicleAvailability: (id, availability) => request("/api/driver/goods-vehicles/" + encodeURIComponent(id) + "/availability", { method: "PATCH", body: { availability } }),
      getAdminGoodsVehicles: status => request("/api/admin/goods-vehicles?status=" + encodeURIComponent(status || "pending")),
      reviewGoodsVehicle: (id, body) => request("/api/admin/goods-vehicles/" + encodeURIComponent(id) + "/review", { method: "POST", body }),
      updateDriverLocation: body => request("/api/driver/location", { method: "POST", body }),
      getTripLocation: id => request("/api/bookings/" + encodeURIComponent(id) + "/location"),
      createSosAlert: location => request("/api/sos", { method: "POST", body: { location: location || null } }),
      getAdminSosAlerts: () => request("/api/admin/sos-alerts"),
      updateSosAlertStatus: (id, status) => request("/api/admin/sos-alerts/" + encodeURIComponent(id) + "/status", { method: "PATCH", body: { status } }),
      createRideOffer: body => request("/api/driver/ride-offers", { method: "POST", body }),
      getDriverRideOffers: () => request("/api/driver/ride-offers"),
      getRideOffers: query => request("/api/ride-offers?" + new URLSearchParams(query || {}).toString()),
      createSeatBooking: (offerId, body) => request("/api/ride-offers/" + encodeURIComponent(offerId) + "/seat-bookings", { method: "POST", body }),
      getMySeatBookings: () => request("/api/seat-bookings/mine"),
      getDriverSeatBookings: () => request("/api/driver/seat-bookings"),
      acceptSeatBooking: id => request("/api/driver/seat-bookings/" + encodeURIComponent(id) + "/accept", { method: "POST", body: {} }),
      getAdminRideShare: () => request("/api/admin/ride-share"),
      markDeliveryArrived: id => request("/api/bookings/" + encodeURIComponent(id) + "/delivery/arrived", { method: "POST", body: {} }),
      confirmDelivery: id => request("/api/bookings/" + encodeURIComponent(id) + "/delivery/confirm", { method: "POST", body: {} })
    });
  }
  root.GoVehicleWorkerApi = Object.freeze({ createClient });
})(typeof window !== "undefined" ? window : globalThis);

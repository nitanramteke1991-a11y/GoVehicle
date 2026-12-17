(function (root) {
  'use strict';

  function clean(value) { return String(value == null ? '' : value).trim(); }
  function bookingTime(booking) {
    if (!booking || booking.bookingMode !== 'scheduled') return 0;
    const value = booking.scheduleAt && typeof booking.scheduleAt.toDate === 'function'
      ? booking.scheduleAt.toDate()
      : booking.scheduleAt ? new Date(booking.scheduleAt) : new Date(String(booking.date || '') + 'T' + String(booking.time || '00:00') + ':00');
    return Number.isFinite(value.getTime()) ? value.getTime() : Number.MAX_SAFE_INTEGER;
  }

  function rankDriverBookings(bookings, driver) {
    const profile = driver || {};
    if (profile.driverApproved !== true || profile.isOnline !== true || !clean(profile.vehicleType)) return [];
    const vehicle = clean(profile.vehicleType).toLocaleLowerCase();
    return (Array.isArray(bookings) ? bookings : [])
      .filter(item => item && item.status === 'pending' && clean(item.vehicle).toLocaleLowerCase() === vehicle)
      .map(item => ({ ...item, _sortTime: bookingTime(item) }))
      .sort((a, b) => a._sortTime - b._sortTime || Number(b.estimatedFare || 0) - Number(a.estimatedFare || 0))
      .map(({ _sortTime, ...item }) => ({ ...item, recommendationReason: 'तुमच्या मंजूर वाहन प्रकाराशी जुळणारी प्रलंबित बुकिंग.' }));
  }

  function buildAdminAnalytics(bookings, drivers) {
    const routeCounts = Object.create(null);
    const vehicleCounts = Object.create(null);
    const serviceCounts = Object.create(null);
    const statusCounts = Object.create(null);
    let estimatedBookingValue = 0;

    (Array.isArray(bookings) ? bookings : []).forEach(item => {
      if (!item) return;
      const pickup = clean(item.pickup), drop = clean(item.drop);
      if (pickup && drop) {
        const route = pickup + ' → ' + drop;
        routeCounts[route] = (routeCounts[route] || 0) + 1;
      }
      const vehicle = clean(item.vehicle);
      if (vehicle) vehicleCounts[vehicle] = (vehicleCounts[vehicle] || 0) + 1;
      const service = clean(item.serviceType || item.service || 'ride');
      serviceCounts[service] = (serviceCounts[service] || 0) + 1;
      const status = clean(item.status || 'unknown');
      statusCounts[status] = (statusCounts[status] || 0) + 1;
      const fare = Number(item.estimatedFare);
      if (status !== 'cancelled' && Number.isFinite(fare) && fare >= 0) estimatedBookingValue += fare;
    });

    const topRoutes = Object.keys(routeCounts)
      .map(route => ({ route, count: routeCounts[route] }))
      .sort((a, b) => b.count - a.count || a.route.localeCompare(b.route))
      .slice(0, 5);

    const onlineDrivers = (Array.isArray(drivers) ? drivers : [])
      .filter(item => item && item.driverApproved === true && item.isOnline === true).length;

    return { topRoutes, vehicleCounts, serviceCounts, statusCounts, estimatedBookingValue, onlineDrivers };
  }

  const api = { rankDriverBookings, buildAdminAnalytics };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GoVehicleSmartRecommendations = api;
})(typeof window !== 'undefined' ? window : globalThis);

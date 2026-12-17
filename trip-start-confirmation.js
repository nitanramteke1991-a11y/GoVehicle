'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GoVehicleTripStartConfirmation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const REQUEST_ID_PATTERN = /^[a-f0-9]{32}$/;

  function createStartRequestId(cryptoProvider) {
    if (!cryptoProvider || typeof cryptoProvider.getRandomValues !== 'function') {
      throw new Error('A secure random source is required to create a trip start request ID.');
    }
    const bytes = new Uint8Array(16);
    try {
      cryptoProvider.getRandomValues(bytes);
    } catch (error) {
      throw new Error('A secure random source is required to create a trip start request ID.');
    }
    return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  }

  function getTripStartViewState(booking, viewerUid, viewerRole, expectedRequestId) {
    if (!booking || booking.status !== 'accepted'
      || typeof booking.customerId !== 'string'
      || typeof booking.assignedDriverId !== 'string') return 'unavailable';

    const isDriver = viewerRole === 'driver' && viewerUid === booking.assignedDriverId;
    const isCustomer = viewerRole === 'customer' && viewerUid === booking.customerId;
    if (!isDriver && !isCustomer) return 'unavailable';

    const hasRequestId = typeof booking.startRequestId === 'string'
      && REQUEST_ID_PATTERN.test(booking.startRequestId);
    const hasAnyRequestId = Object.prototype.hasOwnProperty.call(booking, 'startRequestId');
    if (!hasRequestId) return isDriver && !hasAnyRequestId ? 'driver-can-request' : 'unavailable';
    if (booking.startRequestBy !== booking.assignedDriverId) return 'unavailable';
    if (expectedRequestId && expectedRequestId !== booking.startRequestId) return 'unavailable';

    if (booking.customerStartDecision === 'pending') {
      return isCustomer ? 'customer-pending' : 'driver-waiting';
    }
    if (booking.customerStartDecision === 'declined') return 'declined';
    if (booking.customerStartDecision === 'confirmed') {
      return isDriver ? 'driver-can-start' : 'driver-waiting';
    }
    return 'unavailable';
  }

  return { createStartRequestId, getTripStartViewState };
});

// Portal API contract inventory. These are target contracts, not yet live routes.
export const PORTAL_API_CONTRACTS = Object.freeze([
  { method: 'GET', path: '/api/profile', roles: ['customer', 'driver'], purpose: 'Read signed-in user profile.' },
  { method: 'PATCH', path: '/api/profile', roles: ['customer', 'driver'], purpose: 'Update own allowed profile fields.' },
  { method: 'POST', path: '/api/driver/application', roles: ['customer', 'driver'], purpose: 'Submit or update driver verification application.' },
  { method: 'GET', path: '/api/driver/application', roles: ['driver'], purpose: 'Read own driver application status.' },
  { method: 'GET', path: '/api/admin/driver-applications', roles: ['admin'], purpose: 'List driver applications for review.' },
  { method: 'GET', path: '/api/admin/drivers', roles: ['admin'], purpose: 'List driver and vehicle owner profiles with approval and availability state.' },
  { method: 'POST', path: '/api/admin/driver-applications/:applicationId/review', roles: ['admin'], purpose: 'Approve or reject a pending driver application and update profile state atomically.' },
  { method: 'PATCH', path: '/api/driver/availability', roles: ['driver'], purpose: 'Set online/offline after approval.' },
  { method: 'POST', path: '/api/driver/location', roles: ['driver'], purpose: 'Publish GPS only for an assigned started trip.' },

  { method: 'GET', path: '/api/fare-settings', roles: ['customer', 'driver'], purpose: 'Read public fare settings for quote display.' },
  { method: 'PUT', path: '/api/admin/fare-settings', roles: ['admin'], purpose: 'Replace validated fare settings.' },

  { method: 'POST', path: '/api/bookings', roles: ['customer'], purpose: 'Create pending unpaid booking; server derives identity and payment fields.' },
  { method: 'GET', path: '/api/bookings/mine', roles: ['customer'], purpose: 'List only the signed-in customer bookings.' },
  { method: 'GET', path: '/api/bookings/available', roles: ['driver'], purpose: 'List eligible pending unpaid bookings visible to approved online drivers.' },
  { method: 'GET', path: '/api/bookings/assigned', roles: ['driver'], purpose: 'List only bookings assigned to the signed-in driver.' },
  { method: 'GET', path: '/api/admin/bookings', roles: ['admin'], purpose: 'List bookings for the admin dashboard.' },
  { method: 'GET', path: '/api/admin/bookings/:bookingId', roles: ['admin'], purpose: 'Read booking details and related customer/driver/application summaries.' },
  { method: 'POST', path: '/api/bookings/:bookingId/accept', roles: ['driver'], purpose: 'Atomically claim eligible booking; enforce service and goods-owner match.' },
  { method: 'POST', path: '/api/bookings/:bookingId/start-request', roles: ['driver'], purpose: 'Create a fresh customer-confirmable trip start request.' },
  { method: 'POST', path: '/api/bookings/:bookingId/start-decision', roles: ['customer'], purpose: 'Confirm or decline the exact current start request.' },
  { method: 'POST', path: '/api/bookings/:bookingId/start', roles: ['driver'], purpose: 'Start only after customer confirmation.' },
  { method: 'PATCH', path: '/api/bookings/:bookingId/status', roles: ['driver'], purpose: 'Complete eligible passenger trip; enforce state machine.' },

  { method: 'GET', path: '/api/goods-vehicles/available', roles: ['customer'], purpose: 'List approved online goods vehicles and capacity details.' },
  { method: 'GET', path: '/api/driver/goods-vehicles', roles: ['driver'], purpose: 'List own goods vehicles.' },
  { method: 'POST', path: '/api/driver/goods-vehicles', roles: ['driver'], purpose: 'Register a goods vehicle owned by the authenticated driver.' },
  { method: 'PATCH', path: '/api/driver/goods-vehicles/:vehicleId', roles: ['driver'], purpose: 'Update own pending/rejected vehicle details only.' },
  { method: 'GET', path: '/api/admin/goods-vehicles', roles: ['admin'], purpose: 'List goods vehicles for review.' },
  { method: 'POST', path: '/api/admin/goods-vehicles/:vehicleId/review', roles: ['admin'], purpose: 'Approve or reject a goods vehicle.' },
  { method: 'POST', path: '/api/bookings/:bookingId/delivery/arrived', roles: ['driver'], purpose: 'Mark goods delivery awaiting customer confirmation.' },
  { method: 'POST', path: '/api/bookings/:bookingId/delivery/confirm', roles: ['customer'], purpose: 'Confirm goods receipt and complete delivery.' },

  { method: 'GET', path: '/api/bookings/:bookingId/location', roles: ['customer'], purpose: 'Read the latest GPS point for the caller’s own started trip.' },
  { method: 'POST', path: '/api/ride-offers', roles: ['driver'], purpose: 'Publish a share-ride offer.' },
  { method: 'GET', path: '/api/ride-offers', roles: ['customer', 'driver'], purpose: 'Search open share/return ride offers.' },
  { method: 'GET', path: '/api/ride-offers/mine', roles: ['driver'], purpose: 'List own offers.' },
  { method: 'POST', path: '/api/ride-offers/:offerId/reservations', roles: ['customer'], purpose: 'Reserve seats atomically with available-seat decrement.' },
  { method: 'GET', path: '/api/seat-bookings/mine', roles: ['customer', 'driver'], purpose: 'List only seat reservations belonging to caller.' },
  { method: 'POST', path: '/api/seat-bookings/:seatBookingId/accept', roles: ['driver'], purpose: 'Accept reservation for caller-owned offer.' },

  { method: 'PATCH', path: '/api/profile/emergency-contact', roles: ['customer', 'driver'], purpose: 'Update own emergency contact.' },
  { method: 'POST', path: '/api/sos-alerts', roles: ['customer', 'driver'], purpose: 'Create SOS alert for authenticated caller.' },
  { method: 'GET', path: '/api/admin/sos-alerts', roles: ['admin'], purpose: 'List recent SOS alerts.' },
  { method: 'POST', path: '/api/admin/sos-alerts/:alertId/acknowledge', roles: ['admin'], purpose: 'Acknowledge an SOS alert.' },
  { method: 'POST', path: '/api/admin/sos-alerts/:alertId/resolve', roles: ['admin'], purpose: 'Resolve an SOS alert.' },

  { method: 'POST', path: '/api/payments/create-order', roles: ['customer'], purpose: 'Create a Razorpay Test Mode order for caller-owned booking.' },
  { method: 'POST', path: '/api/payments/verify-payment', roles: ['customer'], purpose: 'Verify captured payment for caller-owned booking.' },
  { method: 'POST', path: '/api/webhooks/razorpay', roles: ['webhook-signature'], purpose: 'Verify Razorpay webhook signature and process idempotently.' }
]);

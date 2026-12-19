# Portal Firestore inventory and Worker API migration contract

Status: source inventory completed. The migration branch contains profile/fare/customer-booking APIs, Driver application review, Driver availability and passenger trip lifecycle, plus Goods fleet registration/review, Goods booking owner matching, delivery receipt confirmation, and latest-location tracking APIs. These are branch-only Worker handlers; they are not live and the browser portals are not yet switched to them.

## Safety rules

- Keep Firebase Authentication for Google sign-in. The browser sends a Firebase ID token; the Worker verifies it on every protected request.
- Do not trust a client-supplied UID, role, fare, commission, payment state, owner UID, approval flag, booking status, or timestamp.
- Admin authorization must use the verified Firebase custom claim `admin: true`, matching the current Admin portal gate. Never promote a user based on email text.
- Driver authorization must additionally verify the authoritative profile/application state: `role === "driver"`, `driverApproved === true`, and online state where the action requires it.
- Every read must be scoped to caller ownership or explicit admin authorization. Every state change must enforce the current Firestore state machine atomically.
- Keep existing Firestore data and rules intact through export/import rehearsals and cutover. Do not delete Firestore records as part of this task.

## Existing Firestore collection inventory

| Collection | Current operations and portal use | Target API area |
|---|---|---|
| `users` | Create/read own profile on login; update name/phone; driver profile and online flag; emergency contact; Admin reads driver profiles and booking-related profiles | `/api/profile`, `/api/driver/availability`, `/api/profile/emergency-contact`, admin booking/application reads |
| `bookings` | Customer duplicate check/create/list; driver pending and assigned live lists; accept transaction; start request/customer decision/start/complete transitions; GPS updates; goods delivery arrival/customer confirmation; Admin list/detail | `/api/bookings/**`, `/api/admin/bookings/**` |
| `driverApplications` | Driver reads own application; Admin lists and transactionally approves/rejects with profile changes; booking detail loads application summary | `/api/driver/application`, `/api/admin/driver-applications/**` (admin list/review routes to be added to route contract before implementation) |
| `fareSettings` | Customer quote reads default settings; Admin reads and writes default fare configuration | `GET /api/fare-settings`, `PUT /api/admin/fare-settings` |
| `goodsVehicles` | Customer lists approved+online capacity-matched vehicles; owner creates/updates own vehicle; Admin lists/reviews vehicles and reads owner profile | `/api/goods-vehicles/**`, `/api/driver/goods-vehicles/**`, `/api/admin/goods-vehicles/**` |
| `rideOffers` | Driver creates and lists own offers; customers search open offers; reservation transaction updates available/reserved seats and offer state | `/api/ride-offers/**` |
| `seatBookings` | Customer creates reservation atomically with offer update; driver watches and accepts; customer/driver list own reservations; Admin reads collection | `/api/ride-offers/:offerId/reservations`, `/api/seat-bookings/**` |
| `sosAlerts` | Customer/driver create alert; Admin subscribes to recent alerts and acknowledges/resolves | `/api/sos-alerts`, `/api/admin/sos-alerts/**` |

## Portal and feature coverage

- Customer: Google Auth; own profile; fare quote; goods-vehicle discovery; booking create/duplicate prevention; booking history; Razorpay order/verification; start-request decision; goods-delivery confirmation; emergency contact and SOS; share/return-ride search and seat reservation.
- Driver/vehicle owner: Google Auth; own profile and application; vehicle registration; online/offline; pending eligible booking feed; assigned trips; atomic accept; start request; start after customer confirmation; GPS while started; trip completion; goods fleet registration/updates; goods arrival; share-ride offers and seat reservations.
- Admin: custom-claim-only access; booking list/detail; driver application approval/rejection; fare settings; goods vehicle approval/rejection; SOS alert monitoring and resolution; seat-booking oversight.
- Shared scripts loaded by multiple portals include `app.js`, `goods-delivery-app.js`, `goods-fleet-app.js`, `share-ride-app.js`, and `safety-sos.js`. Migration must preserve role-specific visibility and actions across all three HTML entry points.

## Target API contract

The machine-readable route inventory is in `worker/contracts/portal-api.mjs`. It records method, path, permitted role, and purpose. Contract tests reject duplicate method/path pairs, missing role gates, and unapproved roles.

Important route behavior:
- Booking creation and accept/start/complete flows require server-side validation and atomic state transitions.
- Available-driver booking queries must exclude unpaid bookings and enforce goods owner matching.
- GPS writes are allowed only for the assigned driver after trip start; customer/admin reads must be authorized and location exposure minimized.
- Goods arrival and receipt confirmation are separate actions; only the customer can confirm receipt and complete the goods booking.
- Seat reservation must decrement seats atomically with reservation creation; never split these writes.
- SOS creation is caller-owned; only Admin can acknowledge or resolve.
- Fare quote display may be client-side, but order creation must recalculate fare from server-controlled settings.

## Gaps and implementation order

1. Add and test the remaining driver-application admin routes before coding their portal adapter.
2. Implement profile/fare/booking APIs and transactional booking state machine.
3. Implement driver applications, goods fleet/delivery, and GPS with role/ownership tests.
4. Implement share/return ride offers and atomic seat reservations.
5. Implement SOS APIs and admin alert workflows.
6. Replace browser Firestore reads/writes one feature slice at a time; retain Firebase Auth only.
7. Add read-only Firestore export, D1 dry-run import, repeatable import, and count/hash reconciliation. Rehearse against a non-production export.
8. Only after full portal contract parity and user approval plan a maintenance-window cutover. No live deployment or Firestore deletion is authorized here.

## Inventory limitations

This is a source-level call-site inventory. It does not prove runtime behavior or production data completeness. Firestore security rules remain the authoritative current access contract and must be translated into explicit Worker checks and tested. Some non-payment routes in the contract are planning targets, not implemented endpoints.


## Worker API slice implemented on the migration branch

The following handlers now exist in `worker/portal.mjs` and are wired through the authenticated Worker router:

- `GET /api/profile`: read own profile; first sign-in creates a customer-only profile.
- `PATCH /api/profile`: update only an allowlist of own profile fields. Role, email, UID, driver approval and admin claim cannot be changed through this endpoint.
- `GET /api/fare-settings`: read published fare settings.
- `PUT /api/admin/fare-settings`: write validated fare settings only when the verified Firebase token contains `admin: true`; version and updater are assigned by the Worker.
- `POST /api/bookings`: create a pending, unpaid passenger booking under the verified UID.
- `GET /api/bookings/mine`: list only the verified customer's bookings.
- `GET /api/admin/bookings`: admin-only booking list.

D1 migration `0003_portal_profiles_and_route_gate.sql` adds user profiles and a server-verified route-distance flag. New booking requests may include route coordinates and a client estimate for display, but the Worker always stores `route_distance_verified = 0`; the client cannot set this flag. Razorpay order creation now rejects bookings until a trusted server-side route provider verifies distance. This prevents a modified browser from lowering the payable fare by changing the submitted distance.

Goods bookings now require a selected D1 goods vehicle that is Admin-approved and whose Driver owner is Admin-approved and Online. The Worker derives the goods vehicle owner and vehicle details from D1; client-supplied owner IDs are ignored. Goods vehicle registration/review, capacity matching, delivery arrival/receipt confirmation, and latest GPS location reads/writes are implemented on the migration branch. Share/return rides, SOS, browser portal rewiring, trusted route-distance verification, and Firestore import/export remain pending.

These endpoints are implemented only on the draft migration branch. The existing GitHub Pages portals still use their current Firestore code and have not been switched to these APIs. No D1 database, secrets, or Cloudflare deployment has been created.


## Driver approval and passenger trip API slice (branch only)

D1 migration `0004_driver_workflow.sql` adds `driver_applications`, status indexes, a one-pending-application-per-user unique index, and a driver booking index.

Implemented authenticated routes:
- `POST /api/driver/application`: submit an owner-linked application from a Customer profile (or unapproved legacy Driver profile). The same Google account keeps Customer booking access after approval; booking creation is permitted for both customer and driver profiles. The applicant cannot set approval, role, or online state. Only one pending application is allowed; rejected applicants may submit a fresh application.
- `GET /api/driver/application`: read own latest application and approval state.
- `GET /api/admin/driver-applications?status=pending|approved|rejected|all`: Admin custom-claim-only review queue.
- `GET /api/admin/drivers`: Admin-only directory of approved/legacy Driver-role profiles with approval and Online/Offline status.
- `POST /api/admin/driver-applications/:applicationId/review`: Admin-only approval/rejection. D1 batch updates the pending application and, only on approval, promotes the existing user profile to approved Driver and forces Offline. Stale review attempts are rejected.
- `PATCH /api/driver/availability`: approved Driver only; explicitly set Online/Offline.
- `GET /api/bookings/available`: approved Online Driver only; returns paid, pending, unassigned passenger rides and Goods bookings only when the selected approved Goods vehicle belongs to that Driver.
- `GET /api/bookings/assigned`: approved Driver's own assigned bookings.
- `POST /api/bookings/:bookingId/accept`: atomic claim of a paid pending ride or Goods booking by an approved Online Driver; Goods claims additionally require exact owner match to the approved fleet vehicle.
- `POST /api/bookings/:bookingId/start-request`: assigned approved Driver creates a fresh customer-confirmable start request.
- `POST /api/bookings/:bookingId/start-decision`: only the booking customer can confirm/decline the exact current request.
- `POST /api/bookings/:bookingId/start`: assigned Driver may start only after the customer's confirmation.
- `PATCH /api/bookings/:bookingId/status`: assigned Driver may complete a started passenger ride only.

Safety/coverage boundaries:
- These handlers require Firebase ID token verification at the Worker edge and D1 profile/ownership checks.
- Admin review uses only the verified Firebase custom claim `admin: true`; email matching is not used.
- Booking claim excludes unpaid records and Goods records. Current booking creation leaves route distance unverified, so Razorpay order creation remains blocked until a trusted route provider is added. Therefore the new paid-only driver feed is intentionally not usable for newly created bookings until that route/payment gate is completed.
- Goods fleet registration, Admin vehicle review, Goods booking owner/capacity matching, delivery arrival/receipt confirmation, and GPS latest-location updates are implemented as branch-only APIs. Share/return rides, SOS, portal Firestore rewiring, trusted route verification, and Firestore import/export are still pending.
- No D1 database has been created, no secrets configured, no Cloudflare Worker deployed, and no Firestore data modified.


## Goods fleet, delivery and live tracking API slice (branch only)

D1 migration `0005_goods_fleet_tracking.sql` adds:
- `goods_vehicles`: owner UID, unique registration, approved vehicle type, capacity in kg, pending/approved/rejected status, vehicle details and Admin review metadata.
- `booking_locations`: one latest GPS point per booking, with driver UID, latitude/longitude, optional accuracy and server update time. This deliberately stores the latest point rather than a long location history.

Implemented authenticated routes:
- `GET /api/goods-vehicles/available?vehicleType=Pickup&minCapacityKg=...`: customer-facing list of Admin-approved vehicles whose owners are approved Drivers and Online.
- `GET /api/driver/goods-vehicles`, `POST /api/driver/goods-vehicles`: approved Driver lists/registers own goods vehicles; new registrations start Pending.
- `PATCH /api/driver/goods-vehicles/:vehicleId`: owner may edit only own Pending or Rejected vehicle and resubmit for Admin review. Approved vehicle records cannot be silently changed.
- `GET /api/admin/goods-vehicles?status=pending|approved|rejected|all` and `POST /api/admin/goods-vehicles/:vehicleId/review`: custom-claim-only Admin review.
- `POST /api/bookings` now accepts Goods bookings only when the selected vehicle is approved, its owner is an approved Online Driver, and cargo weight does not exceed registered capacity. Owner UID, vehicle type, registration and capacity are derived from D1, not client-supplied fields.
- Available booking feed and atomic accept support Goods only when the authenticated Driver owns the exact approved fleet vehicle referenced by the booking.
- `POST /api/driver/location`: Driver can update a latest GPS point only for their own assigned Started Ride/Goods trip. Coordinates and optional accuracy are validated; client timestamps are ignored.
- `GET /api/bookings/:bookingId/location`: only the booking customer can read the latest point while their trip is Started.
- `POST /api/bookings/:bookingId/delivery/arrived`: assigned Driver marks a Started Goods trip as awaiting receipt.
- `POST /api/bookings/:bookingId/delivery/confirm`: only the booking customer can confirm receipt and complete that Goods delivery.

Important limits:
- GPS is a latest-point tracker, not a background Android location service, map UI, breadcrumb history, geofence, or guaranteed real-time stream. The native Driver app still needs permission-aware background/foreground GPS integration and the browser portals need polling/refresh or a realtime channel.
- Goods bookings remain unpaid and cannot receive a Razorpay order until a trusted server-side route-distance provider marks the route verified. Driver feeds/acceptance expose only Paid bookings, so these new bookings cannot yet be accepted end-to-end until route verification/payment is implemented.
- Vehicle ownership documents/photo upload and document verification are not implemented; Admin review currently approves the submitted vehicle metadata only.
- No D1 database, Worker secrets, Cloudflare deployment, portal cutover, or Firestore changes have been made.

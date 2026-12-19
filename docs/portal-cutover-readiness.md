# GoVehicle Portal Cutover Readiness

Status: staged integration on the migration branch. The three GitHub Pages portals remain on Firestore by default. Customer Worker profile, fare read, booking and checkout code is wired but inactive because `worker-api-config.js` remains disabled. Do not enable Worker API mode until the Worker is deployed, D1 migrations are verified, a permitted routing provider is configured, and the cutover gates below pass.

## Current portal entry points

- `customer.html` loads `app.js`, booking models, Firestore, goods fleet/delivery, share rides, SOS, and tracking modules.
- `driver.html` loads the same shared `app.js` plus driver application, goods fleet, delivery, share ride, and SOS modules.
- `admin.html` loads the shared `app.js` plus fare pricing, booking detail, driver application, goods fleet, delivery, and reports modules.
- `worker-api-config.js` deliberately keeps `enabled: false` and an empty base URL. This is a safety gate, not an accidental missing setting.

## API coverage already present on the migration branch

| Portal capability | Worker API | Readiness |
|---|---|---|
| Customer profile | GET/PATCH `/api/profile` | Worker-mode Customer login reads the D1 profile, and profile save patches name/phone through Worker API; checkout uses that D1 profile without a Firestore user read. Firestore remains the disabled-mode fallback. |
| Customer bookings | POST `/api/bookings`, GET `/api/bookings/mine`, POST `/api/bookings/:id/verify-route` | Customer checkout creates and lists D1 bookings in Worker mode; route verification is called before order creation |
| Admin bookings | GET `/api/admin/bookings`, GET `/api/admin/bookings/:bookingId` | Worker-mode Admin dashboard list and detail are wired; Firestore remains the disabled-mode fallback |
| Driver application | GET/POST `/api/driver/application` | Worker-mode Driver application form/status are wired; Firestore remains the disabled-mode fallback |
| Admin driver review | GET/POST `/api/admin/driver-applications...` | Worker-mode Admin application list/review are wired; Firestore remains the disabled-mode fallback |
| Driver availability | PATCH `/api/driver/availability` | Worker-mode Driver Online/Offline control is wired; Firestore remains the disabled-mode fallback |
| Driver booking feed/accept/trip state | GET/POST/PATCH booking routes | Worker-mode feed, accept, customer-approved start, completion and GPS write are wired; Firestore remains the disabled-mode fallback |
| Goods fleet and delivery | goods vehicle and delivery routes | Worker-mode Customer vehicle lookup, Driver fleet/availability, Admin review, Driver delivery-arrival, Customer receipt confirmation and Admin goods report are wired; Firestore remains the disabled-mode fallback |
| Latest GPS point | POST driver location / GET customer location | API exists; browser UI still expects Firestore snapshots |
| Fare settings | GET/PUT fare settings | Customer fare estimate reads `GET /api/fare-settings` in Worker mode; Admin reads/saves through Worker API. Firestore remains the disabled-mode fallback. |
| Share Ride and SOS | Share Ride and SOS routes | Worker-mode Share Ride offers/seat requests and SOS contact/alert workflows are wired; return-ride features remain on the existing Firestore path; Firestore remains the disabled-mode fallback |
| Razorpay | Worker Test Mode routes | Customer checkout now calls Worker create-order and verify-payment only after successful route verification; it fails closed while Worker API is disabled or the routing provider is unavailable |

## Contract mismatches to resolve before enabling cutover

1. The existing customer form/model uses `goodsDetails.weight` plus a unit; Worker booking validation expects `goodsDetails.weightKg`. The customer Worker path normalizes kg/tonne to kilograms before POST and obtains goods vehicles from the Worker API.
2. Existing UI booking models use Firestore Timestamp/Date objects and legacy fields such as `customerId`, `assignedDriverId`, `service`, and `driverLocation`. Worker responses use ISO timestamps and canonical `customerUid`, `ownerUid`, `serviceType`, and a separate location endpoint. A deliberate view-model mapper is required.
3. Customer checkout now has an explicit Worker-only path: it creates the booking through `POST /api/bookings`, verifies the route, and uses the returned D1 booking ID for payment. It never dual-writes the same booking. The legacy Firestore flow is blocked at checkout until Worker mode is explicitly enabled.
4. The existing customer UI calculates a route and fare in the browser. That quote is display-only. Worker payment is intentionally blocked until route distance is independently verified server-side. Do not show “payment successful” or allow Driver acceptance before captured-payment confirmation.
5. Driver feed and booking acceptance return only paid bookings. This is correct for the payment workflow, but means new Worker bookings are not dispatchable until a routing provider is configured and the customer UI completes route verification.
6. Existing browser live tracking relies on Firestore `onSnapshot` and a `driverLocation` field. Worker tracking is a latest-point API and needs bounded polling, stale-location messaging, and explicit stop conditions.
7. Admin booking detail now uses the permission-checked Worker endpoint in Worker mode, including customer/driver summaries and payment metadata; Firestore remains the fallback while Worker mode is disabled.
8. Share Ride and SOS have Worker-mode API/UI paths and tests. Return-ride features and any uncovered Firestore-only reports remain on the existing backend until equivalent Worker APIs and tests exist.

## Safe cutover sequence

### Gate 0 — keep current production unchanged
- Keep `worker-api-config.js` disabled.
- Keep PR #34 draft and unmerged.
- Do not create remote D1, add secrets, deploy Worker, or change DNS without explicit approval.
- Do not delete or mutate Firestore records.

### Gate 1 — complete and test backend contracts
- All nine ordered migration files pass the SQLite smoke test in CI; this validates schema and report SQL but does not replace an actual Cloudflare D1 deployment test.
- Implemented authenticated server-side route verification before payment. Customer checkout calls it before order creation. It requires an operator-configured HTTPS `ROUTING_BASE_URL` and fails closed when absent.
- Validate all SQL against actual SQLite/D1, not only hand-written test doubles.
- Add API tests for duplicate requests, state transitions, stale GPS, and ownership boundaries.

### Gate 2 — frontend API adapter
- The role-scoped API/view-model adapter already exists; Customer checkout has a Worker-only create → verify-route → create-order → verify-payment path, D1 goods vehicle lookup, and Worker booking list.
- Add/continue opt-in integration tests for Customer, Driver, and Admin views; Customer checkout sequence and API calls now have automated tests.
- Preserve Firestore fallback while Worker API config is disabled.
- Never silently dual-write to Firestore and D1.

### Gate 3 — portal-by-portal staging
1. [x] Customer profile and fare-settings read are wired and covered by CI; actual D1 staging remains pending.
2. Customer booking create/list using Worker only in explicit test mode.
3. Driver application, approval, online/offline, and driver list.
4. Driver booking feed, accept, start request/decision, start, completion.
5. Goods vehicle registration/review, delivery confirmation, and GPS polling.
6. Admin reports and booking details through the new detail endpoint.
7. Share Ride, return ride, SOS, and other Firestore-only capabilities only after their Worker APIs exist.

### Gate 4 — data migration and release
- Export Firestore data read-only.
- Dry-run, repeatable D1 import, and reconcile per-collection/document counts.
- Test rollback and stale-write behavior.
- Obtain separate approval before any live switch, merge, or production deployment.

## Release acceptance checklist

- [x] All nine migrations execute in the automated SQLite smoke test and match the canonical schema; [ ] actual Cloudflare D1 apply/verification remains pending.
- [x] Backend tests (251/251), all nine D1 SQLite migration smoke checks, Customer booking workflow, portal syntax checks and Firestore rules tests pass in CI.
- [ ] No user can read or mutate another user's profile, booking, trip, GPS, or goods vehicle.
- [ ] Admin access comes only from verified Firebase custom claim `admin: true`.
- [ ] Customer booking is created exactly once and uses the Worker booking ID.
- [ ] Payment is Test Mode only and blocked until server-verified route distance.
- [ ] Driver can only accept a paid booking and only complete an allowed state transition.
- [ ] Customer confirms goods receipt before completion.
- [ ] GPS sharing is active-trip-only, permission-aware, rate-limited, and stops on completion/logout.
- [ ] Existing Firestore data remains intact and import reconciliation is documented.
- [ ] The three portals are tested separately on Android mobile browsers.
- [ ] Explicit approval is recorded before merge or production deployment.


### Admin fare settings and reports progress (2026-12-18)
- Admin fare settings can read and save through the Worker API when Worker mode is explicitly enabled. The Worker validates all vehicle rates, multipliers and fees and assigns the version, updater and timestamp server-side; the existing Firestore path remains the disabled-mode fallback.
- Added Admin-only `GET /api/admin/reports` using the verified Firebase `admin: true` custom claim.
- D1 report aggregates include all-time booking states, captured/paid amount, platform commission, owner payable estimate, Goods booking/completion/weight totals, and approved/online Driver counts.
- Worker Admin dashboard now reads bookings, Driver applications, Drivers, fare settings and reports through Worker APIs without requiring Firestore reads in that enabled branch.
- Admin UI labels paid totals as captured/paid only. Owner payable is a calculated liability and is not evidence of a completed payout.
- Firestore fallback intentionally displays dashes for paid/commission/owner-payable totals rather than presenting unverified figures.

Remaining before any cutover:
- The expanded nine-migration SQLite smoke test now passes in CI, including goods availability, SOS, Share Ride, schema parity, route guard and report SQL. Actual Cloudflare D1 migration application remains pending because no remote D1 database/account binding has been provisioned.
- Server-side route verification API is implemented, but new bookings remain route-unverified until `ROUTING_BASE_URL` is configured and the customer UI calls the endpoint. Razorpay order creation remains blocked until then.
- Admin reports now support all-time, daily, monthly, yearly and custom IST date ranges through the Worker API. Booking/status/Goods/payment aggregates are filtered by booking creation time; current approved/online Driver counts remain current snapshots.
- Admin can export the selected aggregate summary as UTF-8 BOM CSV compatible with spreadsheet applications. This is a summary export, not a row-level booking ledger.
- Added a booking-created-at index migration (`0006_booking_created_at_index.sql`) for date-filtered report queries.
- Actual owner payout integration is not implemented.
- Worker config remains disabled; no Cloudflare Worker or D1 database has been created or deployed. Date filters and CSV controls remain disabled in the current Firestore fallback UI until Worker mode is explicitly configured.


### Server-side route verification progress (2026-12-18)
- Added authenticated `POST /api/bookings/:bookingId/verify-route`. It reads pickup/drop coordinates from the customer-owned D1 booking, never from the verification request body.
- Added an OSRM route adapter that validates HTTPS provider configuration, coordinates, response shape, road distance/duration, and road-snapping displacement. It times out after 10 seconds and fails closed on provider errors.
- The server replaces the client-supplied estimated distance with the provider's road distance and records provider, verification time and duration in the booking. D1 sets `route_distance_verified = 1` only while the booking is pending and unpaid/failed.
- Razorpay order creation already requires `route_distance_verified = 1`; therefore a client cannot pay using only a browser-estimated distance.
- Multi-city route verification is intentionally blocked until intermediate stop coordinates are collected and included in the routing request. Round trips use the verified one-way route distance and the configured round-trip fare multiplier.
- **Important provider constraint:** the public `router.project-osrm.org` demo is not selected as a production provider. Its published policy limits usage to reasonable non-commercial use and at most one request per second, with no uptime guarantee. GoVehicle must configure a self-hosted OSRM endpoint or another provider whose commercial terms fit the service. Until `ROUTING_BASE_URL` is configured, route verification returns 503 and payments remain blocked.
- The customer UI has not yet been wired to call this endpoint. No routing provider URL, credentials, Worker deployment, D1 resource, or production setting has been configured.


### Customer checkout integration (2026-12-18)
- Added `worker-checkout.js` orchestration and Worker API client methods for `verifyBookingRoute`, `createPaymentOrder`, and `verifyPayment`.
- Customer form now has an opt-in Worker path: read the D1 profile, use its name/phone (Google display name only as a blank-name fallback), create one D1 booking, verify its route using the stored coordinates, create a Test Mode Razorpay order, open Checkout, and verify the captured payment through the Worker.
- Worker mode also reads Customer bookings from D1 and uses the D1 approved/online goods vehicle list for goods selection. No Firestore/D1 dual-write is performed in this path.
- If Worker mode is disabled, the customer booking/checkout button fails closed with an explanatory message; it does not fall back to the legacy Firestore payment endpoint. `worker-api-config.js` remains `enabled: false`.
- Multi-city checkout is blocked because the route verifier currently supports pickup-to-destination only; One Way and Round Trip are supported (Round Trip fare multiplier is calculated server-side).
- Automated tests cover API call paths, strict create → verify route → create order ordering, missing/invalid route verification blocking payment, Customer script ordering, Customer Worker profile/fare routing, and disabled-by-default configuration. The latest verified branch CI run passed 251/251 tests.
- Real D1/Worker deployment, routing provider configuration, and live app testing remain outstanding.


### Goods fleet, SOS and Share Ride integration progress (2026-12-18)
- Added 0007_goods_vehicle_availability.sql, 0008_sos_alerts.sql, and 0009_share_ride.sql; canonical D1 schema now includes goods vehicle availability, SOS alerts, ride offers and seat bookings.
- Goods availability can be changed only by the approved Online Driver who owns the approved vehicle. Customer results filter on both vehicle Online and owner Driver Online.
- Driver/Admin goods fleet forms and review use Worker APIs when enabled; Firestore fallback remains.
- SOS create reads the user's saved Emergency Contact from their own profile and stores optional validated GPS coordinates. Admin-only list/status endpoints and explicit refresh are implemented. Browser notifications are detected on refresh; there is no automatic SMS/WhatsApp or emergency-service call.
- Share Ride offers are server-validated and restricted to approved Online Drivers. Customer search filters future open offers and forward route segments. Seat reservation uses a D1 batch to decrement seats and create a pending request; Driver acceptance is UID-scoped. No Share Ride seat payment, cancellation/refund or payout is implemented.
- The nine-migration SQLite smoke test checks schema parity plus goods/SOS/Share Ride tables and passes. Worker-mode Goods delivery UI coverage and Customer profile/fare routing tests also pass in the latest 251-test run.
- No Cloudflare Worker or D1 resource has been provisioned or deployed; worker-api-config.js remains disabled. No paid services, live payments, DNS changes, Firestore data deletion or merge.


### Customer profile and fare-settings Worker wiring (2026-12-18)
- In Worker mode, Customer login now reads the authenticated user's profile through `GET /api/profile`, validates the profile role, and populates name/phone without reading the Firestore user document.
- Customer profile save now uses `PATCH /api/profile`; Worker-side field allowlisting and 10-digit phone validation remain authoritative.
- Customer route/fare estimate now reads `GET /api/fare-settings` in Worker mode. It does not fall back to Firestore or sample defaults if D1 fare settings are missing; it reports the API error instead. The browser fare remains a display estimate; server-side verified route and fare remain authoritative for payment.
- Worker checkout now uses the D1 profile's name/phone and no longer reads Firestore for Customer profile sync. Firestore profile and fare reads remain only in the explicitly disabled-mode legacy fallback.
- Added four focused source-routing tests. Latest verified branch CI passes 251/251 tests; all nine SQLite migrations, Customer booking workflow, portal syntax checks, and Firestore rules emulator tests also pass.
- **Data migration caveat:** existing Firestore user profiles have not been imported into D1. Before enabling Worker mode for existing customers, export/dry-run/import and reconcile profile records, or customers may need to re-enter their name/phone in the D1 profile. No automatic Firestore-to-D1 profile copy or dual-write is performed.
- Worker API remains disabled; no Cloudflare resources or live app changes have been made.


### Firestore export and D1 migration preflight (2026-12-18)
- Added `scripts/export-firestore-for-d1.mjs`: explicit read-only confirmation flag, fixed eight-collection allowlist, paginated document-ID export, private local NDJSON files and manifest, and protection against overwriting an existing snapshot.
- Added `scripts/dry-run-import-d1.mjs`: validation-only preflight. It has no D1 connection or write path; it checks the export manifest, expected files, JSON lines, document IDs, duplicates, minimum field groups and per-collection counts.
- Added synthetic fixture tests and included them in `npm test`.
- Added operator instructions in `docs/firestore-d1-migration-rehearsal.md`, including least-privilege read access, local-only handling of personal data, and the commands to run.
- **Important boundary:** this is Phase 1 source-data preflight, not a row-by-row D1 insert preview. The actual per-collection field mapping and a deterministic D1 row preview must be completed after reviewing redacted source shapes from a local export. No real Firestore export has been run, no user data has been accessed, and no D1 database has been contacted or written.
- Firestore remains unchanged; Worker config remains disabled; no Cloudflare resource/deployment, merge, live payment, DNS change, or production cutover has occurred.

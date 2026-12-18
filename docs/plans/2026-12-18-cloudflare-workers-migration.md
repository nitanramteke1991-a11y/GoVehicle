# GoVehicle Cloudflare Workers Migration Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move GoVehicle's backend away from billable Google Cloud Run to a Cloudflare Workers + D1 architecture while preserving the existing GitHub Pages portals, Google sign-in, and secure Razorpay Test Mode payments.

**Architecture:** GitHub Pages continues to host the existing customer, driver, and admin portals. A Cloudflare Worker provides the API; D1 becomes the canonical store for backend-managed bookings, fare settings, payment state, and webhook idempotency. Firebase Authentication remains the identity provider, with Firebase ID tokens verified by the Worker using Google's published signing keys and Web Crypto. The existing Firebase/Firestore integration must not be removed until all portal reads/writes and migration checks are accounted for.

**Tech Stack:** JavaScript ES modules, Cloudflare Workers, Cloudflare D1, Wrangler, Web Crypto API, Firebase Authentication, Razorpay REST API and webhooks, existing Node.js test suite.

## Global Constraints

- Keep the current `main` branch and working GitHub Pages site unchanged during development.
- Do not link Google Cloud Billing, create paid resources, or deploy to production as part of this plan.
- Use Cloudflare Free capabilities only; check current quotas before setup and monitor usage. Free-tier availability and quotas can change.
- Keep Razorpay in Test Mode. Razorpay processing fees, if/when live transactions are enabled, are separate from hosting costs.
- Never commit Firebase service-account JSON, Razorpay secrets, webhook secrets, access tokens, or private keys.
- Keep all payment calculations and payment-state transitions on the server. Never trust a fare, commission, owner payable amount, or paid status supplied by a browser.
- Preserve existing customer, driver, and admin portal behavior while moving data access behind authenticated APIs.
- Do not delete or modify production Firestore data during migration. Migration must be export/import, repeatable, and verified before any cutover.
- Work on this branch only. No merge to `main`, custom-domain change, or production deployment without separate explicit approval.
- Automatic vehicle-owner payouts are out of scope; this migration records owner payable amounts only.
- Existing observed files include `server.js`, `api/_lib/razorpay.js`, `api/payments/create-order.js`, `api/payments/verify-payment.js`, `api/webhooks/razorpay.js`, `fare-pricing.js`, `app.js`, `customer.html`, `driver.html`, `admin.html`, `firebase-config.js`, and the `tests/` suite. New Worker paths below are proposed.

---

## Repository Findings and Migration Decisions

- The current Node server uses `node:http`, `node:fs`, and `node:path`; it cannot be deployed unchanged as a Cloudflare Worker.
- The current payment library uses `firebase-admin`, Node crypto, and Firestore Admin transactions. These APIs must be replaced with Worker-compatible implementations.
- Current API routes are `POST /api/payments/create-order`, `POST /api/payments/verify-payment`, `POST /api/webhooks/razorpay`, and `GET /healthz`.
- Current payment flow checks Firebase identity, booking ownership, pending status, server-calculated fare, commission, Razorpay order, checkout signature, captured payment state, and idempotent webhook event processing. Preserve these controls.
- The current static portals are hosted separately on GitHub Pages. The Worker should expose API routes only; do not move static hosting into the Worker.
- The existing browser code uses Firebase/Firestore in several places. Therefore D1 cutover is not safe until each relevant browser read/write is identified and migrated to a Worker API, and a verified data migration path exists.

## Task 1: Worker scaffold and API compatibility layer

**Files:**
- Create: `wrangler.toml`
- Create: `worker/index.js`
- Create: `worker/http.js`
- Create: `tests/worker-http.test.js`
- Modify: `package.json` only to add Worker scripts and Wrangler as a development dependency, retaining existing Node tests and server.
- Modify: `.gitignore` if needed to exclude local Wrangler state and secret files.

**Interfaces:**
- Consumes: standard Fetch `Request`, Worker `env`, and existing API route names.
- Produces: Worker `fetch(request, env, ctx)` default export; JSON response helpers; exact route dispatch for `/healthz` and the three existing payment paths.

- [ ] **Step 1: Add focused failing tests**

Test GET `/healthz` returns HTTP 200 and `ok`; unknown `/api/*` returns JSON 404; unsupported method returns 405 with `Allow: POST`; malformed JSON returns 400; unsupported content type returns 415; request body above the documented 1 MiB limit returns 413; API responses include `Cache-Control: no-store`; allowed GitHub Pages origin receives CORS headers and an unapproved origin does not.

- [ ] **Step 2: Verify the relevant failure**

Run: `npm test -- --test-name-pattern="worker"`
Expected: the Worker HTTP test file or Worker entry point is missing and the focused test cannot pass.

- [ ] **Step 3: Implement the minimum Worker router**

Use Fetch APIs only; do not import `node:http`, `node:fs`, `node:path`, `Buffer`, or `firebase-admin` in Worker runtime code. Add explicit route and method dispatch, bounded body reading, JSON parsing, no-store API headers, and a strict CORS allowlist for the exact GitHub Pages origin. Handle OPTIONS preflight only for allowed origins. Keep webhook raw request bytes available for signature verification.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test tests/worker-http.test.js`.
Expected: every route, method, body-size, JSON, CORS, and cache-control assertion passes.

- [ ] **Step 5: Run affected integration checks**

Run: `npm test`.
Expected: all pre-existing Node tests continue to pass; the legacy server remains usable during migration.

- [ ] **Step 6: Commit the passing deliverable**

Commit only the Worker scaffold, its focused tests, package scripts/dependency, and ignore-file change.

## Task 2: Firebase ID-token verification and D1 data layer

**Files:**
- Create: `worker/auth/firebase-token.js`
- Create: `worker/db/schema.sql`
- Create: `worker/db/repository.js`
- Create: `worker/db/migrations/0001_initial.sql`
- Create: `tests/firebase-token.test.js`
- Create: `tests/d1-repository.test.js`
- Proposed: `scripts/migrate-firestore-to-d1.js` and `tests/firestore-d1-migration.test.js`.

**Interfaces:**
- Consumes: `Authorization: Bearer <Firebase ID token>`, Worker secret/public-key cache, D1 binding `env.DB`.
- Produces: `verifyFirebaseIdToken(token, projectId, fetcher, now)` returning verified claims or a typed 401 error; repository methods for booking lookup/update, fare settings, and webhook-event idempotency.

- [ ] **Step 1: Add focused failing tests**

Cover missing/malformed bearer token, invalid signature, unknown key ID, wrong issuer, wrong audience/project ID, expired token, future-issued token, missing subject, and a valid token. For D1, cover booking lookup by ID, customer ownership, pending/unpaid state, fare-settings default and override, unique webhook event insertion, duplicate event detection, and transaction rollback on amount mismatch.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test tests/firebase-token.test.js tests/d1-repository.test.js`.
Expected: imports or methods are absent and focused tests fail before implementation.

- [ ] **Step 3: Implement token verification and schema**

Verify Firebase ID-token signature with Google's published Secure Token public certificates using Web Crypto; validate `kid`, `alg`, `aud`, `iss`, `sub`, `iat`, `exp`, and `auth_time`. Respect key-cache headers and fail closed when signature verification cannot be established. Never accept client-supplied UID as identity. Create D1 tables with primary keys, foreign keys where suitable, indexes for booking status/customer and Razorpay order ID, plus a unique webhook event ID digest. Store money as integer paise or integer minor units; document conversion boundaries. Do not store credentials in D1.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test tests/firebase-token.test.js tests/d1-repository.test.js`.
Expected: valid signed tokens are accepted, invalid claims/signatures are rejected, and D1 repository tests prove ownership and idempotency behavior.

- [ ] **Step 5: Run affected integration checks**

Run: `npm test` and the D1 local migration test command configured with Wrangler.
Expected: existing tests pass and schema initializes cleanly in a local D1 database.

- [ ] **Step 6: Commit the passing deliverable**

Commit the token verifier, schema, repository, migration test, and any test-runner configuration required for these focused tests.

## Task 3: Razorpay Worker payment lifecycle

**Files:**
- Create: `worker/payments/razorpay.js`
- Create: `worker/routes/create-order.js`
- Create: `worker/routes/verify-payment.js`
- Create: `worker/routes/razorpay-webhook.js`
- Create: `tests/worker-razorpay.test.js`
- Modify: `fare-pricing.js` only if a small Worker-compatible export is needed; retain its existing Node behavior.

**Interfaces:**
- Consumes: authenticated Firebase claims, D1 repository, `env.RAZORPAY_KEY_ID`, `env.RAZORPAY_KEY_SECRET`, `env.RAZORPAY_WEBHOOK_SECRET`, and the existing fare calculation inputs.
- Produces: the existing create-order and verify-payment JSON response shapes; webhook acknowledgement; D1 booking payment-state updates and event ledger.

- [ ] **Step 1: Add focused failing tests**

Test that a customer can create an order only for their own pending unpaid booking; unknown booking returns 404; other customer's booking returns 403; non-pending/already-paid booking returns 409; fare is recalculated server-side; invalid fare or commission configuration is rejected; Razorpay non-2xx response does not mark payment as created; valid checkout signature plus captured Razorpay payment marks the booking paid; invalid signature, wrong order, wrong amount/currency, or non-captured payment is rejected; webhook raw-body signature is checked; unsupported webhook event is acknowledged without state change; duplicate event delivery is idempotent; a different payment cannot replace an already-recorded payment.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test tests/worker-razorpay.test.js`.
Expected: Worker payment handlers are absent and focused tests fail.

- [ ] **Step 3: Implement payment routes**

Use Web Crypto HMAC-SHA256 and constant-time comparison for checkout and webhook signatures. Use Fetch for Razorpay API calls and Worker secrets for credentials. Recalculate fare from authoritative booking fields and D1 fare settings; compute commission on the server. Persist order ID, amount, currency, quote, commission, and owner payable amount atomically with a valid order response. Verify captured payment with Razorpay and re-check booking ownership/order/payment state inside a D1 transaction before marking paid. Verify webhook signature against exact raw bytes; validate event ID, order, amount, currency, and captured status; use a unique event ledger for idempotency. Return non-sensitive error messages and never log secrets, raw tokens, or payment credentials.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test tests/worker-razorpay.test.js`.
Expected: all authorization, fare, order, signature, amount, captured-state, replay, and idempotency tests pass using mocked Razorpay HTTP responses.

- [ ] **Step 5: Run affected integration checks**

Run: `npm test`.
Expected: existing Node payment tests still pass and new Worker payment tests pass.

- [ ] **Step 6: Commit the passing deliverable**

Commit Worker payment routes, crypto helpers, and focused tests only.

## Implementation note — Razorpay Worker slice

The current draft branch now contains a Worker-native Razorpay service at `worker/payments/razorpay.mjs`, wired to the existing payment API paths. It supports Test Mode only, server-side fare calculation from D1 fare settings, authenticated customer ownership checks, Checkout HMAC verification, captured-payment confirmation through the Razorpay API, and signed/idempotent raw-body webhooks. D1 stores payment state and integer paise amounts.

Before any Cloudflare deployment, configure these as Worker secrets (never as `[vars]` or committed files): `RAZORPAY_KEY_ID` (must begin with `rzp_test_`), `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. The public Firebase project ID and CORS origin remain non-secret vars. Add a D1 binding named `DB` only after the owner creates the database in their Cloudflare account and approves that setup. The payment endpoints return a configuration error until the D1 binding and secrets are supplied. No live payment or deployment is enabled.

## Task 4: Portal migration, data migration, and release gate

**Files:**
- Modify as needed after call-site inventory: `app.js`, `customer.html`, `driver.html`, `admin.html`, `firebase-config.js`.
- Create: `worker/routes/bookings.js`, `worker/routes/vehicles.js`, `worker/routes/admin.js` only for confirmed browser operations that must move behind the API.
- Create: `scripts/export-firestore-for-d1.js`, `scripts/import-d1.js`, `tests/portal-api-contract.test.js`, `docs/CLOUDFLARE_WORKERS_SETUP.md`.
- Modify: `package.json` and CI workflow only for verified Worker build/test commands.

**Interfaces:**
- Consumes: existing portal Firebase Auth session and ID token; Worker booking/vehicle/admin API contracts; a read-only Firestore export.
- Produces: portal API client methods, repeatable D1 import report, deployment/setup instructions, and a release checklist.

- [x] **Step 1: Inventory portal Firestore operations and add contract tests**

Completed source-level inventory in `docs/portal-firestore-inventory.md` and machine-readable target route matrix in `worker/contracts/portal-api.mjs`. The inventory covers users, bookings, driverApplications, fareSettings, goodsVehicles, rideOffers, seatBookings, and sosAlerts. `tests/portal-api-contract.test.mjs` validates unique method/path pairs and explicit role gates. These are target contracts; non-payment routes are not yet implemented. Portal request/response payload schemas and full state-machine integration tests remain part of subsequent API slices.

- [ ] **Step 2: Add endpoint parity tests before portal rewiring**

Run: `npm test` and `npm run test:portal-contract`. The inventory/role-matrix tests should pass now. Add failing request-level tests for each not-yet-implemented route before implementing it; do not expect the inventory test to fail merely because a route is still a target contract.

- [ ] **Step 3: Implement API coverage and migration scripts**

Initial slice implemented on the branch: profile GET/PATCH, fare-settings GET/admin PUT, customer booking POST/history GET, admin booking list GET, D1 user profile and booking persistence, and tests. New bookings are unpaid and route-distance-unverified; Razorpay order creation is blocked until a trusted server-side route provider verifies distance. Goods bookings are blocked until D1 can verify the approved goods vehicle and owner. Continue with driver applications/approval, booking state transitions, goods fleet, GPS, share/return rides and SOS APIs; then wire each portal, and create dry-run export/import and reconciliation. Keep Firestore collections not yet migrated on their existing paths. Do not delete Firestore records.

- [ ] **Step 4: Verify portal and migration behavior**

Run: `npm test`, the portal contract suite, local D1 migration tests, and a dry-run against a non-production/export fixture.
Expected: all three portals can authenticate and complete their covered flows; import counts reconcile; a second import creates no duplicates; failed records are reported without deleting source data.

- [ ] **Step 5: Run release-readiness checks**

Run: `npx wrangler deploy --dry-run` and all repository tests.
Expected: Worker bundle builds without Node-only runtime imports; no secret values are embedded; GitHub Pages continues to serve existing portal files. Do not run a production deploy as part of this task.

- [ ] **Step 6: Commit the passing deliverable**

Commit portal API integration, migration scripts, contract tests, and setup documentation on this branch. Do not merge or deploy.

## Unresolved Product and Operational Decisions

1. **Custom API hostname:** use the default `workers.dev` hostname initially, or later configure a custom subdomain under a domain the owner controls. The initial recommendation is `workers.dev` to avoid DNS changes and additional services.
2. **Live location storage:** determine whether driver location updates need durable history in D1 or only current/latest coordinates with short retention. This changes write volume and privacy exposure.
3. **Firestore migration cutover:** choose a maintenance window and final data-freeze/copy strategy only after a successful rehearsal on a non-production export.
4. **Admin authorization source:** confirm the authoritative existing admin/driver role field and approval workflow before enforcing API role checks. Do not infer admin rights from email addresses.
5. **Maps provider:** choose a tile/geocoding/routing provider after checking current free-tier terms, attribution requirements, request limits, and whether a server-side API key is required.
6. **Free-tier quota behavior:** decide the user-facing behavior when Cloudflare Worker or D1 quotas are exhausted (temporary service-unavailable response, retry guidance, and operator alerting); never silently upgrade to a paid plan.


## Verified implementation status — 2026-12-18

- Latest branch head when this status was recorded: `6e49558b4bdda94d8d2010fbeb2378e0f1e0cc28`. The source-code test suite passed on immediately preceding code commit `28d7653d7dd5a36e20395aa4737c092a089eaf6a`: Customer booking workflow completed successfully with 174 tests passed and 0 failed. Three workflows for the docs-only follow-up commit were still running when checked; do not treat them as complete until their conclusions are recorded.
- Worker HTTP scaffold, Firebase token verifier, D1 schema/repository, Razorpay Test Mode service, and initial profile/fare/customer-booking APIs are present on this branch. Portal tests cover profile ownership, field allowlists, admin-only fare changes, customer-scoped booking history, forged ownership rejection, and goods/route verification gates.
- D1 migration `0003_portal_profiles_and_route_gate.sql` adds profiles and a route verification flag. New bookings remain unpaid and cannot create a Razorpay order until a trusted server route provider verifies the distance. Goods booking creation remains disabled until the D1 approved-vehicle/owner lookup exists.
- Not yet done: portal Firestore-to-API rewiring, driver application/approval APIs, driver assignment and trip-state APIs, goods fleet/delivery, trusted route-distance verification, GPS, share/return rides, SOS, Firestore export/import scripts, D1 local migration rehearsal, Wrangler dry-run, Cloudflare account setup, or deployment.
- The PR remains draft and unmerged. The `main` ref remains at `41602132109bab37f71bf8914d970f9321f04f6f`. No production deployment or Firestore data change occurred.


## Driver approval and passenger trip API progress

Implemented on the same draft branch:
- D1 migration `0004_driver_workflow.sql` for driver applications and indexes, including a partial unique index preventing duplicate pending applications.
- Driver application submit/read and Admin list/review APIs. Approval and profile promotion run in one D1 batch; approved Drivers are always forced Offline. Rejection leaves the Customer profile unchanged.
- Approved Driver Online/Offline API, eligible paid passenger booking feed, assigned booking list, atomic booking accept, customer-confirmed start request, and passenger trip completion state transitions.
- Added tests for application ownership, duplicate submission, Admin-only approval, rejection behavior, approved/online gating, paid booking acceptance, and customer-confirmed trip start.
- Added dynamic Worker route matching and HTTP method tests.

Important remaining gate: newly created bookings have `route_distance_verified = 0`, so Razorpay order creation is intentionally blocked. The paid-only Driver booking feed and accept API will not serve these new bookings until a trusted route-distance provider is implemented and verified. Goods booking/fleet/delivery, GPS, SOS, share/return rides, browser portal rewiring, Firestore export/import, D1 creation, secrets, and deployment remain pending.


## Goods fleet, delivery and latest GPS point progress

Implemented on the same draft branch:
- D1 migration `0005_goods_fleet_tracking.sql` adds Goods vehicle registry and one-latest-location-per-booking tables.
- Approved Drivers can register/list their own Pickup, Mini Truck or Truck. New and resubmitted vehicle records remain Pending until an Admin custom-claim review; only Pending records can be approved/rejected. Owners can edit only their own Pending/Rejected records.
- Customer vehicle discovery filters by Admin-approved vehicle, approved Online Driver owner, vehicle type and cargo capacity.
- Goods booking creation verifies the selected vehicle against D1, checks cargo weight against registered capacity, and derives owner UID/vehicle details server-side. Client-supplied owner fields are not trusted.
- Driver booking feed/atomic accept now supports Goods only for the exact approved vehicle owned by the signed-in approved Online Driver.
- Driver GPS update is allowed only for their own assigned Started Ride/Goods trip. Customer location read is scoped to their own Started booking. The database stores only the latest point per booking.
- Goods delivery arrival is a Driver action; receipt confirmation and completion are customer-only.

Important limitations remain: GPS backend APIs do not themselves create Android background tracking, map rendering, polling/realtime updates or location history. Vehicle document/photo verification is not included. New bookings remain route-unverified and unpaid until the customer calls the new server-side route-verification endpoint and a trusted routing provider is configured. Razorpay order creation and the paid-only Driver feed remain blocked until that verification succeeds. No D1 database, secrets, deployment, portal rewiring, Firestore import or data deletion has occurred.


## Admin fare settings and reports integration

Implemented on the separate draft branch:
- Admin fare settings UI now uses Worker `GET /api/fare-settings` and `PUT /api/admin/fare-settings` when Worker mode is enabled; Worker-side validation and version metadata remain authoritative. Firestore is used only while Worker mode is disabled.
- Added Admin-only `GET /api/admin/reports` and D1 aggregate query for all-time booking states, captured payment totals, commission, owner payable estimate, Goods booking/completion/weight and approved/online Driver counts.
- Admin reports UI distinguishes actual captured/paid amounts from unpaid bookings and explicitly notes that owner payable is not proof of payout.
- Admin dashboard's Worker-enabled branch no longer depends on Firestore reads for its bookings, Driver applications, Drivers, fare settings or report summary. Existing Firestore fallback remains while Worker config is disabled.
- Added API, repository, route-method, authorization and adapter tests.

Not yet verified on a real D1 database. Date filters, CSV export, route analytics and actual owner payouts are outside this step. Worker config remains disabled and no live deployment or merge was performed.


## Server-side route verification increment

- Added `POST /api/bookings/:bookingId/verify-route`, authenticated by Firebase and scoped to the booking owner. It reads coordinates from D1, not from the request body.
- Added an OSRM-compatible HTTPS routing adapter with input/response validation, a 10-second timeout, maximum route distance, and a 5 km road-snap tolerance. The verified route distance replaces the client estimate in D1; provider and verification metadata are recorded.
- D1 route verification is only persisted for a pending booking whose payment status is unpaid or failed. Razorpay's existing `route_distance_verified = 1` guard remains the final payment gate.
- `ROUTING_BASE_URL` is deliberately not set to the public OSRM demo. That demo's published policy is limited to reasonable non-commercial use, no more than one request per second, and no uptime guarantee. A self-hosted OSRM service or commercially permitted provider must be configured before route verification can succeed.
- Multi-city verification is blocked until intermediate stop coordinates are included. Round-trip pricing uses the verified one-way route and the existing round-trip multiplier.
- Customer portal UI wiring, real Cloudflare D1 migration/runtime verification, provider provisioning, Worker deployment and production cutover remain outstanding. `worker-api-config.js` stays disabled.


## Customer checkout integration increment

- Added a Customer Worker checkout path that creates exactly one D1 booking, calls authenticated route verification using the stored coordinates, and only then requests a Razorpay Test Mode order.
- Checkout payment handler calls the Worker payment verification route, which validates the Razorpay signature and confirms the payment is captured before showing success.
- Customer Worker mode reads D1 bookings and uses the D1 approved/online goods fleet list. Goods cargo weight is normalized to kg before submission.
- Customer Worker mode reads the authenticated D1 profile for name/phone and uses `PATCH /api/profile` for profile saves. The previous Firestore user-profile read/sync was removed from Worker checkout.
- Customer fare estimation now reads `GET /api/fare-settings` in Worker mode; missing D1 settings fail visibly instead of falling back to Firestore/default rates. Firestore reads remain only in Worker-disabled fallback mode.
- Worker mode remains opt-in and disabled by default. When disabled, the Customer booking button fails closed rather than falling back to the legacy Firestore payment endpoint. No dual-write is used.
- Multi-city checkout remains blocked until intermediate route coordinates are implemented. One-way and round-trip flows are supported.
- Tests cover create → verify route → create order sequencing, failure to create an order when route verification fails, API endpoint paths, and disabled-by-default behavior.
- Actual Cloudflare D1/Worker deployment and a permitted routing provider remain unconfigured; no live payment or production cutover is enabled.


## Goods availability, SOS and Share Ride integration increment

- Goods fleet D1 now has an explicit availability state, defaulting to offline. Only the signed-in owner of their own approved vehicle can change it, and the server requires the Driver profile to be approved and Online. Customer goods-vehicle search now returns only approved vehicles whose owner is an approved Online Driver and whose vehicle is also Online.
- Driver goods fleet and Admin review UI now call the Worker API when Worker mode is enabled. Existing Firestore behavior remains the fallback while Worker mode is disabled.
- SOS now has D1-backed create, Admin list and Admin status endpoints. Emergency Contact name and phone are read from the authenticated user's own D1 profile; profile updates validate both fields server-side. GPS coordinates are optional best-effort data and validated before storage. Admin can refresh the alert queue, mark In Progress/Resolved, and receive browser notifications for new alerts detected during refresh. There is no automatic SMS/WhatsApp or 112 call.
- Share Ride now has D1 offer and seat-booking tables and Worker routes. Offers are created only by approved Online Drivers, with driver identity and vehicle data derived from the authenticated D1 profile. Offer route, departure, seat count and per-seat fare are validated server-side.
- Customer search is limited to future open offers with enough seats and a forward route segment. Seat reservations decrement available seats and create the pending seat-booking record in one D1 batch transaction; the Driver can accept only seat requests assigned to their UID. Customer history and Admin overview are exposed through role-scoped endpoints.
- Share Ride seat bookings remain pending/accepted requests only. They are not connected to Razorpay payments, cancellation/refund or payouts. Worker-mode views are fetched on page load/refresh rather than a full realtime subscription.
- Added migrations 0007_goods_vehicle_availability.sql, 0008_sos_alerts.sql, and 0009_share_ride.sql; updated canonical schema and SQLite smoke checks to cover nine migrations and the new tables.
- New automated tests cover goods ownership/approval, SOS contact/admin restrictions, Share Ride Driver gates, seat-acceptance ownership and Admin access. The latest verified CI run now passes 247/247 JavaScript tests and the nine-migration SQLite smoke test; Customer booking tests, portal syntax checks, and Firestore rules emulator tests also pass.
- Worker config remains disabled. No D1 resource, Worker deployment, paid resource, live Razorpay, DNS change, Firestore migration/deletion, or production cutover has occurred.


## Worker-mode Goods delivery portal wiring and CI verification (2026-12-18)

- Updated `goods-delivery-app.js` to use authenticated Worker APIs when Worker mode is enabled: Customer reads their own D1 bookings and confirms receipt through the customer-owned delivery endpoint; Driver reads assigned D1 bookings and marks delivery arrival through the assigned-driver endpoint; Admin loads the goods report from the Admin-only D1 booking list.
- Firestore snapshot/transaction/report paths remain the fallback when Worker mode is disabled. The app does not enable Worker mode or change the existing live portal.
- Added VM-based portal tests for Customer receipt confirmation, Driver delivery-arrival, and Admin goods report; all are included in the main `npm test` suite.
- CI initially exposed a UI escaping issue: the delivery app referenced an HTML escaping helper not exported by the shared delivery model. The app now uses a local safe HTML escape function; numeric report assertions were corrected to match the UI's number values.
- Latest verified branch CI: 247/247 tests passed, all nine D1 migrations passed the SQLite smoke test, Customer booking workflow passed, portal syntax checks passed, and Firestore rules emulator tests passed.
- This remains a source-level/CI validation only. No remote D1, Worker deployment, routing provider, Razorpay secret, paid service, DNS change, Firestore migration or production cutover has occurred.


## Customer profile and fare-settings Worker integration (2026-12-18)

- Worker-mode Customer login calls authenticated `GET /api/profile`, verifies the D1 profile role is Customer, and populates the profile name/phone fields without reading or creating a Firestore user document.
- Customer profile save calls authenticated `PATCH /api/profile`; server-side field allowlisting and 10-digit phone validation remain authoritative. Firestore update remains the disabled-mode fallback.
- Customer fare estimate calls authenticated `GET /api/fare-settings` in Worker mode. Missing D1 fare settings produce an explicit API error rather than silently reading Firestore or using sample defaults.
- Worker checkout uses the D1 profile's name and phone. The prior Firestore user-document read/sync has been removed from the Worker checkout path; no dual-write or automatic fallback is performed.
- Added four focused tests in `tests/customer-worker-data.test.mjs` for Worker Customer login/profile read, profile save, fare-settings read, and checkout profile source.
- Latest verified code commit `73c4a99e56c607b3051ec6cdccf70eb14bbe64cc`: 251/251 JavaScript tests passed; all nine ordered D1 migrations passed SQLite smoke tests; Customer booking workflow, portal syntax checks, Firestore rules emulator tests and diff checks passed.
- Existing Firestore customer profiles have not been imported into D1. Before enabling Worker mode for existing users, perform a read-only export, repeatable dry-run import, and count reconciliation; otherwise customers may need to re-enter their name/phone in D1. No automatic Firestore-to-D1 copy or dual-write exists.
- Worker API remains disabled; no Cloudflare resource, deployment, paid service, routing provider, Razorpay secret, live payment, DNS change, Firestore mutation/deletion, or production cutover has occurred.


## Firestore migration preflight progress — 2026-12-18
- Added a read-only Firestore export utility with an explicit `--confirm-read-only` gate, fixed collection allowlist, paginated NDJSON snapshots and a count manifest.
- Added a validation-only D1 migration preflight with no D1 connection or write path, plus synthetic fixture tests.
- Added operator documentation for least-privilege credentials, private local export handling, count/ID validation and the remaining mapping review.
- This is not yet a true row-by-row D1 import dry run. Exact D1 row mapping is intentionally deferred until redacted real-world source shapes can be reviewed. No Firestore export was executed and no D1/Cloudflare resources were contacted.


## Firestore preflight hardening (2026-12-18)
- Hardened the existing read-only exporter: it refuses repository-local output and non-empty export directories, uses unique temporary output by default, applies owner-only directory/file permissions, and encodes Firestore Timestamp, GeoPoint, DocumentReference and byte values explicitly.
- Hardened the existing validation-only dry run: duplicate IDs are all excluded from candidate rows; minimum checks now include ride departure and SOS role, plus supported user roles and goods-vehicle status/capacity.
- Added a synthetic duplicate-ID regression test. The full GitHub Actions run for this change is queued/pending; do not treat it as passing until the run completes.
- No actual Firestore export has been run: this environment does not hold the user's Google Application Default Credentials, and private customer data must remain on the user's trusted machine. No D1 binding or Cloudflare resource was contacted.

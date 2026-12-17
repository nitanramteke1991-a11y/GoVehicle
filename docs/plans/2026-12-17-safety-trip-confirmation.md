# GoVehicle Safety and Trip Start Confirmation Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enforce customer-approved trip starts and improve SOS, emergency-contact, and user-controlled SMS/WhatsApp safety flows across the GoVehicle Customer, Driver, and Admin portals.

**Architecture:** Extend the existing Firebase/Firestore booking state machine and security rules rather than creating a parallel booking system. Keep SOS in the existing `sosAlerts` collection and extend the current `safety-sos.js` module and portal markup. Implement SMS and WhatsApp as explicit user-initiated share intents; do not add paid messaging APIs or background push in this scope.

**Tech Stack:** Vanilla JavaScript, Firebase compat Auth/Firestore SDK, Firestore Security Rules, Node.js built-in test runner, Firebase Emulator Suite, GitHub Actions.

## Global Constraints

- A trip must not transition from `accepted` to `started` until the customer explicitly confirms the current start request.
- Customer confirmation does not itself start the trip; the assigned approved driver must still press Start Trip.
- A driver cannot confirm on behalf of the customer or bypass a pending/declined decision.
- A stale confirmation must never authorize a newer request, a cancelled booking, or a reassigned booking.
- SOS creation remains available if GPS permission is denied, unavailable, or times out; location is optional.
- Only the signed-in account can create its own SOS record. Only Admin can read the global SOS queue and update alert status.
- Do not claim emergency services, SMS, or WhatsApp have been notified merely because a record was created or a composer opened.
- SMS and WhatsApp are separate actions. They open editable prefilled content; the user must press Send in the destination app.
- Provide a separate user-initiated Call 112 action.
- Do not add paid SMS gateways, WhatsApp Business API automation, paid AI APIs, or new paid infrastructure in this plan.
- Existing Admin browser notifications are not background/mobile push notifications. FCM/background push is out of scope.
- Preserve the existing project structure and avoid broad refactoring of the monolithic `app.js`.
- Validate every security-sensitive state transition with Firestore Emulator tests, not only UI tests.
- The current Android Driver project is a preliminary scaffold. This plan targets the existing web/PWA portals first; native Android parity is a later port after web behavior is verified.

---

## Repository observations and file responsibilities

Observed current files:
- `app.js`: existing authentication, booking creation/dispatch, booking status transitions, and customer/driver booking UI logic. Modify only the relevant booking lifecycle paths.
- `firestore.rules`: currently permits the assigned approved driver to change `accepted` directly to `started`; this is the security rule that must be replaced.
- `safety-sos.js`: existing SOS creation, emergency-contact profile read/save, optional geolocation, Admin queue, and Admin browser notifications.
- `customer.html`: Customer SOS controls and customer trip tracking area; add start-request response controls and sharing controls.
- `driver.html`: Driver trip list, Driver SOS controls, emergency-contact fields, and vehicle profile; add request/start controls and sharing controls.
- `admin.html`: Admin booking details and Safety page; surface start-confirmation state and improve SOS actions.
- `tests/firestore.rules.test.js`: Firestore rules emulator tests for booking and account permissions.
- `tests/safety-sos.test.js`: portal markup, SOS rules, and browser-notification structural tests.
- `tests/admin-booking-details.test.js`: Admin booking detail view tests.
- `package.json`: `npm test` runs the Node test suite; `npm run test:rules` runs Firestore rules tests in the emulator.

Proposed new files (create only if a focused module boundary is useful during implementation):
- `trip-start-confirmation.js`: pure state/transition helpers for start request IDs and view-state derivation; keep Firestore writes in the existing app integration unless a clean seam is needed.
- `tests/trip-start-confirmation.test.js`: focused unit and portal integration tests for the trip-start flow.
- `message-sharing.js`: pure message-template and SMS/WhatsApp intent URL helpers, separated from SOS and booking state.
- `tests/message-sharing.test.js`: focused message-content and intent URL tests.

## Task 1: Enforce the customer-approved trip-start state machine

**Files:**
- Modify: `firestore.rules`
- Modify: `app.js` (existing driver booking action and customer booking listener paths)
- Create: `trip-start-confirmation.js` (proposed; pure helpers only)
- Create: `tests/trip-start-confirmation.test.js` (proposed)
- Modify: `tests/firestore.rules.test.js`

**Interfaces:**
- Consumes: existing booking fields `customerId`, `assignedDriverId`, `status`, and existing approved-driver checks `isDriver()` / `isOnlineDriver()`.
- Produces: booking fields `startRequestId` (unique opaque ID for the current request), `startRequestAt`, `startRequestBy`, `customerStartDecision` (`pending`, `confirmed`, `declined`), `customerStartRespondedAt`, and `startedAt`.
- Proposed pure helper signatures:
  - `createStartRequestId(cryptoProvider)` returns a unique non-empty opaque string; implementation must fail closed if a secure random source is unavailable.
  - `getTripStartViewState(booking, viewerUid, viewerRole)` returns one of `driver-can-request`, `customer-pending`, `driver-waiting`, `driver-can-start`, `declined`, `started`, or `unavailable`.

- [ ] **Step 1: Add focused failing tests**

Add unit tests proving:
1. An accepted booking with no start request yields `driver-can-request` for its assigned driver.
2. A pending request yields `customer-pending` for its customer and `driver-waiting` for its assigned driver.
3. A confirmed current request yields `driver-can-start` only for the assigned driver.
4. A declined request yields `declined` and never `driver-can-start`.
5. A request ID mismatch or cancelled/reassigned booking yields `unavailable`.
6. Missing/invalid request ID generation fails closed rather than producing a predictable ID.

Add Firestore rules tests proving:
1. Assigned approved driver may create a start request only on their accepted booking.
2. Another driver and an unapproved driver cannot create a request.
3. Customer may confirm or decline only their own current pending request.
4. Customer cannot set `status: started`, assign a driver, change fare/route, or forge driver-owned fields.
5. Driver cannot set `customerStartDecision: confirmed`.
6. Driver cannot transition accepted to started without a matching confirmed request.
7. Driver can transition accepted to started only when the current request ID is confirmed.
8. A stale request ID, declined decision, cancelled booking, or changed assigned driver cannot authorize start.
9. Only the assigned driver may perform the final accepted-to-started transition.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test tests/trip-start-confirmation.test.js`

Expected: new unit tests fail because the helper/module and state derivation do not exist yet.

Run: `npm run test:rules`

Expected: new authorization tests fail against the current rule that allows direct driver start or because the new request/decision transitions are not yet defined.

- [ ] **Step 3: Implement the minimum state and rule behavior**

1. Add the pure helper module with secure request-ID generation and explicit state derivation. Do not put Firestore SDK calls in the pure helper.
2. Update the assigned-driver booking action to create a new request ID, set `startRequestAt` using Firestore server timestamp, set `startRequestBy` to the authenticated UID, and set `customerStartDecision` to `pending`. Keep booking `status` as `accepted`.
3. Add the customer response action to update only `customerStartDecision` and `customerStartRespondedAt` for the currently pending request. Bind the response to the current `startRequestId`; do not let the client submit a different ID.
4. Update Firestore rules so only the assigned approved driver can create/reset a request, only the booking customer can confirm/decline that current pending request, and only the assigned approved driver can set `status: started` after the current request is confirmed.
5. Require a new request ID for each new request. A prior confirmation must not carry forward when a new request is created.
6. Keep the existing `accepted -> started -> completed` progression, but remove the existing direct-start authorization path.
7. Keep GPS location writes allowed only after the booking is `started`, as the current rule intends.
8. Use server timestamps for request/response/start event times. UI must display pending, confirmed, declined, and started distinctly.
9. Do not add an Admin override in this first release; Admin can inspect state but normal start authorization remains customer + assigned driver controlled.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test tests/trip-start-confirmation.test.js`

Expected: all helper state and stale-request tests pass.

Run: `npm run test:rules`

Expected: all booking authorization tests pass, including denied direct-start, self-confirmation, stale-confirmation, and cross-account attempts.

- [ ] **Step 5: Run affected integration checks**

Run: `npm test`

Expected: the existing booking, live-tracking, Admin booking detail, and SOS tests continue to pass with the new status precondition.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add firestore.rules app.js trip-start-confirmation.js tests/firestore.rules.test.js tests/trip-start-confirmation.test.js
git commit -m "feat: require customer confirmation before trip start"
```

## Task 2: Add Customer, Driver, and Admin trip-start controls

**Files:**
- Modify: `customer.html`
- Modify: `driver.html`
- Modify: `admin.html`
- Modify: `app.js`
- Modify: `tests/trip-start-confirmation.test.js`
- Modify: `tests/admin-booking-details.test.js`

**Interfaces:**
- Consumes: Task 1 booking fields and `getTripStartViewState(booking, viewerUid, viewerRole)`.
- Produces: Customer actions `Confirm Start` and `Not Yet / Decline`; Driver actions `Request Trip Start` and `Start Trip`; Admin read-only start-request/decision details.

- [ ] **Step 1: Add failing portal tests**

Add assertions proving:
1. Customer portal includes an accessible pending start-request area with Confirm and Decline actions.
2. Driver portal includes separate Request Trip Start and Start Trip actions.
3. Driver Start Trip action is not shown/enabled while the customer decision is pending or declined.
4. Customer sees request state and driver/booking context; no response is represented as pending, not as confirmation.
5. Admin booking detail shows request time, decision, and start time when available.
6. Cancelled or reassigned booking hides/disables stale response actions.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test tests/trip-start-confirmation.test.js tests/admin-booking-details.test.js`

Expected: new markup and integration assertions fail because the portal controls and status rendering are not yet present.

- [ ] **Step 3: Implement the portal interactions**

1. In Driver booking cards, show Request Trip Start for the assigned accepted booking. After request creation, show waiting state and disable duplicate request submission while the current request is pending.
2. In Customer booking/trip area, show the pending request for the matching booking, with clear Confirm Start and Not Yet / Decline actions. Confirm/decline writes only the current request decision.
3. After customer confirmation, show the driver Start Trip action. Driver presses it to perform the final status transition; customer confirmation alone must not start the trip.
4. On customer decline, show the driver a declined state and keep the trip unstarted. Do not silently re-request; allow a fresh request only through the explicit driver action and new request ID.
5. On offline customer app, keep the request pending in Firestore. On next login/open, the Customer app must render the pending request from the booking listener. Do not promise an immediate background notification.
6. In Admin booking details, display the current request/decision state and timestamps without exposing a control that can impersonate customer confirmation.
7. Provide Marathi-first labels and `aria-live` status text. Buttons must have explicit loading, success, and failure feedback.
8. Keep the existing booking cards, map, and live tracking behavior intact. Live tracking should begin only after the booking is actually `started`.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test tests/trip-start-confirmation.test.js tests/admin-booking-details.test.js`

Expected: portal controls, status rendering, and Admin read-only details tests pass.

- [ ] **Step 5: Run the affected integration checks**

Run: `npm test && npm run test:rules`

Expected: all Node tests and Firestore emulator authorization tests pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add customer.html driver.html admin.html app.js tests/trip-start-confirmation.test.js tests/admin-booking-details.test.js
git commit -m "feat: add customer trip start approval screens"
```

## Task 3: Harden the existing SOS and emergency-contact workflow

**Files:**
- Modify: `safety-sos.js`
- Modify: `customer.html`
- Modify: `driver.html`
- Modify: `admin.html`
- Modify: `firestore.rules`
- Modify: `tests/safety-sos.test.js`
- Modify: `tests/firestore.rules.test.js`

**Interfaces:**
- Consumes: existing `users/{uid}` emergency-contact fields `emergencyContactName` and `emergencyContactPhone`; existing `sosAlerts` collection and Admin status values.
- Produces: shared emergency-contact setup for Customer and Driver; one-time optional SOS location; explicit Call 112 link; Admin map link and status/audit metadata.

- [ ] **Step 1: Add failing SOS tests**

Add tests proving:
1. Customer and Driver each have emergency-contact name/phone controls and save status feedback.
2. SOS confirmation explains that the alert is visible to Admin and does not automatically notify the contact or emergency services.
3. GPS denied/unavailable/timeout still allows SOS creation with `location: null` or omitted location.
4. Successful SOS confirmation says the alert was recorded for Admin, not that SMS/contact/112 was notified.
5. Call 112 is a separate `tel:112` action.
6. Admin displays GPS map link only when valid coordinates exist; otherwise it states GPS unavailable.
7. Only Admin can read the global SOS queue and update allowed status fields; unrelated users cannot read it.
8. Customer and Driver cannot edit another account's emergency contact fields.
9. Existing browser notification tests continue to describe foreground/browser notifications only.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test tests/safety-sos.test.js`

Expected: new driver contact, call-112, and consent/copy assertions fail where the current UI is incomplete.

Run: `npm run test:rules`

Expected: any new profile/SOS authorization assertions fail until the matching rules are present.

- [ ] **Step 3: Implement the SOS workflow improvements**

1. Refactor the shared contact read/save path so Customer and Driver use their own authenticated profile document and both receive consistent success/error states.
2. Preserve the current 10-digit phone check already used by the UI and Firestore rule. Do not expose profile contact fields to other customers or drivers.
3. Keep the pre-submit confirmation prompt. Its text must explain that the SOS alert and available contact/location details will be visible to GoVehicle Admin.
4. Keep location retrieval best-effort with the existing timeout. If unavailable, continue SOS creation without coordinates.
5. On success, say only that the SOS alert was recorded for Admin; include a reminder to call 112 in urgent danger.
6. Add a separate `tel:112` action to Customer and Driver SOS panels.
7. Keep Admin statuses `open`, `acknowledged`, and `resolved`. Record `resolvedAt` when resolving. If adding `adminNote` or an acknowledgement timestamp, extend the rules allowlist and tests in the same change.
8. Show account role, account name/email, contact phone, alert status, alert time, and a map link only when valid coordinates are present.
9. Prevent duplicate clicks while an SOS request is in flight; re-enable after success/failure so a later genuine emergency can still be reported.
10. Do not add FCM, background push, automatic calls, or automatic SMS.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test tests/safety-sos.test.js`

Expected: customer/driver contact controls, optional location, truthful success copy, Call 112, and Admin queue tests pass.

Run: `npm run test:rules`

Expected: SOS ownership and Admin-only access tests pass.

- [ ] **Step 5: Run the affected integration checks**

Run: `npm test && npm run test:rules`

Expected: all current booking, SOS, Admin, and Firestore rules tests pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add safety-sos.js customer.html driver.html admin.html firestore.rules tests/safety-sos.test.js tests/firestore.rules.test.js
git commit -m "feat: improve customer and driver SOS safety"
```

## Task 4: Add editable user-controlled SMS and WhatsApp sharing

**Files:**
- Create: `message-sharing.js` (proposed pure templates and URL helpers)
- Create: `tests/message-sharing.test.js` (proposed)
- Modify: `customer.html`
- Modify: `driver.html`
- Modify: `admin.html`
- Modify: `app.js` (only event-specific share button wiring)
- Modify: `safety-sos.js` (SOS share action wiring)

**Interfaces:**
- Produces:
  - `buildShareMessage({eventType, language, booking, recipientRole, location})` returns a plain editable message string.
  - `buildSmsIntent(phone, message)` returns an `sms:` composer URL with encoded body.
  - `buildWhatsAppIntent(phone, message)` returns a WhatsApp Click-to-Chat URL with encoded phone and text.
- Event types: `booking-confirmation`, `driver-details`, `trip-status`, `sos`.
- Consumes: only already available booking/contact data; never invent missing names, routes, fares, or coordinates.

- [ ] **Step 1: Add failing helper and UI tests**

Add tests proving:
1. Marathi templates exist for booking confirmation, driver details, trip status, and SOS.
2. Missing optional fields are omitted cleanly rather than rendered as `undefined`, `null`, or fabricated values.
3. SMS URL correctly encodes the phone/body and uses the platform-supported SMS URI form.
4. WhatsApp Click-to-Chat URL correctly encodes phone/body.
5. SOS location link is included only when a valid location is available and the user selects location sharing.
6. Customer, Driver, and Admin relevant views expose separate SMS and WhatsApp controls.
7. UI wording says the composer opens for review; it does not claim the message has been sent.
8. No direct network call or paid messaging API is used.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test tests/message-sharing.test.js`

Expected: helper tests fail because the module and share controls do not yet exist.

- [ ] **Step 3: Implement templates and user-initiated composers**

1. Add pure message templates with Marathi-first wording for the four approved event types.
2. Include only recipient-appropriate details. Customer messages must not expose internal Admin notes; driver messages must not expose another customer's private contact data.
3. Build SMS and WhatsApp intent URLs using URL encoding. Do not send messages in JavaScript or claim delivery.
4. Add separate SMS and WhatsApp actions to the relevant Customer, Driver, and Admin event views.
5. Before opening the SOS share composer, let the user review whether the optional location link is included.
6. Where the device/browser cannot open the chosen app, show the message in an editable text area with a Copy action and a clear manual-send instruction.
7. Show neutral copy such as “संदेश तपासून संबंधित ॲपमधून Send करा.” Do not show “SMS sent” or “WhatsApp sent” after opening a composer.
8. Keep message generation independent from Firestore writes so a share action cannot alter booking/SOS status.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test tests/message-sharing.test.js`

Expected: template, URL encoding, optional-field, and UI assertions pass.

- [ ] **Step 5: Run the full integration checks**

Run: `npm test && npm run test:rules`

Expected: all Node tests and Firestore emulator tests pass; no existing booking or SOS behavior regresses.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add message-sharing.js tests/message-sharing.test.js customer.html driver.html admin.html app.js safety-sos.js
git commit -m "feat: add editable SMS and WhatsApp sharing"
```

## Final verification and release gate

After all four tasks are independently reviewed and committed:

1. Run `npm test`; expected outcome is every test in the package script passes.
2. Run `npm run test:rules`; expected outcome is all Firestore Emulator authorization tests pass.
3. Run the existing GitHub Actions workflows for customer booking tests and Firestore rules emulator; expected outcome is green checks.
4. Manually verify on Android Chrome/PWA using separate Customer, Driver, and Admin accounts:
   - driver request -> customer confirm -> driver starts;
   - customer decline -> driver remains blocked;
   - customer offline -> request remains pending and appears after reopening;
   - stale request/cancel/reassignment -> confirmation is rejected;
   - SOS with GPS allowed and denied;
   - Admin acknowledges/resolves SOS;
   - Call 112 opens the phone dialer without placing an automatic call;
   - SMS and WhatsApp open editable composers and require the user's Send action.
5. Verify Admin browser notifications only while the Admin portal is open and permission is granted. Do not treat this as push notification testing.
6. Verify deployed GitHub Pages behavior after CI deployment; do not claim production completion based only on unit tests.
7. Do not package or claim three native APKs from this work. Native Android parity is a separate later milestone.

## Unresolved implementation seams

These do not change the approved user-facing behavior, but must be verified during implementation:
- Confirm the exact booking update/listener call sites in `app.js` before editing; avoid unrelated changes to the monolithic file.
- Confirm the browser/device SMS URI format on Android Chrome and the WhatsApp installed/not-installed fallback. Keep the manual editable-copy fallback available.
- Confirm whether Firestore rules can express the request/decision pairing and server-time invariants without a trusted server component. If not, pause and present the exact Cloud Function/deployment/billing requirement before changing architecture.
- Confirm current Firebase plan/quotas before any backend addition. This plan adds no paid messaging provider and no new paid AI service.
- Confirm the Admin status audit fields desired by the existing schema before adding fields beyond `resolvedAt`.

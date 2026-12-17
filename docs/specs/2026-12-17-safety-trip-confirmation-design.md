# GoVehicle Safety and Trip Start Confirmation Design

- **Date:** 2026-12-17
- **Status:** Design approved by product owner; implementation not started
- **Scope:** Customer, Driver, and Admin web/PWA portals; future native Android apps must follow the same rules.
- **Related existing modules:** `safety-sos.js`, `firestore.rules`, `live-tracking.js`, `customer.html`, `driver.html`, `admin.html`

## 1. Goals

1. A driver must not be able to start a trip until the customer explicitly confirms the start request in the Customer app.
2. Customers and drivers must be able to raise an SOS alert to the Admin safety queue.
3. The SOS workflow must make emergency contact sharing clear and user-controlled; the app must never claim that an SMS or WhatsApp message was sent automatically.
4. Keep the first implementation within the existing Firebase/web-app stack and avoid introducing a paid SMS/WhatsApp API or paid AI service.
5. Keep the Customer, Driver, and Admin experiences consistent across web/PWA and future native Android apps.

## 2. Current implementation facts

- `safety-sos.js` already lets a signed-in customer or driver create an SOS record in `sosAlerts`.
- The existing SOS record includes account/role, emergency contact details, optional GPS coordinates, status, and creation time.
- The Admin portal reads the SOS queue and can move an alert through `open`, `acknowledged`, and `resolved`. Browser notifications are available while the Admin page is active and permission is granted.
- Current SOS code explicitly tells the user that an emergency contact SMS is **not** sent automatically and advises calling 112 for urgent help.
- Customer emergency-contact details are currently stored on the user's Firestore profile. Driver SOS reads the driver's profile contact fields; the driver-facing contact setup experience must be verified/added as part of implementation.
- Current Firestore booking rules permit an assigned driver to change a booking directly from `accepted` to `started`. This permission must be replaced by the customer-confirmation workflow; otherwise the new safety requirement is not enforced.
- The current Admin browser notification is not a background/mobile push notification. No FCM push delivery is included in this design.

## 3. Trip Start Confirmation — Option B

### 3.1 User flow

1. A customer books a ride and a driver accepts it. The booking remains `accepted`.
2. When the driver reaches the pickup point and is ready, the driver taps **Request Trip Start**.
3. The booking remains unstarted. A start-confirmation request is recorded and shown in the Customer app.
4. The Customer app shows the trip/driver context and two clear actions: **Confirm Start** and **Not Yet / Decline**.
5. If the customer confirms, the booking records the customer's decision. The assigned driver can then tap **Start Trip**; only then may the booking status become `started`.
6. If the customer declines, the booking remains unstarted and the driver sees that the customer did not approve the start.
7. If the customer does not respond, the request remains pending. The driver cannot bypass the confirmation.
8. Admin can inspect the booking's start-request and customer-decision state for support and dispute handling.

### 3.2 Suggested booking fields

Use a small, explicit set of fields on the existing booking document; final field names should be kept consistent across UI, rules, and tests:

- `startRequestAt`: server timestamp written when the assigned driver requests a start.
- `startRequestBy`: assigned driver's UID.
- `customerStartDecision`: `pending`, `confirmed`, or `declined`.
- `customerStartRespondedAt`: server timestamp when the customer responds.
- `startedAt`: timestamp recorded when the trip is actually started.
- Existing `status` remains `accepted` until the driver's final start action is authorized; then it becomes `started`.

A new request resets the decision to `pending`. The driver must not be able to set `customerStartDecision` to `confirmed`. The customer must not be able to change the assigned driver, fare, route, or trip status through this flow.

### 3.3 Authorization and state rules

- Only the assigned, approved driver may create a start request for that booking.
- Only the booking's `customerId` may confirm or decline the pending request.
- Only the assigned, approved driver may transition `accepted` to `started`, and only when the existing booking contains a valid customer confirmation for the current request.
- A confirmation for an older request must not authorize a later request. Implementation must bind the decision to the current request timestamp or request identifier.
- Customer confirmation must not itself start the trip; the driver still performs the explicit Start Trip action.
- Admin retains its existing administrative access, with any exceptional override separately audited and not silently included in the normal flow.
- Firestore rules must use field allowlists and validate ownership, state transitions, timestamps, and request/decision pairing. Tests must prove that a driver cannot self-confirm or start without customer approval.
- If Firestore rules cannot securely express a required invariant, use a trusted server-side Firebase component only after its availability, billing, and deployment requirements are reviewed. Do not weaken the rule to make the UI work.

### 3.4 Edge cases

- Customer app is closed/offline: request stays pending; driver cannot start. On next app open, the Customer app loads the pending request.
- Customer declines: no trip start; driver is shown the decline and must contact the customer or Admin through normal support.
- Duplicate taps/retries: actions must be idempotent and must not create conflicting requests.
- Booking cancelled or reassigned: any old start request/confirmation becomes invalid.
- GPS unavailable: it does not block customer confirmation; location is optional and permission-dependent.
- Scheduled booking: the same confirmation rule applies when the driver is ready to begin the actual trip, not merely when the booking is accepted.

## 4. SOS and Emergency Safety

### 4.1 Customer and Driver experience

- Show a clearly identifiable SOS action in both Customer and Driver portals.
- Before creating an SOS record, show a confirmation prompt explaining that the alert and available account/contact/location information will be visible to GoVehicle Admin.
- Request the device's current location only with browser/device permission. If permission is denied, times out, or location is unavailable, still allow the SOS record to be submitted without coordinates.
- After successful creation, show a clear confirmation that the alert was recorded for Admin. Do not say that emergency services or the emergency contact have been notified.
- Provide a separate **Call 112** action for urgent emergencies. The user must initiate the call through the device.
- Provide emergency-contact name/phone settings for both customer and driver profiles. Validate Indian 10-digit mobile numbers for the initial release; do not expose contact details to other customers/drivers.
- Preserve the existing Admin SOS queue and statuses: `open`, `acknowledged`, and `resolved`.

### 4.2 Admin safety queue

- Admin can view SOS role, account identity, emergency contact details, alert time, optional location, and current status.
- If coordinates exist, show a map link. If not, clearly show that GPS location was unavailable.
- Admin can acknowledge and resolve alerts. Resolution should record a timestamp; an optional admin note may be supported if the current schema/rules permit it.
- Keep the current browser notification behavior for new alerts while the Admin portal is open and browser permission is granted.
- Do not describe browser notifications as push notifications. Background/mobile push (such as FCM) is a separate future capability and is out of scope here.

### 4.3 SOS privacy and abuse controls

- Only the signed-in account may create an SOS record for itself.
- Only Admin may read the global SOS queue and update alert status.
- Do not store continuous GPS history in the SOS record. Store only the one-time location captured for that SOS action, if available.
- Do not place emergency contact numbers or precise coordinates in public URLs, analytics events, or user-visible logs.
- Prevent duplicate accidental submissions with a short UI loading/disabled state; do not block a genuine later SOS event.
- Keep a minimal audit trail for Admin status changes.

## 5. SMS and WhatsApp — user-controlled sharing

The product owner approved separate SMS and WhatsApp sharing actions across relevant Customer, Driver, and Admin screens.

- Provide separate **SMS** and **WhatsApp** buttons where a shareable event is available: booking confirmation, driver details, trip status, and SOS.
- Prepare concise Marathi message templates. Include only the information appropriate to the recipient and event.
- Open the device SMS composer or WhatsApp Click-to-Chat with a prefilled message. The user can review and edit it, then must tap Send inside that app.
- Where supported, use platform intents/links; provide a clear fallback message if the target app is unavailable.
- Include a Google Maps location link in an SOS share message only when a valid location is available and the user chooses to share it.
- Never automatically send a message, never claim it was sent merely because the composer opened, and never use an undocumented WhatsApp/SMS API.
- No paid SMS gateway, WhatsApp Business API, or recurring messaging subscription is part of this scope. Carrier SMS charges/data charges may still apply.

## 6. Cost and dependency boundaries

Included in the intended first implementation:
- Existing Firebase Authentication and Firestore.
- Existing web/PWA portals and browser/device capabilities.
- User-initiated SMS/WhatsApp share intents.
- Existing Admin browser notifications.

Not included without a separate approval:
- Paid SMS gateway or WhatsApp Business API automation.
- FCM/background push delivery and any required setup/quotas.
- Paid third-party AI APIs.
- Any new paid backend service or Cloud Function deployment. If a trusted server-side component proves necessary for secure enforcement, pause and present its cost/deployment implications before enabling it.

Firebase usage remains subject to the project's current plan, quotas, and usage. “No new paid API” does not guarantee that unlimited Firebase usage is free.

## 7. Accessibility and UX requirements

- All safety actions must have readable labels, sufficient contrast, and large touch targets.
- Confirm/decline actions must be visually distinct and understandable in Marathi.
- Do not rely on color alone to communicate pending, confirmed, declined, open, acknowledged, or resolved states.
- Show loading, success, and failure states. A network failure must never be presented as a successful SOS or trip start.
- Provide Marathi-first copy; retain the app's existing language conventions where translations are available.

## 8. Acceptance criteria

### Trip start
- [ ] Assigned driver can request trip start while booking is accepted.
- [ ] Customer sees the pending request and can confirm or decline.
- [ ] Driver cannot start before customer confirmation.
- [ ] Customer cannot confirm a request that is stale, cancelled, or belongs to another booking.
- [ ] Only the assigned driver can complete the final start action.
- [ ] Duplicate requests and retries do not create inconsistent state.
- [ ] Firestore emulator/security tests cover allowed and denied transitions.
- [ ] Customer, Driver, and Admin views show consistent state.

### SOS
- [ ] Customer and Driver can create an SOS alert.
- [ ] SOS can be created when GPS is unavailable, with location omitted.
- [ ] Admin alone can read the global alert queue and update status.
- [ ] Admin can acknowledge and resolve an alert.
- [ ] The UI clearly states that SMS/WhatsApp is not automatically sent.
- [ ] Call 112 is a separate user-initiated action.
- [ ] Emergency contact details are editable by both Customer and Driver and remain private.
- [ ] Existing SOS tests are updated and all relevant tests pass.

### SMS/WhatsApp sharing
- [ ] Separate SMS and WhatsApp actions open prefilled editable content.
- [ ] User must explicitly send from the destination app.
- [ ] The app never reports a message as sent merely because the composer opened.
- [ ] SOS location is included only when available and intentionally shared.

## 9. Rollout sequence

1. Implement and test the booking start-request/confirmation state machine and Firestore authorization first.
2. Implement Customer, Driver, and Admin UI states and regression tests.
3. Review and improve the existing SOS contact setup and Admin queue without removing working SOS behavior.
4. Add user-controlled SMS/WhatsApp message composers and copy templates.
5. Run Firestore Emulator tests, unit tests, and browser/PWA regression checks.
6. Only after the web/PWA flows are verified, port the same rules and UX to the separate native Android apps.

## 10. Explicit non-goals

- This document does not implement any code or change Firebase rules.
- This document does not promise automatic SMS, WhatsApp, emergency-service dispatch, or background push notifications.
- This document does not authorize paid messaging, paid AI, or new paid infrastructure.
- This document does not claim the three native Android apps are complete.
- This design covers only the Safety and Trip Start Confirmation subsystem; Goods, payments, driver wallet, analytics, and other feature groups require their own reviewed designs.

## 11. Open implementation checks

Before coding, inspect the current booking write paths in `app.js`, the full booking schema, all Firestore rules tests, and the Admin booking-detail UI. Confirm whether a request ID is needed to prevent stale confirmations. Confirm the current Firebase plan and whether any trusted server-side enforcement is required. Do not start implementation until this design document has been reviewed and accepted.

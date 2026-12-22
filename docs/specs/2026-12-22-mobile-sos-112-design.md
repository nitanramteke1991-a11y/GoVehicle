# GoVehicle Mobile SOS and 112 — Design

Date: 2026-12-22
Branch: `flutter-v2-foundation`

## 1. Goal and scope

Add two focused safety capabilities to the existing Customer, Driver and Admin Flutter apps:

1. A user-initiated **Call 112** action that opens the device dialer with 112. The app will not place a call automatically.
2. A push notification to signed-in Admin app devices when a new mobile SOS alert is created.

Keep the existing web-portal SOS/browser-notification behavior intact. Do not add paid SMS, WhatsApp automation, paid Cloud Functions, or background location collection for SOS. The existing Firestore SOS alert remains the authoritative record.

## 2. Current project facts

- Flutter app uses Firebase Core/Auth/Firestore and has Customer, Driver and Admin flavors built by GitHub Actions.
- Android project files are generated during the APK workflow; manifest permissions are currently injected by that workflow.
- Existing mobile SOS writes a record to `sosAlerts`; Firestore rules restrict reads to Admin.
- Existing web portals already expose `tel:112` and browser Notification API behavior. This design adds equivalent mobile behavior; it does not replace the web implementation.
- Root Node project already depends on `firebase-admin` and uses Netlify Functions. The existing payment API uses server-side Firebase service-account configuration. No service-account key may be embedded in an APK or committed to Git.
- Firebase Cloud Functions are intentionally absent from `firebase.json`; do not introduce them for this feature.

## 3. Recommended architecture

### A. Call 112 from the mobile SOS panel

- Add a clearly labelled `112 वर कॉल करा` action to the existing Customer and Driver SOS dialog/panel.
- Use Android's dialer handoff (a `tel:112` URL) so the person can review and initiate the call.
- Do not request direct-call permission and do not start a call automatically.
- Show a short Marathi explanation that this opens the phone dialer and the user must tap Call.
- Handle devices where the dialer cannot be opened with a visible error message.

### B. Admin mobile push notifications

- Add Firebase Messaging to the Flutter app and initialize it only after Firebase initialization.
- Request notification permission contextually in the Admin app; do not block login or core app use if permission is declined.
- Register the current Admin device's FCM token in a dedicated Firestore collection, scoped to the authenticated Admin UID. Refresh/update the token when Firebase reports token rotation; remove or deactivate it on logout where possible.
- Add a Netlify Function endpoint (proposed route: `/api/sos/notify`). The mobile app calls it after the SOS document is successfully created, passing the alert ID and Firebase ID token.
- The server verifies the Firebase ID token, confirms the caller has the Admin notification recipient role only for token registration operations, and independently loads the SOS alert by ID. For notification dispatch, the caller must be the owner of that newly created alert; the server must never trust client-supplied contact details, alert status, or recipient tokens.
- The server reads active Admin device tokens with Firebase Admin SDK and sends a data+notification message through FCM. Invalid/unregistered tokens are marked inactive. Notification payload contains only a minimal alert reference and generic text; no emergency contact phone, precise location, or other sensitive data.
- The Admin app handles notification taps by opening the SOS alert queue/detail. The Firestore alert remains the source of truth if delivery is delayed or unavailable.
- Use the existing Netlify Functions deployment and server-side Firebase service-account secret. Never expose service-account JSON, private keys, or Admin FCM tokens in client code or logs.

### C. Firestore security

- Add a narrowly scoped Admin-device-token collection.
- Only an authenticated Admin may create/update/delete their own device-token records; only Admin may read the collection. Validate the allowed fields and owner UID.
- Keep existing `sosAlerts` create/read/update restrictions. Do not broaden customer or driver access to the SOS queue.
- The notification endpoint must verify Firebase ID tokens and fetch alert/token data server-side. Do not accept a raw FCM token list or alert content from the caller.

## 4. Error handling and privacy

- If 112 dialer handoff fails, show an actionable message; do not imply a call was placed.
- If notification permission is denied, keep SOS submission working and show Admin that push notifications are disabled on that device.
- If FCM or Netlify is temporarily unavailable, preserve the SOS Firestore record and show a non-misleading status. Do not roll back the emergency alert because push delivery failed.
- Avoid duplicate pushes on repeated requests by recording a server-side notification dispatch marker/claim for each alert. The implementation must make retries idempotent.
- Do not include phone numbers, exact GPS coordinates, payment details, or account identifiers in push payloads.
- Do not claim guaranteed emergency response or guaranteed push delivery.

## 5. Tests and acceptance criteria

### Flutter tests
- Customer and Driver SOS UI exposes a separate Call 112 action.
- The action requests a dialer handoff to `tel:112`; it does not request direct-call permission or claim the call was placed.
- Admin permission denial does not block sign-in, SOS queue access, or core app usage.
- Admin notification tap routes to the SOS queue.
- SOS record creation remains successful even if notification dispatch fails.

### Node/Backend tests
- Missing/invalid Firebase ID token is rejected.
- A caller cannot request notification for another user's alert.
- Server ignores caller-supplied tokens and alert details.
- Only Admin device tokens are selected.
- No phone number or location is included in the FCM payload.
- Duplicate notification dispatch for the same alert is idempotent.
- Invalid FCM tokens are deactivated without failing the SOS record.

### Firestore rules tests
- Non-Admin cannot register, read, modify, or delete Admin device tokens.
- Admin can manage only their own device-token records.
- Existing SOS alert permissions remain unchanged.

### Build and release
- Run focused tests first, then all Node tests, Firestore emulator rules tests, and Flutter tests.
- Build Customer, Driver and Admin APKs on `flutter-v2-foundation`.
- Verify the exact GitHub Actions run and all three release assets before sharing links.

## 6. Deployment prerequisites and cost notes

- Enable Firebase Cloud Messaging API for the existing Firebase project and verify the service account has the required messaging permission.
- Confirm the existing Netlify environment contains the server-side Firebase service-account JSON used by Firebase Admin SDK. Do not ask the user to paste secrets into chat or commit them.
- Netlify Free has usage/credit limits and can pause when limits are reached; this design reuses the existing deployment but does not promise unlimited free delivery.
- No paid SMS provider or Firebase Cloud Functions are required by this design.

## 7. Out of scope

- Automatic dialing of 112.
- Automatic SMS/WhatsApp to emergency contacts.
- Guaranteed emergency-service dispatch or response.
- Continuous or SOS-triggered background location sharing.
- Payment flow changes or production Razorpay activation.
- New subscription services.

## 8. Open implementation checks

Before coding, inspect the existing Node authentication helpers and Netlify function adapter, current Admin authentication claims, Flutter flavor configuration, and Android manifest-generation step. Reuse existing patterns where they meet the security requirements. If the current Firebase service account lacks FCM permission or Admin claims are not available to the server, stop and request the required owner-side setup rather than weakening authorization.

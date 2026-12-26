# GoVehicle Admin SOS background push setup

The code uses Firebase Cloud Messaging (FCM) Web Push for the Admin web/PWA portal. It does not send SMS/WhatsApp and does not place a service-account key in the browser or APK.

## One-time Firebase Console setup

1. Open Firebase Console and select project `govehicle-911c0`.
2. Open Project settings → Cloud Messaging.
3. Under Web Push certificates, generate a key pair if one does not exist.
4. Copy only the public key and set `window.GV_FIREBASE_VAPID_KEY` in `firebase-config.js` to that public key. Never put a private key or service-account JSON in this file.
5. Confirm Firebase Cloud Messaging API is enabled for the project.

## Backend secret

The existing GoVehicle backend uses `FIREBASE_SERVICE_ACCOUNT_JSON` for Firebase Admin SDK authentication. Keep that secret configured only in the trusted server runtime (Cloud Run / server environment). Never commit it, put it in GitHub source, or put it in an APK. The server account needs permission to send Firebase Cloud Messaging messages and access Firestore.

## Admin device opt-in

1. Deploy the updated backend API route `POST /api/notifications/send-sos` and static files on the same origin as the Admin portal.
2. Open `admin.html` on the Admin device using HTTPS.
3. Sign in with the Admin account and open the Safety / SOS page.
4. Tap Enable Notifications and allow browser notifications.
5. Keep the PWA/browser notification permission enabled. The device token is stored in the Admin-only `adminNotificationTokens` collection.

## Expected behavior and limits

- A Customer or approved Driver creates an SOS record. The authenticated backend verifies the record belongs to that account, then sends a data-only FCM message to opted-in Admin devices.
- The browser service worker displays the notification when the Admin page is in the background or closed, subject to browser/OS power and notification settings.
- If no Admin device has opted in, the SOS record is still saved and the API reports zero push recipients.
- This initial implementation sends only SOS alerts to Admin. It does not yet send booking-status notifications or native Android push to the Customer/Driver APK wrappers.
- Customer/Admin APKs currently launch Chrome Custom Tabs. Native app push requires separate Firebase Android app registrations for package IDs `in.govehicle.customer` and `in.govehicle.admin`, their matching `google-services.json` files, and native FCM integration.
- FCM itself has no per-message charge, but backend hosting, Firestore, network and Firebase usage may have costs. This is not a guarantee of zero operating cost.

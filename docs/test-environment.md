# GoVehicle isolated Test Environment

## Safety design
- Live mode remains the default and continues to use the existing production Firebase project.
- Test mode is enabled only by adding `?mode=test` to a portal URL.
- In test mode, the app reads only `GV_TEST_FIREBASE_CONFIG` from `test-firebase-config.js`. It never falls back to the live Firebase config. If the test config is missing or contains placeholders, Firebase initialization stays disabled.
- The entire Firebase project is isolated, so users, driver applications, bookings, and admin data are separate—not just bookings.

## One-time setup (manual Firebase Console step required)
1. Create a NEW Firebase project dedicated to testing (for example `govehicle-test-<unique-suffix>`). Do not select or reuse `govehicle-911c0`.
2. In the new project, add a Web App and copy its Firebase config into `test-firebase-config.js`, replacing every placeholder. Firebase web config/API key is a public client identifier; do not put service-account keys or private credentials in this file.
3. Enable Google sign-in in Authentication and add the GitHub Pages domain `nitanramteke1991-a11y.github.io` to Authorized domains.
4. Create the Firestore database in the test project and publish the repository's current `firestore.rules` to that TEST project only.
5. For Admin portal testing, grant the test admin account the custom claim `admin: true` using a trusted Admin SDK environment. Never expose a service-account private key in this repository or browser code. If this claim is not configured, the Admin portal correctly denies access.
6. Commit `test-firebase-config.js` after filling it in. The file contains public web-app configuration only. Do not commit private keys, service-account JSON, passwords, or tokens.

## Test URLs
- Customer: https://nitanramteke1991-a11y.github.io/GoVehicle/customer.html?mode=test
- Driver: https://nitanramteke1991-a11y.github.io/GoVehicle/driver.html?mode=test
- Admin: https://nitanramteke1991-a11y.github.io/GoVehicle/admin.html?mode=test

All three pages show a persistent TEST MODE banner. Normal URLs without `?mode=test` remain Live mode.

## Safe test sequence
1. Sign in with a dedicated test Gmail account as Customer and create a clearly labelled test booking.
2. Use a second dedicated test Gmail account to submit a Driver application.
3. Approve the test application from the Admin portal after configuring the test admin claim.
4. Sign in as the approved test Driver, go Online, accept the test booking, and move it through Started and Completed.
5. Verify the resulting documents only in the TEST project's Firestore console.

## Important limitations
- Creating the separate Firebase project, enabling Google sign-in, publishing test rules, and setting the test admin claim require actions in Firebase Console / a trusted Admin SDK environment; this repository change cannot perform those account-level actions.
- Do not use real customer data or real journeys in Test mode. Test mode does not create a payment or dispatch a real vehicle.
- Keep the Live URL (without `?mode=test`) for production operations.

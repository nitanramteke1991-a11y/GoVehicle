# GoVehicle Razorpay setup (Test Mode first)

## Cloud Run runtime secrets and environment variables

Configure these in Google Cloud Secret Manager and attach them to the GoVehicle Cloud Run service. Never commit them or paste secrets into chat. See `CLOUD_RUN_DEPLOYMENT.md` for deployment instructions.

- `RAZORPAY_KEY_ID`: Razorpay Test Mode Key ID
- `RAZORPAY_KEY_SECRET`: Razorpay Test Mode Key Secret
- `FIREBASE_SERVICE_ACCOUNT_JSON`: the complete Firebase service-account JSON for the same GoVehicle Firebase project
- `GOVEHICLE_COMMISSION_PERCENT`: optional platform commission percentage (defaults to 10; allowed range 0–30)

Use Preview and Development environments first. Do not add Live Mode credentials until the test flow has been reviewed.

## Flutter Android checkout

The Flutter Customer app now uses the same authenticated payment API:

- Add the Cloud Run service origin as a build-time Dart define: `--dart-define=PAYMENT_API_BASE_URL=https://YOUR_CLOUD_RUN_URL`.
- The app sends the signed-in Firebase ID token to `/api/payments/create-order`.
- Razorpay Checkout opens with the server-created order. The app sends the returned order/payment/signature fields to `/api/payments/verify-payment`.
- A booking remains unpaid if checkout is cancelled or fails; the customer can retry from My Bookings.
- The Flutter app never contains the Razorpay Key Secret or Firebase service-account JSON.

The Customer APK must be rebuilt with the real Cloud Run URL before payments can work. Do not enable live payments until the Cloud Run service has all required runtime secrets and the Test Mode flow has been verified.

## Payment endpoints

- `POST /api/payments/create-order` — requires a Firebase ID token and a bookingId owned by the signed-in customer. The server recalculates the fare using the server-side fare-pricing module and stored fare settings, then creates a Razorpay order.
- `POST /api/payments/verify-payment` — requires a Firebase ID token and verifies the Razorpay Checkout HMAC signature before marking the booking paid.

The Key Secret and Firebase service account stay server-side. The Key ID is returned to the customer checkout client.

## Important rollout notes

- The payment endpoints are a backend foundation; connect the Customer checkout UI and test the complete browser flow before enabling customer payments.
- New payment-required bookings must not be accepted by a driver until `paymentStatus` is `paid`. Enforce this in Firestore rules before production rollout.
- Owner settlement is recorded as a payable amount only. Automatic split settlement requires Razorpay Route/linked-account approval and a separately designed payout workflow.
- Add and verify Razorpay webhooks (with a separate webhook secret) before treating this as production-ready.
- Do not switch to Live Mode until Test Mode order creation, successful payment, failed payment, duplicate callback, and signature rejection tests pass.


## Alternative hosting without Google Cloud Billing

A Netlify Functions deployment is prepared in `netlify/` and configured by `netlify.toml`. Follow [NETLIFY_DEPLOYMENT.md](NETLIFY_DEPLOYMENT.md) to connect the `flutter-v2-foundation` branch, add server-only environment variables, and deploy.

After the Netlify site is deployed, add its base URL as the GitHub Actions repository variable `PAYMENT_API_BASE_URL`. The Customer APK workflow reads that variable at build time. The URL is public configuration; Razorpay Key Secret, webhook secret, and Firebase service-account JSON must remain in Netlify environment variables only.

Netlify Free currently has a monthly credit limit. It may pause after the included credits are exhausted, so validate usage and reliability before commercial launch. Do not use Render's Free web service as a production payments backend; its documented free instances are intended for testing and hobby projects.

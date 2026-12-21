# GoVehicle on Google Cloud Run

This branch adds a Cloud Run-compatible Node.js HTTP server for the existing static portals and Razorpay payment endpoints. It does not deploy anything and does not change the production `main` branch.

## Architecture

- Cloud Run serves `index.html`, `customer.html`, `driver.html`, `admin.html`, and the existing browser assets.
- The same origin handles `POST /api/payments/create-order` and `POST /api/payments/verify-payment`.
- Firebase Authentication remains the identity provider; the backend verifies Firebase ID tokens with Firebase Admin.
- Firestore remains the booking and fare-settings database.
- Razorpay credentials and the Firebase service-account JSON are runtime secrets, not source files.

## Required runtime configuration

Create these secrets in Google Cloud Secret Manager and grant the Cloud Run runtime service account permission to access them:

- `RAZORPAY_KEY_ID` — Razorpay Test Mode Key ID.
- `RAZORPAY_KEY_SECRET` — Razorpay Test Mode Key Secret.
- `FIREBASE_SERVICE_ACCOUNT_JSON` — service-account JSON for the GoVehicle Firebase project.
- `RAZORPAY_WEBHOOK_SECRET` — the webhook signing secret generated when you configure the webhook in Razorpay.

Set this ordinary environment variable on the service:

- `GOVEHICLE_COMMISSION_PERCENT` — optional, defaults to `10`; allowed range is 0–30.

Do not put secret values in GitHub, source files, Docker build arguments, or chat. Enter them directly in Secret Manager. Start with Razorpay Test Mode only.

## Deploy from a developer workstation

1. Install and authenticate the Google Cloud CLI.
2. Select the intended Google Cloud project and enable Cloud Run, Cloud Build, and Artifact Registry APIs.
3. Create the three Secret Manager secrets above and add their values through the Google Cloud Console.
4. Ensure the Cloud Run runtime service account has Secret Manager Secret Accessor on those secrets. The Firebase service account JSON supplied above must have only the Firebase permissions required by this backend.
5. From the repository root, deploy the current checked-out branch:

```sh
gcloud run deploy govehicle \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-secrets=RAZORPAY_KEY_ID=razorpay-key-id:latest,RAZORPAY_KEY_SECRET=razorpay-key-secret:latest,FIREBASE_SERVICE_ACCOUNT_JSON=firebase-service-account-json:latest,RAZORPAY_WEBHOOK_SECRET=razorpay-webhook-secret:latest \
  --set-env-vars=GOVEHICLE_COMMISSION_PERCENT=10
```

Use the actual Secret Manager secret names if they differ. The service is public because customers must load the web portals; payment endpoints still require a verified Firebase ID token.

## Pre-live validation checklist

- Open `/healthz` and confirm it returns `ok`.
- Open each portal: `/`, `/customer.html`, `/driver.html`, and `/admin.html`.
- Build the Flutter APKs with `--dart-define=PAYMENT_API_BASE_URL=https://YOUR_CLOUD_RUN_URL`; without this value the mobile app deliberately refuses to start checkout.
- Confirm unauthenticated payment API calls return HTTP 401.
- In Razorpay Test Mode, test order creation, successful payment, cancelled/failed payment, signature mismatch, duplicate verification, and retry behavior.
- Verify Firestore rules and booking ownership checks in a separate test Firebase project before production.
- In Razorpay Dashboard Test Mode, configure the webhook URL as `https://YOUR_CLOUD_RUN_URL/api/webhooks/razorpay`; subscribe to `payment.captured` and `order.paid`, then store the generated webhook secret as `RAZORPAY_WEBHOOK_SECRET` in Secret Manager.
- The webhook verifies the HMAC against the exact raw request body, checks the captured amount/currency/order against the booking, and records each Razorpay event idempotently. Test duplicate deliveries, invalid signatures, unmatched orders, and amount mismatches before production.
- Automatic vehicle-owner payouts are not implemented. The current payment code records the owner payable amount only; Razorpay Route/linked-account approval and payout implementation are separate work.
- Review Cloud Run billing, Secret Manager billing, Firebase usage, and Razorpay fees before public commercial launch.

## Scope and safety

This change only prepares the repository for Cloud Run. It does not create a Google Cloud project, create secrets, grant IAM permissions, deploy a service, change DNS, or enable live payments. Those actions require the owner's separate approval and access to the Google Cloud account.

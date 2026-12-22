# GoVehicle Razorpay API on Netlify (no Cloud Run billing)

This deployment option hosts the existing Razorpay API as Netlify Functions. It avoids creating a Google Cloud Run service or linking a Google Cloud Billing account. Firebase Authentication and Firestore remain the identity and booking systems.

## Free-plan limitations

Netlify's Free plan currently includes 300 credits per month and has a hard usage limit. When credits are exhausted, the site can pause until the next billing cycle. This is suitable for initial integration and Test Mode validation, not a guaranteed always-on production service. Review current Netlify pricing before public launch.

## Deploy from GitHub

1. Sign in at https://app.netlify.com/ using the account you want to own the GoVehicle deployment.
2. Choose **Add new project** / **Import an existing project** and connect GitHub.
3. Select `nitanramteke1991-a11y/GoVehicle`.
4. Select branch `flutter-v2-foundation` (do not select `main` unless the changes have been merged).
5. Keep the base directory empty. The repository's `netlify.toml` sets the publish directory to `netlify/public` and the functions directory to `netlify/functions`.
6. Choose the Free plan and deploy. The health endpoint can work before secrets are added; payment endpoints will remain unavailable until the runtime environment variables are configured. After adding them, trigger **Deploy site** again.

After deploy, copy the site's primary URL, for example `https://your-site-name.netlify.app`. Check `https://your-site-name.netlify.app/healthz`; it should return JSON with `"status":"ok"`.

## Add runtime environment variables

In Netlify: **Site configuration → Environment variables**. Add these variables with Functions runtime scope (or All scopes). Use Razorpay **Test Mode** credentials first.

- `RAZORPAY_KEY_ID` — Test Mode Key ID.
- `RAZORPAY_KEY_SECRET` — Test Mode Key Secret.
- `FIREBASE_SERVICE_ACCOUNT_JSON` — the complete service-account JSON for Firebase project `govehicle-911c0`, stored as a single-line JSON value.
- `RAZORPAY_WEBHOOK_SECRET` — webhook signing secret created in Razorpay Dashboard.
- `GOVEHICLE_COMMISSION_PERCENT` — optional; set to `10` initially.

Never place these values in GitHub source files, commit history, APKs, or chat. Save them only in Netlify's environment-variable settings. Redeploy after adding or changing variables.

## Connect the Flutter Customer APK

After the Netlify site URL is known:

1. Open the GitHub repository → **Settings → Secrets and variables → Actions → Variables**.
2. Add a repository variable named `PAYMENT_API_BASE_URL` with the Netlify site URL only, e.g. `https://your-site-name.netlify.app` (no trailing slash).
3. Run the **GoVehicle Flutter APKs** workflow on branch `flutter-v2-foundation`.
4. Install the new Customer APK and confirm unauthenticated calls to `/api/payments/create-order` return HTTP 401 before testing a signed-in customer flow.

The workflow reads this public base URL from the GitHub Actions variable. No Razorpay secret is passed to the Flutter build.

## Razorpay webhook

Configure the Test Mode webhook URL as:

`https://your-site-name.netlify.app/api/webhooks/razorpay`

Subscribe to `payment.captured` and `order.paid`. Put the webhook signing secret in the Netlify environment variable `RAZORPAY_WEBHOOK_SECRET`, then redeploy.

## Pre-live checks

- Verify `/healthz` returns HTTP 200.
- Verify `POST /api/payments/create-order` without a Firebase ID token returns HTTP 401.
- Test a real signed-in customer booking using Razorpay Test Mode.
- Test success, cancellation/failure, invalid signature, duplicate verification, webhook retry, and amount/order mismatch.
- Confirm unpaid bookings cannot be accepted by a vehicle owner.
- Do not enable Live Mode until the entire test flow and account-specific Razorpay fees have been reviewed.

This setup does not guarantee that Netlify's Free plan will be sufficient for commercial traffic. If the monthly credit limit is reached, requests may stop until the next cycle or plan upgrade.

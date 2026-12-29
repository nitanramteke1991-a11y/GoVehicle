# GoVehicle Cloudflare R2 private KYC setup

This feature stores driver KYC files in a **private** Cloudflare R2 bucket. Firebase ID tokens authenticate app users; the GoVehicle API validates each upload and writes the file to R2 using server-side credentials; Admin preview uses a short-lived, object-specific S3 presigned GET URL. No R2 credential is shipped in an APK.

## 1. Create a private bucket

1. Sign in to Cloudflare and open **R2 Object Storage**.
2. Create a Standard bucket, for example `govehicle-private-kyc`.
3. Keep the bucket private. Do not enable public access, an `r2.dev` public URL, or a public custom domain.
4. Note the Cloudflare Account ID and exact bucket name.

## 2. Create bucket-scoped S3 credentials

In R2, create an S3 API token / access key limited to this bucket with **Object Read & Write** permissions. Copy the Access Key ID and Secret Access Key once. Do not use a Cloudflare Global API Key, and never add these values to GitHub, Flutter source, Firebase config, or an APK.

## 3. Configure the GoVehicle API environment

In the Render service that hosts `https://govehicle-api-free.onrender.com`, add these environment variables:

- `R2_ACCOUNT_ID` — Cloudflare Account ID
- `R2_BUCKET_NAME` — private bucket name
- `R2_ACCESS_KEY_ID` — R2 S3 Access Key ID
- `R2_SECRET_ACCESS_KEY` — R2 S3 Secret Access Key

Save the environment and redeploy/restart the API. Keep the existing `FIREBASE_SERVICE_ACCOUNT_JSON` setting; the API uses it to verify Firebase ID tokens and read KYC metadata.

The Flutter apps must be built with the existing API URL define:
`--dart-define=PAYMENT_API_BASE_URL=https://govehicle-api-free.onrender.com`

## 4. Security model

- Bucket stays private; there is no public object URL.
- Driver upload: Firebase-authenticated driver only; the API reads a maximum 10 MiB request body, validates document type, extension and content type, then writes to R2. The R2 credentials never leave the server.
- Admin preview URL: Firebase token must carry the existing `admin: true` custom claim; the object key must match the selected driver's Firestore KYC metadata; 2-minute expiry.
- Maximum upload size is 10 MiB. Accepted formats are PDF, JPEG and PNG.
- R2 credentials exist only in the API environment, never in Customer, Driver or Admin APKs.

## 5. Cost and operations

R2 Standard currently includes 10 GB-month storage, 1 million Class A operations and 10 million Class B operations per month, with no R2 egress charge. Usage beyond the included allowance is billed. Monitor R2 usage and set account billing notifications/limits where available. Do not switch this bucket to Infrequent Access for KYC documents.

## 6. First end-to-end verification

After setting the four R2 variables and deploying the API:

1. Sign in to Driver App with a Google account whose Firestore `users/{uid}.role` is `driver`.
2. Upload a test JPG/PDF under 10 MiB.
3. Submit KYC and confirm the Firestore `driverKyc/{uid}.documents` values are opaque `driver-kyc/...` object keys, not URLs.
4. Sign in to Admin App using an account with the Firebase custom claim `admin: true`.
5. Open the pending KYC document preview. Confirm the image/PDF opens.
6. Try the same preview while signed in as a normal user; the API must return HTTP 403.
7. Confirm the bucket has no public access and the file cannot be opened through an unauthenticated public URL.

Do not upload real identity documents until these checks pass. If the API reports R2 is not configured, verify the four Render environment variables and redeploy.

# Worker API browser integration adapter

Status: the shared browser client is installed in the Customer, Driver, and Admin pages. It is intentionally **disabled** until the Worker URL and D1 database are provisioned and verified.

## Configuration

Edit `worker-api-config.js` only after the Cloudflare Worker is deployed and its D1 binding and secrets are ready:

- Set `baseUrl` to the verified HTTPS `workers.dev` URL.
- Set `enabled: true` only after health, CORS, Firebase token verification, D1 migrations, and role claims have been tested.
- Never put Razorpay secrets or service credentials in this file.

## Browser API

`worker-api-client.js` exposes `window.GoVehicleWorkerApi.createClient({ auth })`. It attaches the signed-in Firebase user's ID token to every request, sends JSON bodies, and preserves HTTP error status.

The adapter covers Customer booking/profile/history, Driver applications/availability/booking actions/GPS, Admin booking/driver/fare operations, Goods fleet approvals, and delivery receipt.

## Cutover boundary

The existing portal screens still use Firestore for their current workflows. The adapter is a tested integration layer, not a claim that the three portals have switched data stores. Do not enable it yet: no Cloudflare D1 database, Worker deployment, or verified Worker URL exists. Keep Firestore reads/writes active until each portal workflow has a tested Worker-backed replacement and a reconciled data migration.

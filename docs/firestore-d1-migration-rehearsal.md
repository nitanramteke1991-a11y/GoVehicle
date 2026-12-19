# Firestore to D1 migration rehearsal — safe preflight

## Current scope

This is **Phase 1: read-only snapshot + validation preflight**. It does not write to Firestore, connect to D1, generate SQL, or import records. The export is stored only on the operator's local machine. A true row-by-row D1 import preview is deliberately not claimed yet: it requires reviewing the actual source field shapes and resolving legacy-field mappings first.

The source allowlist is fixed to the eight collections inventoried for GoVehicle:

- `users`
- `bookings`
- `driverApplications`
- `fareSettings`
- `goodsVehicles`
- `rideOffers`
- `seatBookings`
- `sosAlerts`

## Before running

1. Use a trusted computer and a private local disk with enough free space.
2. Confirm the Firebase project ID from the existing GoVehicle Firebase configuration; do not guess it.
3. Authenticate with Google Application Default Credentials using an account that has **read-only Firestore access** (for example, the least-privilege Firestore Viewer role).
4. Do not grant Editor/Owner permissions for this export. Do not put service-account JSON, credentials, exports, or PII into GitHub.
5. Keep the existing Firestore database and security rules unchanged. Do not run any cutover or deployment commands.

## 1. Create a read-only local snapshot

From the repository root, use a new, private output folder each time:

```bash
gcloud auth application-default login
FIREBASE_PROJECT_ID="YOUR_EXISTING_FIREBASE_PROJECT_ID" \
GOVEHICLE_EXPORT_DIR="$HOME/govehicle-export-20261218-01" \
node scripts/export-firestore-for-d1.mjs --confirm-read-only
```

The script pages through the allowlisted collections (up to 400 documents per request), orders by document ID, and writes one NDJSON file per collection plus `manifest.json`. Files are created with owner-only permissions where supported. The script has no Firestore write calls. It refuses to write inside the Git repository, refuses to reuse a non-empty output directory, and creates owner-only files/directory permissions where supported. It serializes Firestore Timestamp, GeoPoint, DocumentReference and byte values explicitly. Choose a new private output directory for every snapshot.

The export includes profile/contact and booking data. Treat the entire folder as confidential personal data: do not email it, upload it to GitHub, or share it in chat. Store it encrypted and delete local copies only according to the operator's retention policy.

## 2. Run the validation-only import preflight

```bash
GOVEHICLE_EXPORT_DIR="$HOME/govehicle-export-20261218-01" \
node scripts/dry-run-import-d1.mjs --dry-run
```

The preflight checks:
- all eight expected collection files exist;
- each NDJSON line parses and identifies the expected collection/document ID;
- every occurrence of a duplicate document ID is excluded from candidate rows and flagged;
- minimum field groups for the current D1 target tables are present, including ride departure and SOS role fields;
- supported user roles, goods-vehicle status and capacity are checked;
- actual document counts match the export manifest.

It writes `d1-dry-run-report.json` in the same private folder. Exit code 0 means no preflight issues were detected; exit code 2 means the report contains issues. This is a **source-data integrity/count preflight**, not proof that every document can be inserted into D1.

## 3. Required review before a real D1 import preview

Do not proceed directly to a D1 write. First review representative, redacted document shapes locally and complete explicit per-collection mapping for:
- legacy field aliases and nested booking/profile payloads;
- Firestore Timestamp, GeoPoint, DocumentReference and other special values;
- nullable/required D1 columns, status normalization and ownership references;
- duplicate or conflicting IDs, orphaned references and unsupported documents;
- idempotent upsert keys and deterministic conflict policy.

The actual source records must never be pasted into GitHub issues, commits, PR comments, or this chat. Share only aggregate counts and redacted schema examples if further mapping review is needed.

A subsequent importer must have a separate dry-run mode that emits proposed D1 rows and reconciliation totals, and a separately gated write mode. Neither mode is implemented by this Phase 1 preflight. No remote D1 database is required or contacted here.

## 4. Verification

Run the automated checks from the repository root:

```bash
npm test
```

The migration preflight tests use synthetic fixture records only; they do not connect to Firebase or Cloudflare.

## Safety boundary

This rehearsal does not:
- change or delete Firestore records;
- create or modify a Cloudflare D1 database;
- deploy a Worker or change the GitHub Pages configuration;
- enable `worker-api-config.js`;
- perform Razorpay transactions or enable live payments;
- merge PR #34 or modify `main`.

Any actual import, Worker/D1 provisioning, production cutover, merge, or deployment requires a separate explicit approval.

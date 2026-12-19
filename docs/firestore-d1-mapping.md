# GoVehicle Firestore to Cloudflare D1 mapping (rehearsal)

Status: mapping specification and validation only. No Firestore writes, D1 writes, database provisioning, deployment, or cutover are performed by this document or the dry-run validator.

## Observed export

The read-only export contains 8 documents:
- `users`: 2
- `bookings`: 5
- `driverApplications`: 1
- `fareSettings`, `goodsVehicles`, `rideOffers`, `seatBookings`, `sosAlerts`: 0 each

## Confirmed source-to-target mapping

### users -> users
- document `id` / `data.uid` -> `uid` (must agree; verify before import)
- `data.email` -> `email`
- `data.role` -> `role` (`customer` or `driver`)
- `data.driverApproved` -> `driver_approved` (boolean to 0/1; absent means 0)
- `data.isOnline` -> `is_online` (boolean to 0/1; absent means 0)
- full `data` object -> `profile_json`, preserving optional profile fields
- encoded Firestore `createdAt.value` -> `created_at`
- encoded Firestore `updatedAt.value` -> `updated_at`

### bookings -> bookings
- document `id` -> `id`
- `data.customerId` -> `customer_uid`
- `data.assignedDriverId` -> `owner_uid` (null remains SQL NULL)
- `data.status` -> `status`
- full `data` object -> `booking_json`, preserving customerEmail, service, pickup, drop, date, time, vehicle, quantity, and original source fields
- encoded Firestore `createdAt.value` -> `created_at`
- source has no observed `updatedAt`; proposed initial `updated_at` = `created_at` (confirm before import)
- payment columns retain schema defaults; no historical payment state is inferred from these source fields

### driverApplications -> driver_applications
- document `id` -> `application_id`
- `data.ownerUid` -> `owner_uid`
- `data.status` -> `status`
- full `data` object -> `application_json`
- `data.createdAt.value` -> `created_at`
- `data.reviewedBy` -> `reviewed_by`
- `data.reviewedAt.value` -> `reviewed_at` when present; otherwise SQL NULL

## Cross-collection reference validation

The dry-run validator performs a read-only second pass after structural validation:
- each booking `customerId` must resolve to an eligible `users.uid`;
- a non-null booking `assignedDriverId` must resolve to an eligible user whose role is `driver`;
- each driver application's `ownerUid` must resolve to an eligible user whose role is `driver`.

A row with an unresolved or role-incompatible reference is excluded from `candidateRows` and reported by collection, source line, document ID, and field. Referenced UID values are not copied into the report. This is a source-snapshot check only; it does not inspect or write to D1.

## Collections with no exported documents

The current export has zero documents in `fareSettings`, `goodsVehicles`, `rideOffers`, `seatBookings`, and `sosAlerts`. Their D1 table targets are recorded in the validator, but no source-field mapping can be certified from empty collections. Do not synthesize records.

## Mandatory pre-import reconciliation

1. Confirm each users document ID equals `data.uid`.
2. Confirm every booking `customerId` and non-null `assignedDriverId` resolves to a users UID; report orphans rather than dropping them.
3. Confirm every driver application `ownerUid` resolves to a driver user.
4. Confirm the proposed booking `updated_at = created_at` fallback.
5. Check existing D1 IDs for collisions and choose an explicit idempotent import policy.
6. Preserve a private backup and run the import first against a disposable D1 database; compare row counts and selected non-sensitive fields.
7. Only after separate approval may a production D1 import or cutover be planned.

## Dry-run boundary

`scripts/dry-run-import-d1.mjs` validates the exported source shapes and manifest. It does not create SQL rows and does not prove foreign-key relationships or D1 import success.

# GoVehicle Goods Booking Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver secure goods booking across Customer, Driver/Vehicle Owner, and Admin portals, matching cargo weight to an Admin-approved and available goods vehicle.

**Architecture:** Add a separate `goodsVehicles` collection so one owner can manage multiple vehicles without changing the legacy single-vehicle profile. A shared pure model module will normalize capacity and match eligible vehicles; booking documents will reference the selected vehicle and repeat the security-critical capacity/owner identifiers so Firestore Rules can verify them against the vehicle document. Keep the existing `bookings`, fare settings, authentication, and portal architecture, extending them compatibly.

**Tech Stack:** Existing vanilla JavaScript, HTML/CSS, Firebase Authentication, Cloud Firestore, Firestore Rules Unit Testing, Node.js built-in test runner, GitHub Actions.

## Global Constraints

- Keep goods booking distinct from passenger ride and seat-share flows.
- Match only active, Admin-approved, available goods vehicles.
- A vehicle whose declared payload capacity is below cargo weight must never be offered or accepted.
- Reject missing, non-numeric, zero, or negative cargo weights and vehicle capacities.
- If no eligible vehicle exists, explain this clearly rather than suggesting an undersized vehicle.
- A driver may act only on bookings assigned or offered to that driver.
- Record cargo details, selected vehicle, fare estimate, booking status, and delivery confirmation consistently.
- Prevent duplicate or unauthorized delivery confirmation.
- Do not claim booking, payment, or delivery completion until the corresponding verified action succeeds.
- Do not introduce paid SMS, automatic payouts, paid third-party services, or unrelated platform features.
- Preserve legacy passenger booking, Share Ride, SOS, and trip-start confirmation behavior.
- Native Customer, Driver, and Admin APK packaging is out of scope.

---

### Task 1: Goods vehicle and cargo capacity model with Firestore enforcement

**Files:**
- Create: `goods-vehicle-model.js` — pure capacity parsing, normalization, vehicle matching, and booking-field helpers.
- Create: `tests/goods-vehicle-model.test.js` — focused unit tests.
- Modify: `booking-model.js` — include structured numeric cargo weight and selected goods vehicle fields without changing legacy ride payload defaults.
- Modify: `firestore.rules` — add `goodsVehicles` access rules and enforce selected-vehicle capacity/ownership/approval/availability on goods booking creation and acceptance.
- Modify: `tests/firestore.rules.test.js` — adversarial goods vehicle and booking authorization tests.
- Modify: `package.json` — include the new focused model test in `npm test`.

**Interfaces:**
- Consumes: existing `buildBookingPayload(input, now)`, `getBookingServiceType(booking)`, Firestore `isAdmin()`, `isDriver()`, and `isOnlineDriver()` helpers.
- Produces: `normalizeCapacityKg(value, unit)`, `normalizeCargoWeightKg(value, unit)`, `getEligibleGoodsVehicles(vehicles, cargoWeightKg)`, and `buildGoodsBookingFields(vehicle, cargo)`.
- Goods vehicle document contract: `ownerUid`, `vehicleType`, `registration`, `capacityKg`, `loadingAvailable`, `unloadingAvailable`, `availability`, `approvalStatus`, `createdAt`, `updatedAt`; Admin review metadata is stored separately on the same document.
- Goods booking contract: existing booking fields plus `goodsVehicleId`, `goodsVehicleOwnerUid`, `goodsDetails.weightKg`, and the existing cargo category/dimensions/loading fields.

- [ ] **Step 1: Add focused failing model and rules tests**

Add model assertions for preset capacity values (500 kg, 1,000 kg, 2,000 kg, 3,000 kg, 5,000 kg), custom kg/tonne conversion, exact-capacity match, over-capacity exclusion, and invalid/zero/negative/non-finite values. Add rules fixtures for pending, approved-available, approved-offline, and rejected vehicles. Assert that a customer cannot create a goods booking against an unapproved, unavailable, foreign-owned, or undersized vehicle, and cannot forge `goodsVehicleOwnerUid` or `weightKg` to evade the referenced vehicle's stored capacity.

- [ ] **Step 2: Verify the expected failures**

Run: `node --test tests/goods-vehicle-model.test.js`

Expected: the new module cannot be loaded and the new goods rules assertions fail because the goods vehicle contract is not implemented.

Run: `npm run test:rules`

Expected: the newly added goods security cases fail while the existing rules suite remains executable.

- [ ] **Step 3: Implement the minimum shared model and rules**

Implement kg as the canonical stored unit; support kg and tonne input conversion. Keep the model pure and independent of the DOM. Extend the booking payload only for `serviceType === "goods"`; preserve ride payload compatibility. Add `match /goodsVehicles/{vehicleId}` so the owner can create their own pending vehicle record, read their own record, and update only owner-editable fields; Admin alone can approve/reject or set review metadata. Goods booking creation must read the referenced vehicle with Firestore `get()` and verify its ID, owner UID, goods category, approved state, availability, and `capacityKg >= goodsDetails.weightKg`. Goods booking acceptance must be restricted to the referenced vehicle owner and re-check that vehicle remains approved and available. Do not allow a client to create an already accepted booking or alter protected vehicle identity/capacity/review fields after approval.

- [ ] **Step 4: Verify focused passes**

Run: `node --test tests/goods-vehicle-model.test.js`

Expected: all capacity conversion, boundary, invalid-input, and matching tests pass.

Run: `npm run test:rules`

Expected: all goods security tests pass; forged, foreign, unapproved, unavailable, and over-capacity attempts are denied; existing passenger, SOS, and trip-start rules tests remain green.

- [ ] **Step 5: Run affected integration checks**

Run: `node --test tests/booking-platform.test.js tests/goods-vehicle-model.test.js`

Expected: existing ride/goods payload compatibility tests and the new capacity-model tests pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add goods-vehicle-model.js booking-model.js firestore.rules tests/goods-vehicle-model.test.js tests/firestore.rules.test.js package.json
git commit -m "feat: add secure goods vehicle capacity model"
```

### Task 2: Driver vehicle-owner management and Admin verification

**Files:**
- Modify: `driver.html` — add a goods fleet section within the existing Vehicle page, preserving passenger vehicle controls.
- Modify: `admin.html` — add a Goods Vehicles review view within the existing Drivers/Admin navigation.
- Modify: `app.js` — implement owner-scoped goods vehicle create/list/update and Admin review actions using the shared model and Firestore.
- Modify: `tests/driver-application.test.js` — test goods vehicle form field presence and compatibility with existing Driver approval.
- Create: `tests/goods-vehicle-portal.test.js` — test portal controls, status rendering, and authorization-oriented UI states.

**Interfaces:**
- Consumes: `normalizeCapacityKg(value, unit)`, Firestore `goodsVehicles` contract from Task 1, current Google login, `driverProfileCache`, and `isAdmin()` rules enforcement.
- Produces: owner-scoped goods fleet records; Admin review states `pending`, `approved`, `rejected`, and `correction_required`; a stable goods vehicle identifier used by Customer booking.

- [ ] **Step 1: Add failing portal tests**

Assert that the Driver portal exposes goods-only vehicle category, registration, capacity value/unit, loading/unloading availability, and availability controls; it supports more than one goods vehicle; and the Admin portal exposes a review list with approve, reject, and correction actions. Assert that a pending or rejected goods vehicle is never labelled bookable. Keep existing passenger vehicle fields and tabs present exactly once.

- [ ] **Step 2: Verify the expected failures**

Run: `node --test tests/goods-vehicle-portal.test.js tests/driver-application.test.js`

Expected: the new goods fleet controls and review states are absent; existing Driver application tests continue to pass.

- [ ] **Step 3: Implement owner fleet and Admin review flows**

Add a separate goods fleet form/list so existing single passenger-vehicle profile fields are not repurposed. Let an approved Driver owner add multiple Pickup, Mini Truck, or Truck records with capacity presets and custom numeric capacity, registration, loading/unloading availability, and availability status. New records start as `pending`; only the owner may edit permitted operational fields, while capacity/registration changes after approval return the record to pending review. Admin can inspect submitted fields and set `approved`, `rejected`, or `correction_required` with review metadata. Show clear Marathi status messages and do not expose unapproved records as available. Store photo/document references only through a storage path confirmed to be enabled and secured; do not silently assume Firebase Storage configuration exists.

- [ ] **Step 4: Verify focused passes**

Run: `node --test tests/goods-vehicle-portal.test.js tests/driver-application.test.js`

Expected: goods fleet UI contract and existing passenger Driver application tests pass.

Run: `npm run test:rules`

Expected: owner cannot approve their own vehicle or modify protected review fields; Admin review succeeds; owner cannot read or edit another owner's fleet record.

- [ ] **Step 5: Run affected integration checks**

Run: `npm test`

Expected: all existing and newly registered tests pass, including legacy Driver application and portal tests.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add driver.html admin.html app.js tests/driver-application.test.js tests/goods-vehicle-portal.test.js
git commit -m "feat: add goods fleet registration and admin review"
```

### Task 3: Customer goods vehicle matching, booking, and fare estimate

**Files:**
- Modify: `customer.html` — add numeric cargo weight/unit and eligible goods vehicle selection/results; hide passenger-only vehicle choices while Goods is selected.
- Modify: `app.js` — load eligible goods vehicles, display capacity and owner-provided service availability, select a vehicle, and create the goods booking.
- Modify: `fare-pricing.js` — preserve existing Pickup/Mini Truck/Truck rate lookup and apply current loading/unloading fees to structured goods details.
- Modify: `tests/booking-platform.test.js` — assert goods booking payload and customer controls.
- Modify: `tests/fare-pricing.test.js` — cover goods selected-vehicle rates and optional loading/unloading.
- Create: `tests/goods-booking.test.js` — cover customer matching and no-eligible-vehicle behavior.

**Interfaces:**
- Consumes: `getEligibleGoodsVehicles(vehicles, cargoWeightKg)`, `buildGoodsBookingFields(vehicle, cargo)`, `buildBookingPayload(input, now)`, and existing `calculateFare(input, settings)`.
- Produces: goods booking with selected `goodsVehicleId`, `goodsVehicleOwnerUid`, `goodsDetails.weightKg`, fare estimate/breakdown, and existing pending booking status.

- [ ] **Step 1: Add failing Customer and fare tests**

Assert that Customer sees only approved, available Pickup/Mini Truck/Truck records whose `capacityKg` is at least the entered cargo weight; exact-capacity vehicles are included; undersized, offline, pending, rejected, and passenger-only vehicles are excluded. Assert that missing/invalid/zero/negative cargo weight prevents submission, no matches show a clear message, and selected vehicle identity/capacity is included in the booking payload. Verify existing fare settings and loading/unloading charges remain unchanged for existing scenarios.

- [ ] **Step 2: Verify the expected failures**

Run: `node --test tests/goods-booking.test.js tests/booking-platform.test.js tests/fare-pricing.test.js`

Expected: new customer matching and selected goods vehicle assertions fail before implementation; current passenger and fare regression assertions pass.

- [ ] **Step 3: Implement Customer matching and booking flow**

When service changes to Goods, show cargo category, numeric weight and unit, optional dimensions, loading/unloading choices, and eligible goods vehicle cards with vehicle type, payload capacity, registration display policy, and assistance availability. Do not display or submit a passenger car as a goods vehicle. Require an explicit eligible vehicle selection before booking. Calculate the estimate with the existing Admin-configured goods rates and fees. On submit, re-read the selected vehicle and let Firestore Rules re-check approval, availability, ownership, and capacity at write time; display success only after Firestore confirms the booking write. If the vehicle becomes unavailable or fails the rule check between list and submit, show a retry/no-longer-available message and refresh the list.

- [ ] **Step 4: Verify focused passes**

Run: `node --test tests/goods-booking.test.js tests/booking-platform.test.js tests/fare-pricing.test.js`

Expected: goods matching, selection, weight validation, no-match, fare breakdown, and existing ride tests pass.

- [ ] **Step 5: Run affected integration checks**

Run: `npm test`

Expected: the complete Node test suite passes without changing passenger ride, Share Ride, Return Ride, SOS, or Trip Start behavior.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add customer.html app.js fare-pricing.js tests/booking-platform.test.js tests/fare-pricing.test.js tests/goods-booking.test.js
git commit -m "feat: add capacity-matched customer goods booking"
```

### Task 4: Goods fulfilment, delivery confirmation, and Admin reporting

**Files:**
- Modify: `driver.html` — show goods booking cargo details and driver delivery-ready action.
- Modify: `customer.html` — show goods delivery status and customer confirmation action.
- Modify: `admin.html` — show goods booking filters/details and existing revenue/report context.
- Modify: `app.js` — implement assigned-owner-only goods fulfilment and customer confirmation UI.
- Modify: `firestore.rules` — enforce one-way delivery state transitions and actor ownership.
- Modify: `tests/firestore.rules.test.js` — delivery state security tests.
- Create: `tests/goods-delivery.test.js` — delivery workflow and portal regression tests.

**Interfaces:**
- Consumes: goods booking contract from Task 1, selected vehicle owner from Task 3, existing booking ownership fields and Admin read access.
- Produces: explicit goods delivery lifecycle fields `deliveryStatus`, `deliveryReadyAt`, `deliveryConfirmedAt`, and `deliveryConfirmedBy`; status is visible to Customer, assigned Driver/owner, and Admin according to existing booking read rules.

- [ ] **Step 1: Add failing delivery workflow and rules tests**

Assert that only the assigned goods vehicle owner can mark delivery ready; an unrelated driver and customer cannot impersonate the owner; only the booking's customer can confirm delivery after it is marked ready; duplicate confirmation and confirmation before delivery-ready are rejected; Admin can inspect but cannot impersonate customer confirmation. Assert that Admin reports distinguish goods from passenger bookings and show persisted fare fields only.

- [ ] **Step 2: Verify the expected failures**

Run: `node --test tests/goods-delivery.test.js`

Expected: delivery lifecycle UI and helper behavior are absent.

Run: `npm run test:rules`

Expected: new actor/state transition assertions fail until the delivery fields and rule conditions are implemented.

- [ ] **Step 3: Implement the delivery lifecycle and Admin visibility**

Driver/owner marks the assigned goods delivery as ready for customer confirmation. The customer sees cargo/vehicle/route summary and explicitly confirms receipt once. Firestore Rules require the assigned owner and the customer UID respectively, enforce the allowed previous status, timestamp types, and one-way transition, and prevent duplicate confirmation or Admin impersonation. Admin booking details/report view shows goods category, weight, selected vehicle, capacity, booking status, delivery status, and stored fare/commission values where those values already exist; do not invent or calculate a payout/commission rate that is not configured in the current platform. Keep existing passenger completion and trip-start state transitions intact.

- [ ] **Step 4: Verify focused passes**

Run: `node --test tests/goods-delivery.test.js`

Expected: authorized delivery-ready and customer confirmation pass; unauthorized, premature, and duplicate actions fail.

Run: `npm run test:rules`

Expected: all delivery security tests and existing Firestore rules tests pass.

- [ ] **Step 5: Run full regression and static checks**

Run: `npm test`

Expected: all project Node tests pass.

Run: `npm run test:rules`

Expected: all Firestore emulator security tests pass.

Run: `git diff --check`

Expected: no whitespace errors.

Run: `node --check app.js && node --check goods-vehicle-model.js && node --check booking-model.js && node --check fare-pricing.js`

Expected: all modified JavaScript files parse successfully.

Perform manual Android-sized browser checks for Customer, Driver, and Admin portals: approved vehicle selection, no-match message, owner online/offline, Admin review, goods booking, delivery-ready, customer confirmation, and passenger booking regression. Test with Firebase Emulator/test project before any live deployment.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add driver.html customer.html admin.html app.js firestore.rules tests/firestore.rules.test.js tests/goods-delivery.test.js
git commit -m "feat: add secure goods delivery confirmation"
```

## Unresolved Product Decisions

1. **Vehicle photos and document files:** Firebase Storage configuration and security rules were not verified in the inspected repository. Before implementation of uploads, confirm whether Storage is enabled and whether files should be stored there; until confirmed, the plan supports safe metadata/reference fields but does not assume a working upload backend.
2. **Commission reporting:** Existing fare rates are present, but a current persisted commission percentage/formula was not confirmed. Admin reporting will display stored commission data if present; a new commission policy requires a separate explicit decision.
3. **Correction workflow:** The design permits Admin to request corrections. The exact owner resubmission/appeal experience after `correction_required` should be finalized during Task 2 UI review if it changes the number or structure of states.
4. **Delivery proof:** The design requires customer delivery confirmation but does not specify OTP, photo proof, or signature. This plan uses authenticated in-app customer confirmation only; additional proof methods require a separate product decision.
5. **Goods vehicle public details:** The design does not settle whether the full registration number is shown to every customer before booking. Show vehicle type and capacity by default; confirm the registration-number display policy before exposing it in Customer cards.

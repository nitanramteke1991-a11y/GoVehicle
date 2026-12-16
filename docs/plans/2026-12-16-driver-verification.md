# GoVehicle Driver Verification Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace self-enrollable Driver accounts with a secure driver application and Admin approval workflow while allowing the same Google account to remain a Customer and apply as a Driver.

**Architecture:** Google authentication creates or retains a Customer profile. The Driver portal submits an owner-linked document in `driverApplications`; only an Admin custom-claim account can approve or reject it. Approval atomically promotes the corresponding user profile to an approved Driver, and Firestore Rules require that approval for booking visibility, booking acceptance, GPS updates, and trip-state changes.

**Tech Stack:** Existing static HTML/CSS/JavaScript, Firebase Auth compat SDK, Cloud Firestore compat SDK, Firestore Rules v2, Node.js test runner, `@firebase/rules-unit-testing`, Firebase Emulator Suite, GitHub Actions.

## Global Constraints

- Google Login remains the only login method; do not add SMS OTP.
- The same Gmail account may use the Customer portal and submit a Driver application.
- A Google-authenticated user must never be able to grant themselves the Driver role or approval status.
- Driver application data is stored separately in `driverApplications`; applicant-owned data must not grant Driver permissions.
- Only a Firebase custom-claim Admin (`admin: true`) can approve or reject an application.
- Only approved Drivers may go Online, read unassigned pending bookings, accept bookings, update assigned-trip GPS, or advance trip status.
- Preserve existing Customer booking behavior and existing Admin custom-claim protection.
- Keep all production Firestore Rules unpublished until emulator tests and the legacy-account review are complete. A successful GitHub CI run does not publish Firebase Rules.
- Do not claim legacy drivers are verified. Existing `users/{uid}` documents with `role: "driver"` must be reviewed and explicitly migrated/approved before they regain Driver privileges.
- Do not add fare, payment, dispatch, identity-document upload, or vehicle-document verification features in this change.

---

### Task 1: Secure Firestore identity and Driver approval boundary

**Files:**
- Modify: `firestore.rules`
- Modify: `tests/firestore.rules.test.js`
- Existing configuration: `firebase.json`, `package.json`

**Interfaces:**
- Consumes: `users/{uid}` profile documents; Firebase Auth UID and email; Admin custom claim `admin: true`.
- Produces: `driverApplications/{applicationId}` security boundary; `users/{uid}.role == "driver"` and `driverApproved == true` as the required approved-Driver state.
- Rule helpers: `isDriver()` must require signed-in user, matching user document, `role == "driver"`, and `driverApproved == true`; `isOnlineDriver()` additionally requires `isOnline == true`.

- [ ] **Step 1: Add focused failing Firestore Rules tests**

Add tests proving:
1. A signed-in user can create only their own `users/{uid}` profile with `role: "customer"`.
2. Creating a user profile with `role: "driver"` fails.
3. A Customer cannot update their own profile to `role: "driver"` or set `driverApproved: true`.
4. A user can create a `driverApplications/{applicationId}` document only when `ownerUid` equals their Auth UID, `applicantEmail` equals their Auth email, and initial `status` is `pending`.
5. A user cannot create an application for another UID, create it already approved, or change its status as the applicant.
6. An applicant can read their own application; another ordinary user cannot read it; an Admin can read it.
7. An unapproved Driver-shaped user document cannot read an unassigned pending booking, accept it, update assigned-trip GPS, or advance trip status.
8. A user profile with `role: "driver"`, `driverApproved: true`, and `isOnline: true` can read and accept an unassigned pending booking.
9. An Admin custom-claim account can update an application and promote the corresponding user profile; an ordinary user cannot do either.

Use `env.authenticatedContext(uid, { email })` for ordinary users and `env.authenticatedContext(adminUid, { email, admin: true })` for Admin tests. Seed driver and booking documents only inside `env.withSecurityRulesDisabled`.

- [ ] **Step 2: Verify the relevant failures**

Run: `npm run test:rules`

Expected: the new security tests fail against the current permissive rules because Driver self-creation is allowed and approval is not required.

- [ ] **Step 3: Implement the minimum Rules changes**

1. Restrict `users/{uid}` self-create to `role == "customer"`; require matching UID and Auth email as today.
2. Keep role and approval fields immutable in self-service profile updates. Do not add `driverApproved` to the self-editable field allowlist.
3. Add `match /driverApplications/{applicationId}`:
   - Applicant create: signed in, `ownerUid == request.auth.uid`, `applicantEmail == request.auth.token.email`, and `status == "pending"`.
   - Applicant read: only documents whose `ownerUid` matches their UID.
   - Admin read/update: Admin custom claim only.
   - Applicant update/delete: denied in this initial workflow; corrections are handled by a new application rather than allowing status tampering.
   - Applicant delete: denied; Admin delete may remain denied unless operationally required.
4. Change `isDriver()` to require `driverApproved == true` in addition to `role == "driver"`.
5. Ensure booking read/claim, driver GPS update, and trip status transitions all rely on the approved `isDriver()` / `isOnlineDriver()` helpers.
6. Keep Admin's existing authority to update user and application documents.

- [ ] **Step 4: Verify the focused pass**

Run: `npm run test:rules`

Expected: all Firestore Rules tests pass, including the existing Customer booking and online/offline Driver tests after their seed profiles include `driverApproved: true` for approved fixtures.

- [ ] **Step 5: Run the affected integration check**

Run: `npm test`

Expected: all existing booking-model/customer booking tests pass unchanged.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add firestore.rules tests/firestore.rules.test.js
git commit -m "fix: require admin approval for driver access"
```

### Task 2: Make the Driver portal submit applications without changing Customer identity

**Files:**
- Create: `driver-application.js` (pure portal/access decision helpers)
- Modify: `app.js`
- Modify: `driver.html`
- Modify: `customer.html`
- Test: `tests/driver-application.test.js`

**Interfaces:**
- Consumes: Firebase Auth current user; existing `users/{uid}` Customer profile; Firestore `driverApplications` collection.
- Produces: `driver-application.js` pure helpers `getPortalProfileDecision(profile, portalRole)` and `getDriverAccessState(profile, application)`; an application document with `ownerUid`, `applicantEmail`, applicant name, phone, vehicle registration, vehicle type, capacity, `status: "pending"`, and server-created submission timestamp.
- UI status: pending applicants see application status and cannot use Online/Offline or booking actions. Approved Drivers may also continue using the Customer portal with the same Gmail.

- [ ] **Step 1: Add focused failing application workflow tests**

Export the two pure functions from `driver-application.js` for both CommonJS tests and `window.GoVehicleDriverApplication`. Test:
1. `getPortalProfileDecision(null, "driver")` chooses Customer as the initial profile role.
2. An existing Customer profile is accepted on both Customer and Driver portals without changing its role.
3. An existing approved Driver profile is accepted on both portals.
4. An unapproved legacy Driver profile is not granted Driver access and is not silently promoted.
5. An unexpected profile role is rejected rather than overwritten.
6. A pending or rejected application returns a non-approved access state.
7. Only a profile with both `role: "driver"` and `driverApproved: true` returns approved Driver access.

- [ ] **Step 2: Verify the relevant failures**

Run: `node --test tests/driver-application.test.js`

Expected: tests fail because the current auth listener creates a Driver-role profile on the Driver portal and rejects a Customer profile using the same Gmail.

- [ ] **Step 3: Implement Customer-preserving Driver application submission**

1. Implement `getPortalProfileDecision(profile, portalRole)` and `getDriverAccessState(profile, application)` in `driver-application.js`; load this script before `app.js` on Customer and Driver pages.
2. Change the shared auth listener so a missing non-Admin profile is created with `role: "customer"`, regardless of which non-Admin portal is open.
3. On `driver.html`, allow an existing Customer profile; do not convert it to Driver. On `customer.html`, also allow an approved Driver profile so the same Gmail retains Customer booking access. Continue to reject unexpected roles and unapproved legacy Driver profiles rather than overwriting them.
3. Change the existing Vehicle form submit action to create a new `driverApplications` document with the current user's UID/email and supplied form values, `status: "pending"`, and `createdAt: serverTimestamp()`.
4. Before submission, read the current user's application documents and show an existing pending application's status instead of creating duplicate pending submissions.
5. On portal load, fetch the current user's application(s), display the latest status, and distinguish: no application, pending, approved, rejected.
6. If the user is not an approved Driver, disable or hide Online/Offline controls and booking actions; display a clear message that Admin approval is required.
7. For an approved Driver, load their Driver profile and existing assigned trips as before.
8. Do not write `role: "driver"`, `driverApproved`, or `isOnline: true` from the applicant form.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test tests/driver-application.test.js`

Expected: all application workflow tests pass.

- [ ] **Step 5: Run the affected integration checks**

Run: `npm test && npm run test:rules`

Expected: existing Customer booking tests and Firestore security tests pass; pending/rejected applicants remain unable to access Driver booking data.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add driver-application.js app.js driver.html customer.html tests/driver-application.test.js
git commit -m "feat: submit driver applications from partner portal"
```

### Task 3: Add Admin application review and atomic approval/rejection

**Files:**
- Modify: `admin.html`
- Modify: `app.js`
- Modify: `tests/firestore.rules.test.js`
- Modify: `tests/driver-application.test.js`

**Interfaces:**
- Consumes: Admin custom claim; `driverApplications` pending documents; target `users/{ownerUid}` Customer profile.
- Produces: Admin review action that updates application status and, on approval, atomically promotes the user profile to `role: "driver"`, `driverApproved: true`, and `isOnline: false`.
- Rejection leaves the user as a Customer and records `status: "rejected"` plus review metadata.

- [ ] **Step 1: Add focused failing Admin workflow and Rules tests**

Test:
1. Non-Admin cannot approve or reject an application.
2. Admin can change a pending application to approved or rejected.
3. Approval sets the matching user profile to Driver, marks it approved, and forces Offline.
4. Rejection does not promote the user profile or grant Driver permissions.
5. An already reviewed application cannot be approved/rejected a second time by a stale action.
6. An Admin action for an unknown owner UID does not create an unintended Driver account.
7. A Customer cannot alter application review metadata.

- [ ] **Step 2: Verify the relevant failures**

Run: `npm run test:rules`

Expected: tests fail because Admin review controls and approval state transition are not implemented.

- [ ] **Step 3: Implement Admin review UI and transaction**

1. Add an Admin Drivers area subsection for pending Driver applications, separate from the approved Driver list.
2. Render applicant name, email, phone, registration, vehicle type, capacity, submission date, and current application status. Escape all user-supplied values using the existing `esc()` helper.
3. Add Approve and Reject actions visible only after `checkAdmin()` confirms the Admin custom claim.
4. Approval must use a Firestore transaction: read the application and target user profile; require the application still be pending and the target user profile to exist; update the application to approved with reviewer UID and server timestamp; update the user profile to `role: "driver"`, `driverApproved: true`, and `isOnline: false`.
5. Rejection must update only the application review state and metadata; do not promote the Customer profile.
6. Refresh Admin data and the current Driver portal state after a successful review. Display clear success/failure text when a stale or already-reviewed application is selected.
7. Keep the approved Driver list and existing Overview counts based on approved Driver profiles only.

- [ ] **Step 4: Verify the focused pass**

Run: `npm run test:rules`

Expected: Admin-only review tests pass; ordinary users cannot mutate application status or grant Driver permissions.

- [ ] **Step 5: Run the affected integration checks**

Run: `npm test && npm run test:rules`

Expected: all Customer booking, application workflow, and Firestore Rules tests pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add admin.html app.js tests/firestore.rules.test.js tests/driver-application.test.js
git commit -m "feat: add admin driver application review"
```

### Task 4: Regression, legacy-account review, and controlled production rollout

**Files:**
- Modify: `.github/workflows/firestore-rules-emulator.yml` only if the new test command needs to be added; otherwise retain the existing workflow.
- Create: `docs/driver-verification-operations.md` for Admin review and rollout instructions.
- Review: `firestore.rules`, `tests/firestore.rules.test.js`, `app.js`, `driver.html`, `admin.html`.

**Interfaces:**
- Consumes: all approved application and Admin review behavior from Tasks 1–3; current GitHub Actions emulator workflow.
- Produces: verified CI evidence and a documented, manual Firebase production deployment/migration checklist.

- [ ] **Step 1: Add rollout/regression checks**

Add or document checks proving:
1. A newly created Customer cannot access Driver booking queries.
2. A pending or rejected applicant cannot go Online or read/accept bookings.
3. An approved Driver starts Offline and can access bookings only after explicitly going Online.
4. A Customer can still book a ride/goods trip with the same account used to apply as Driver.
5. Admin portal remains inaccessible without the Admin custom claim.
6. Existing unapproved legacy Driver profiles remain blocked by Rules until explicitly reviewed and migrated.

- [ ] **Step 2: Verify the full local suite**

Run: `npm test && npm run test:rules`

Expected: all Node tests and Firestore Emulator Rules tests pass.

- [ ] **Step 3: Verify GitHub Actions**

Push the implementation branch and inspect both existing workflows:
- `customer-booking-tests.yml`
- `firestore-rules-emulator.yml`

Expected: both workflows complete successfully; emulator tests execute against the exact `firestore.rules` committed in the branch.

- [ ] **Step 4: Review legacy Driver accounts before deployment**

Export/list existing `users` documents with `role == "driver"`; verify each account and vehicle details with the platform owner. Do not bulk-set `driverApproved: true`. Approve only reviewed accounts using an Admin-controlled migration procedure, and retain an audit record of who was reviewed and when.

- [ ] **Step 5: Publish only after the production checklist is complete**

1. Confirm the intended Firebase project is `govehicle-911c`.
2. Confirm Admin custom-claim access and a recovery path.
3. Confirm the legacy Driver review/migration decision.
4. Deploy the tested `firestore.rules` through the Firebase Console Rules editor or an authenticated Firebase CLI session.
5. Verify the published Rules version and run a live smoke test with one Customer, one pending applicant, one approved Offline Driver, and one approved Online Driver.
6. If any smoke test fails, restore the last known-good Rules version and stop rollout.

Expected: production Rules are considered deployed only after Firebase reports successful publication and the live smoke tests pass. GitHub merge/CI success alone is not evidence of deployment.

- [ ] **Step 6: Commit the operations documentation**

```bash
git add docs/driver-verification-operations.md .github/workflows/firestore-rules-emulator.yml
git commit -m "docs: add driver verification rollout checklist"
```

## Unresolved product decisions

- **Re-application after rejection:** the initial workflow permits a new application document, but the Admin policy for repeat applications (immediate resubmission, cooldown, or manual reopening) is not specified.
- **Rejection reason:** the application can record an optional Admin reason; whether a reason must be entered before rejection is not specified.
- **Legacy Driver eligibility:** the exact list of existing Driver accounts to approve must be decided after manual review; no automatic approval is safe.
- **Vehicle changes after approval:** whether changing registration or vehicle type requires a fresh Admin review is not specified. Until decided, this plan does not introduce a separate re-verification workflow.

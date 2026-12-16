# GoVehicle Driver Verification — Operations and Rollout

## Admin application review

1. Sign in to the Admin portal with an account that has the Firebase custom claim `admin: true`.
2. Open the Drivers section and inspect each pending application.
3. Verify the applicant's identity and vehicle details outside this self-declared form before approval. This workflow does not itself validate government identity, registration papers, insurance, permit, or fitness certificates.
4. Select **Approve** only after verification. The transaction marks the application approved and promotes the associated user profile to `role: "driver"`, `driverApproved: true`, and `isOnline: false`.
5. Select **Reject** when the application is not acceptable. An optional reason may be entered. Rejection does not promote the Customer profile.
6. Ask approved Drivers to sign in again or refresh the Driver portal. They must explicitly go Online before pending bookings appear.

## Legacy account handling

- Existing `users` documents with `role: "driver"` but without `driverApproved: true` are treated as unapproved.
- Do not bulk-mark legacy accounts as approved.
- Review each legacy account and vehicle details manually.
- The account owner may continue using the Customer portal and submit a new Driver application.
- Only after review should an Admin approve the application. The Admin approval flow promotes that same user profile.
- Preserve an audit record of the account, reviewer, date, and verification evidence in the business's approved record-keeping process.

## Firestore production deployment

The GitHub Actions Firestore Emulator workflow validates the rules file but does not publish it to Firebase.

Before publishing:
1. Confirm the Firebase project is exactly `govehicle-911c`.
2. Confirm that at least one trusted Admin account has the `admin: true` custom claim and that the Admin can sign in.
3. Review legacy Driver accounts and decide which require manual re-application/review.
4. Open Firebase Console → Firestore Database → Rules.
5. Compare the editor's current rules with the tested `firestore.rules` from the approved release branch.
6. Publish the rules only after reviewing the diff and confirming a recovery path to the previous rules version.
7. Test with four accounts: a Customer, a pending applicant, an approved Offline Driver, and an approved Online Driver.
8. Confirm: Customer booking creation still works; pending applicant cannot query or accept pending bookings; approved Offline Driver cannot query pending bookings; approved Online Driver can query and accept; ordinary users cannot approve applications.

## Rollback

If a live smoke test fails, restore the last known-good Firestore Rules version in Firebase Console immediately. Do not promote more Driver applications until the issue is resolved.

## Current scope limitations

- The form collects self-declared name and vehicle information only. Document upload, identity checks, permit/insurance expiry validation, and automated verification are not included.
- Rejected applicants may submit a fresh application; no cooldown is enforced.
- Approved Drivers may edit the existing profile fields permitted by the current rules. A formal re-verification process for vehicle changes is not included.

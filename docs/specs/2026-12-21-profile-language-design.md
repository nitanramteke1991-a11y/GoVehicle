# GoVehicle profile and language selection design

Date: 2026-12-21
Branch: flutter-v2-foundation

## Goals
1. Allow one Firebase account to book rides/goods as a customer even when the same account already has an approved driver profile.
2. Preserve the existing Admin approval model and all driver authorization checks.
3. Add an in-app language selector, defaulting to Marathi, and persist the selected language.
4. Provide translated UI for Marathi, Hindi, English, Gujarati, Bengali, Punjabi, Tamil, Telugu, Kannada, and Malayalam. Translation coverage must be explicit; untranslated content must not be represented as translated.

## Profile architecture
- Keep users/{uid} as the existing driver/admin-compatible profile record. Do not overwrite role, driverApproved, or driver availability when a customer books.
- Add customerProfiles/{uid} as a separate customer profile document.
- Customer booking flows create the customer profile only when absent, validating uid and the authenticated email.
- Firestore rules allow an authenticated user to read their own customer profile and create/update only their own profile with a restricted field allowlist. Admin read access may be retained where needed; no client may grant roles or driver approval.
- Booking creation continues to validate the authenticated UID/email and existing booking fields. Driver and Admin rules remain unchanged.
- Add emulator tests proving: customer profile can be created for a UID with an existing driver profile; users cannot create or edit another user's customer profile; customer profile cannot set driver approval/admin fields; existing driver approval and booking authorization behavior remains intact.

## Language architecture
- Add a language preference service with supported locale identifiers: mr, hi, en, gu, bn, pa, ta, te, kn, ml.
- Marathi is the initial default. Persist the choice locally for signed-out/first-run state and sync it to the signed-in user's private preference document when available. Do not require extra permissions or phone OTP.
- Add a visible “भाषा निवडा” selector in the app.
- Translate all customer-facing screens and common booking/payment/status labels in a staged, testable way. Keep language names in their native scripts.
- Tests cover default locale, switching locale, persistence, and representative booking-screen labels in each shipped translation.
- Do not claim complete ten-language coverage until the UI string audit and tests demonstrate it.

## Delivery and safety
- Keep the three existing APK flavors: Customer, Driver, Admin.
- Run Flutter tests, Firestore rules emulator tests, and the APK workflow.
- Do not weaken Firestore rules or alter existing user/booking records.
- Do not enable Razorpay Live mode as part of this work.
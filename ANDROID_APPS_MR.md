# GoVehicle Android Apps

Three independent Android application IDs and build projects are maintained:

| App | Application ID | Build directory | Purpose |
|---|---|---|---|
| Customer | `in.govehicle.customer` | `android-portal-customer` | Opens the existing Customer portal in Chrome Custom Tabs so Firebase web Google sign-in remains supported. |
| Driver | `in.govehicle.driver` | `android-driver` | Native Kotlin driver GPS tracking scaffold, backed by Firebase. |
| Admin | `in.govehicle.admin` | `android-portal-admin` | Opens the existing Admin portal in Chrome Custom Tabs. |

## Build APKs

GitHub Actions workflow `.github/workflows/android-apks.yml` builds three separate debug APK artifacts. Run it from Actions using **GoVehicle Android APKs**.

The Customer and Admin APKs are portal launchers, not fully native rewrites: they launch the production web portal in Chrome Custom Tabs. This keeps the existing Firebase Google sign-in flow in a supported browser context. A Chrome-compatible browser must be installed.

The Driver app is a native Kotlin scaffold and is not yet feature-complete for all booking, navigation, and earnings workflows.

## Driver Firebase setup

The Driver build requires the repository Actions secret `GOOGLE_SERVICES_JSON` containing the Firebase Android app configuration JSON for package `in.govehicle.driver`. Do not commit this file to the repository. Firebase Authentication Google provider and matching SHA-1/OAuth configuration must also be enabled.

## Test status

A successful Gradle build proves APK compilation only. Install and test each APK on a real Android device before treating the apps as release-ready. Debug APKs are for testing, not Play Store release.

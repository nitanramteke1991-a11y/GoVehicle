# GoVehicle Modern Hybrid UI Design

**Date:** 2026-12-15  
**Status:** Draft for user review  
**Repository:** nitanramte1991-a11y/GoVehicle

## 1. Goal

Refresh GoVehicle's Customer, Driver, and Admin portals with a premium, modern, easy-to-use mobile-first interface. The visual direction is **Modern Hybrid**, combining a clear booking form, a prominent interactive map, and simple service/vehicle choices. The design should feel polished and familiar without copying Ola or Uber.

## 2. Design system

- **Primary palette:** Royal/Navy Blue, White, and Orange accents.
- **Visual language:** clean typography, rounded cards, clear icons, restrained shadows, consistent spacing, and strong text contrast.
- **Responsive behavior:** prioritize Android/mobile layouts; adapt cleanly to desktop.
- **Usability:** short labels, obvious primary actions, large touch targets, minimal unnecessary navigation, and clear loading/error/empty states.
- **Consistency:** all three portals share the same design tokens and component patterns while retaining role-specific navigation.

## 3. Customer portal

### Main screen
1. GoVehicle brand/header and account access.
2. Prominent Pickup and Destination fields.
3. Large interactive map showing the selected route and relevant vehicle/location markers where data is available.
4. Clearly separated Ride and Goods service choices.
5. Vehicle choices with available fare/time estimates when supported by current data.
6. Existing bottom navigation: Home, Booking, Reports, Wallet, Profile.

### Booking flow
1. Enter/select pickup and destination.
2. View route and distance estimate.
3. Select service and an available vehicle category.
4. Review the estimated fare and trip details.
5. Confirm the booking.
6. View booking status and driver live location when an assigned driver is sharing GPS.

### Constraints
- Preserve existing Firebase Google sign-in and Firestore booking behavior.
- Preserve current live-location data flow and permissions.
- Do not represent demo fare estimates as guaranteed final prices.
- Wallet remains informational/placeholder until a real payment integration is implemented and verified.

## 4. Driver portal

Retain the separate driver login and role-specific portal. Refresh it with:
- Dashboard summary for available bookings, active trips, and earnings data that actually exists.
- Highly visible Online/Offline controls and GPS permission/status.
- Clear booking cards with Accept/Reject actions where supported.
- Trip status controls, vehicle registration, and profile sections.
- Simple navigation: Dashboard, Bookings, Vehicle, Earnings, Profile.

Do not imply background GPS is guaranteed when the browser/app is closed or suspended.

## 5. Admin portal

Retain the existing admin authorization requirement (Firebase custom claim admin: true). Refresh the portal with:
- Overview metrics based only on retrieved database data.
- Booking management and status visibility.
- Driver/vehicle list.
- Reports summary.
- Clear loading, access-denied, empty, and error states.

## 6. Architecture and data flow

- Keep the existing three HTML entry points and shared style.css unless implementation review identifies a specific reason to change.
- Keep Firebase configuration/authentication and Firestore as the existing data source.
- Keep the current app.js role-specific behavior and event wiring; UI work must not silently change booking schema, role checks, or GPS update permissions.
- Use the existing Leaflet map integration and current route-estimation service flow unless a separate approved technical change is required.
- Treat the shared CSS as the source of truth for colors, spacing, cards, controls, tabs, and responsive breakpoints.

## 7. Error handling and user feedback

- Show clear Marathi-friendly messages for sign-in failures, missing permissions, unavailable GPS, route lookup failures, booking submission failures, and denied admin access.
- Disable or show progress on actions while a request is in progress to prevent accidental duplicate submissions.
- Provide useful empty states when there are no bookings, vehicles, or trips.
- Never show fabricated live vehicle positions, availability, fares, earnings, or payment success.

## 8. Accessibility and responsive quality

- Maintain readable font sizes and sufficient contrast.
- Use semantic labels for form fields and accessible names for icon-only controls.
- Ensure touch targets are comfortable on small screens.
- Avoid horizontal overflow on common Android viewport sizes.
- Keep important actions reachable without excessive scrolling.

## 9. Verification plan

Before declaring the redesign complete:
1. Check all HTML pages for valid structure and duplicate IDs.
2. Run JavaScript syntax checks.
3. Verify all referenced element IDs and navigation targets.
4. Test customer Google login, route estimate, booking creation, booking list, and live tracking.
5. Test driver login, vehicle profile, Online/Offline, booking acceptance, trip status, and GPS updates.
6. Test admin authorization and overview/booking/driver/report views.
7. Test narrow mobile and desktop layouts.
8. Confirm Firestore rules and existing data behavior have not been weakened or unintentionally changed.
9. Clearly report any integration tests that could not be run in a real browser/device.

## 10. Delivery sequence

1. Customer portal visual refresh and verification.
2. Driver portal visual refresh and verification.
3. Admin portal visual refresh and verification.
4. Shared responsive polish and end-to-end regression checks.

## 11. Out of scope for this UI redesign

- Production payment gateway integration or wallet transactions.
- Guaranteed background GPS tracking.
- New pricing policy or final fare guarantees.
- App-store packaging/release.
- Changes to business roles, booking permissions, or database schema unless separately reviewed and approved.

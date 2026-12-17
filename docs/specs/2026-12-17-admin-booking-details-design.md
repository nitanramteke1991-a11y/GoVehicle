# GoVehicle – Admin Booking Details
## Design Document – Version 1.0
**Date:** 2026-12-17
**Status:** Approved

## 1. Purpose
Allow an authorized administrator to open any booking and review customer, driver, booking, and available GPS information in one place.

## 2. Booking List
Each booking row will show:
- Pickup → Drop
- Customer name, when available
- Vehicle type
- Booking date and time
- Booking status
- A **View Details** action

## 3. Booking Details

### A. Customer information
- Full name, when available
- Mobile number, when available
- Gmail address
- Customer ID

### B. Driver information
- Full name, when available
- Mobile number, when available
- Gmail address
- Driver ID
- Available vehicle information

### C. Booking information
- Booking ID
- Pickup location
- Drop location
- Service type
- Vehicle type
- Estimated fare
- Distance
- Booking date and time
- Booking status

### D. GPS live location
- Latitude and longitude
- GPS accuracy
- Last GPS update date and time
- Driver location on a map

If GPS data is absent, show: **GPS Location उपलब्ध नाही**.

## 4. Screen and interaction design
- Add a separate **View Details** button to each booking row.
- Selecting it opens a dedicated details panel.
- The panel must be usable on mobile and desktop.
- Use OpenStreetMap for the map, subject to implementation compatibility with the existing map setup.
- Provide a clear way to close the details panel and return to the booking list.

## 5. Firebase data sources
- Read booking data from the Firestore booking document.
- Resolve customer name and mobile from `users/{customerId}`, when the profile exists and fields are available.
- Resolve driver name and mobile from `users/{assignedDriverId}`, when assigned and available.
- Use the booking's `driverEmail` as a fallback where appropriate.
- Read GPS from `driverLocation` and `driverLocationUpdatedAt` on the booking document.

## 6. Security and privacy
- Only an authenticated, authorized Admin may view the details.
- Customer mobile numbers must not be exposed in the public booking list.
- Reuse existing Admin read permissions where sufficient.
- Review Firestore rules before deciding whether any rule change is needed.
- Escape dynamic values before rendering them to prevent HTML injection.
- Do not expose customer or driver personal information to other customers or drivers.

## 7. Data integrity requirements
- Never fabricate missing names, phone numbers, GPS coordinates, or other fields.
- Show **माहिती उपलब्ध नाही** when a requested profile field is absent.
- Do not change production Firebase configuration or data as part of this feature.
- Initial implementation and testing must use the Firebase TEST project only.

## 8. Test plan
- Verify details for a booking with status `started`.
- Verify details for a booking with status `completed`.
- Confirm customer name and mobile display only when present.
- Confirm driver name and mobile display only when present.
- Verify GPS coordinates, accuracy, timestamp, and map when GPS exists.
- Verify the no-GPS message when GPS is absent.
- Verify responsive behavior on mobile and desktop.
- Confirm unauthorized users cannot access the details.

## 9. Expected outcome
An authorized Admin can open any booking and review the available customer and driver contact details, booking information, and GPS location in one responsive details view.

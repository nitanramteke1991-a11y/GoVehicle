# GoVehicle – Goods Booking Specification

**Status:** User-approved design  
**Scope:** Goods booking across Customer, Driver/Vehicle Owner, and Admin portals.

## 1. Goal
Allow customers to request suitable goods vehicles based on cargo type, weight, and dimensions, and allow verified vehicle owners to receive and fulfil goods bookings.

## 2. Vehicle Owner / Driver Portal
Vehicle owners can register one or more goods vehicles with:
- Vehicle category: Pickup, Mini Truck, or Truck.
- Maximum payload capacity: preset choices (500 kg, 1 tonne, 2 tonnes, 3 tonnes, 5 tonnes, and higher where applicable) plus a custom numeric capacity.
- Capacity unit and validation; store a normalized numeric capacity in kilograms.
- Registration number and vehicle photos.
- Loading and unloading assistance availability.
- Vehicle availability / online status.
- Relevant vehicle document details and expiry information, subject to the existing verification workflow.

A vehicle must remain unavailable for customer matching until the required vehicle details have been submitted and Admin approval has been granted.

## 3. Customer Portal
Goods booking form includes:
- Pickup and destination.
- Cargo category (e.g. furniture, household goods, agricultural produce, construction material, commercial goods, other).
- Cargo weight / quantity and optional dimensions.
- Loading and unloading assistance requests.
- Vehicle matching based on approved vehicle category, availability, and capacity.
- Route distance and fare estimate, with applicable loading/unloading fees.
- Booking request and status tracking.
- Delivery confirmation.

The system must not offer or allow a vehicle whose declared payload capacity is below the customer's cargo weight. If no suitable vehicle is available, explain this clearly rather than suggesting an undersized vehicle.

## 4. Admin Portal
Admin capabilities:
- Review vehicle-owner applications and goods vehicle details.
- Verify registration details, capacity, photos, and submitted documents.
- Approve, reject, or request corrections before a vehicle becomes bookable.
- Review goods bookings and their statuses.
- View fare, platform commission, and revenue reporting using the existing pricing and booking data model.

## 5. Booking and Data Rules
- Keep goods booking distinct from passenger ride and seat-share flows.
- Match only active, approved, available goods vehicles.
- Enforce capacity checks in trusted booking logic and Firestore security rules where feasible; UI filtering alone is insufficient.
- A driver may act only on bookings assigned or offered to that driver.
- Record cargo details, selected vehicle, fare estimate, booking status, and delivery confirmation consistently.
- Prevent duplicate or unauthorized delivery confirmation.

## 6. Error Handling and Safety
- Reject missing, non-numeric, zero, or negative cargo weights and vehicle capacities.
- Reject a booking when cargo weight exceeds vehicle capacity.
- Clearly indicate when no eligible vehicle is available.
- Do not claim a booking, payment, or delivery is complete until the corresponding verified action succeeds.
- Do not introduce paid SMS, automatic payouts, or paid third-party services as part of this scope.

## 7. Testing and Acceptance Criteria
- Unit tests cover capacity normalization, vehicle matching, boundary values, and over-capacity rejection.
- Booking tests cover approved vs. unapproved vehicles and available vs. unavailable vehicles.
- Security tests verify customers cannot bypass capacity checks or alter another user's vehicle / booking data.
- UI tests/manual checks cover Customer, Driver, and Admin flows on mobile-sized screens.
- Fare tests cover goods rates and optional loading/unloading charges.
- Existing passenger booking and safety flows continue to pass regression tests.

## 8. Out of Scope
- Native Customer, Driver, and Admin APK packaging.
- Automatic bank payouts.
- Paid SMS / WhatsApp API automation or background push infrastructure.
- Unrelated new platform features.

## 9. Implementation Approach
Implement incrementally: data model and capacity validation first; vehicle-owner registration and Admin verification next; customer matching and booking flow next; then delivery confirmation, reporting, and regression/security tests. Do not treat the feature as complete until the changes are tested and deployed.

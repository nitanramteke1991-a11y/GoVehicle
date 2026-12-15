# GoVehicle Customer Modern Hybrid UI Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the existing GoVehicle Customer portal into a premium, mobile-first Modern Hybrid booking experience while preserving its Firebase, booking, route-estimation, and live-tracking behavior.

**Architecture:** Keep the current static multi-page architecture and the existing `customer.html`, shared `style.css`, and `app.js` integration. Rebuild the customer-facing layout and responsive styling around the existing DOM IDs and event contracts so the redesign does not require a new backend or booking schema.

**Tech Stack:** HTML, CSS, vanilla JavaScript, Firebase compat SDK, Firestore, Leaflet, OpenStreetMap tiles, Nominatim geocoding, OSRM route estimation, Node.js built-in test utilities.

## Global Constraints

- Preserve Firebase Google sign-in and the existing customer role check.
- Preserve the current Firestore booking document shape and booking creation behavior.
- Preserve route estimation, pickup GPS, Leaflet map interactions, and customer live tracking subscriptions.
- Keep the current five customer destinations: Home, Booking, Reports, Wallet, Profile.
- Keep the shared Royal/Navy Blue, White, and Orange palette; prioritize Android/mobile usability and adapt to desktop.
- Do not show invented vehicle availability, driver positions, final fares, payment completion, or wallet balances.
- Estimated fares remain explicitly estimates; existing wallet and payment placeholders must remain clearly marked as not active.
- Do not weaken Firebase authorization or Firestore rules as part of a visual redesign.
- Existing app entry points are observed repository paths. `tests/customer-ui.test.js` is a proposed new test path.

---

### Task 1: Establish the premium customer shell and shared visual foundation

**Files:**
- Modify: `customer.html`
- Modify: `style.css`
- Test: `tests/customer-ui.test.js` (create the test harness in this task)

**Interfaces:**
- Consumes: existing customer DOM IDs `googleLogin`, `logout`, `authStatus`, `customerProfile`, `profileLogout`; shared CSS classes `.container`, `.card`, `.btn`, `.status`, `.gv-tabs`, `.gv-tab`, `.gv-page`.
- Produces: customer shell classes `.gv-app-shell`, `.gv-topbar`, `.gv-brand`, `.gv-account-actions`, `.gv-content`, and design tokens in `:root`; existing IDs remain stable for `app.js`.

- [ ] **Step 1: Add focused failing UI-contract tests**

Create a Node built-in test script that reads `customer.html` and `style.css`, checks that the page has the mobile viewport, all existing customer integration IDs remain present exactly once, and the new shell classes/tokens are present. Use `node:assert/strict` and `node:fs`; do not add a package dependency.

- [ ] **Step 2: Verify the relevant failure**

Run: `node tests/customer-ui.test.js`
Expected: the tests fail because the new Modern Hybrid shell classes and tokens have not yet been added.

- [ ] **Step 3: Implement the minimum shell and design tokens**

Replace the plain page header/login card with a compact premium top bar containing the GoVehicle brand, account state/actions, and concise Marathi welcome copy. Add a content wrapper that controls maximum width and spacing. Add reusable CSS tokens for navy, royal blue, orange, surface, muted text, borders, radius, elevation, and spacing. Keep login/logout controls and status IDs unchanged. Ensure buttons have visible focus states and touch-friendly minimum heights.

- [ ] **Step 4: Verify the focused pass**

Run: `node tests/customer-ui.test.js`
Expected: shell structure, required IDs, and design-token assertions pass.

- [ ] **Step 5: Run the JavaScript integration syntax check**

Run: `node --check app.js`
Expected: no syntax errors; no application logic is changed by this task.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add customer.html style.css tests/customer-ui.test.js
git commit -m "feat: add premium customer app shell"
```

### Task 2: Build the Modern Hybrid booking workspace

**Files:**
- Modify: `customer.html`
- Modify: `style.css`
- Test: `tests/customer-ui.test.js`

**Interfaces:**
- Consumes: existing IDs `service`, `pickup`, `drop`, `date`, `time`, `vehicle`, `quantity`, `book`, `estimateRoute`, `routeSummary`, `bookingStatus`, `map`, `gps`.
- Produces: presentation classes `.gv-booking-layout`, `.gv-route-form`, `.gv-map-panel`, `.gv-service-choice`, `.gv-estimate-panel`; the existing `app.js` event handlers continue to own route, GPS, vehicle-option, and booking behavior.

- [ ] **Step 1: Add focused failing layout tests**

Extend the UI-contract tests to assert that the booking workspace contains the route form, map panel, Ride/Goods service affordances, estimate summary, and all existing IDs exactly once. Assert that the `map` element remains present for Leaflet initialization.

- [ ] **Step 2: Verify the relevant failure**

Run: `node tests/customer-ui.test.js`
Expected: the layout assertions fail until the new workspace wrappers and service affordances are added.

- [ ] **Step 3: Implement the hybrid booking layout**

Create a responsive booking workspace with the pickup/destination fields visually grouped, clear route-direction cues, a prominent estimate action and fare summary, and a large map panel. On narrow screens, stack the form and map in a natural booking order; on wider screens, use a balanced two-column layout. Keep form labels connected to their existing input IDs. Keep the existing service select and vehicle select as the source of truth for `app.js`; any visual Ride/Goods shortcuts must update the existing service select rather than maintain a second independent state. Preserve the pickup map tap and GPS action.

- [ ] **Step 4: Verify the focused pass**

Run: `node tests/customer-ui.test.js`
Expected: all booking layout, ID uniqueness, and map-presence assertions pass.

- [ ] **Step 5: Run integration syntax checks**

Run: `node --check app.js`
Expected: existing route estimation, booking, and map code parses unchanged.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add customer.html style.css tests/customer-ui.test.js
git commit -m "feat: redesign customer booking workspace"
```

### Task 3: Polish customer navigation, reports, live tracking, wallet, and profile

**Files:**
- Modify: `customer.html`
- Modify: `style.css`
- Test: `tests/customer-ui.test.js`

**Interfaces:**
- Consumes: existing navigation targets `page-home`, `page-booking`, `page-reports`, `page-wallet`, `page-profile`; existing IDs `homeBookings`, `myBookings`, `liveTrackingStatus`, `liveTrackingMap`, `customerProfile`, `profileLogout`.
- Produces: refined card/list/status styles and consistent active, empty, loading, and unavailable states without changing the existing page IDs or `data-tab`/`data-goto` navigation contract.

- [ ] **Step 1: Add focused navigation and page-contract tests**

Extend tests to verify that every `data-tab` value maps to exactly one `page-<value>` section, every `data-goto` target maps to a tab, and the reports tracking map/status and wallet not-active notice remain present.

- [ ] **Step 2: Verify the relevant failure**

Run: `node tests/customer-ui.test.js`
Expected: any missing page-target or required content assertion fails before the page polish is implemented.

- [ ] **Step 3: Implement consistent secondary pages**

Style Home shortcuts as clear Ride and Goods service cards, Reports as readable booking cards with a distinct live-trip area, Wallet as a transparent not-yet-active information page, and Profile as a simple account card. Keep the five-item bottom navigation fixed only on small screens and sticky/inline on larger screens. Add safe-area spacing and bottom padding so the navigation never covers page content. Preserve all existing navigation data attributes and event listeners.

- [ ] **Step 4: Verify the focused pass**

Run: `node tests/customer-ui.test.js`
Expected: all five page targets, navigation links, tracking elements, and wallet disclosure assertions pass.

- [ ] **Step 5: Run integration syntax checks**

Run: `node --check app.js`
Expected: no JavaScript syntax errors; existing realtime tracking remains connected to the same DOM IDs.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add customer.html style.css tests/customer-ui.test.js
git commit -m "feat: polish customer pages and navigation"
```

### Task 4: Complete responsive and regression verification for Customer App

**Files:**
- Modify: `tests/customer-ui.test.js`
- Modify: `customer.html` only if a verified accessibility or responsive defect is found
- Modify: `style.css` only if a verified accessibility or responsive defect is found
- Verify: `app.js` (no behavior changes expected)

**Interfaces:**
- Consumes: the completed customer markup, shared CSS classes, and existing app.js integration IDs.
- Produces: a repeatable static UI-contract test and a documented manual test checklist for real-device verification.

- [ ] **Step 1: Add final regression assertions**

Check duplicate IDs, all navigation targets, all required `app.js` integration IDs, mobile viewport metadata, explicit form labels, and responsive CSS breakpoints. Check that the page continues to load `firebase-config.js`, Leaflet, and `app.js` in the required order.

- [ ] **Step 2: Verify the relevant failure**

Run: `node tests/customer-ui.test.js`
Expected: the final suite identifies any missing or duplicated integration ID, broken tab target, missing dependency script, or missing responsive rule.

- [ ] **Step 3: Fix only verified UI regressions**

Correct the exact markup/CSS defect reported by the tests. Do not rename integration IDs, change Firestore data, modify role authorization, or change GPS/booking logic as a styling workaround.

- [ ] **Step 4: Verify all static checks**

Run: `node tests/customer-ui.test.js && node --check app.js`
Expected: both commands exit successfully.

- [ ] **Step 5: Perform manual browser/device verification**

Open the Customer App over HTTPS on an Android phone and a desktop browser. Check logged-out and logged-in states, all five tabs, Ride/Goods selection, pickup map tap, GPS permission flow, route estimate success/failure, booking creation, reports list, and live tracking map resizing. Record any test that cannot be performed because a real account, GPS device, or assigned driver is unavailable.

- [ ] **Step 6: Commit the verified deliverable**

```bash
git add customer.html style.css tests/customer-ui.test.js
git commit -m "test: verify customer app responsive UI"
```

## Unresolved product decisions

- **Final fare policy:** the current estimates use provisional demo rates (Ride: ₹40 base + ₹12/km; Goods: ₹150 base + ₹25/km). Confirm whether these rates should remain, change, or be configurable before presenting them as business pricing.
- **Vehicle availability display:** current code does not establish a verified nearby-vehicle availability feed. Until one exists, show vehicle categories and estimates only; do not show live counts or ETAs as if confirmed.
- **Map provider:** the current implementation uses public OpenStreetMap/Nominatim/OSRM services. Decide separately whether to retain these for launch or adopt a contracted provider with production support and usage guarantees.

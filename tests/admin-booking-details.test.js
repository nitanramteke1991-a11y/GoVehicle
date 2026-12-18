"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const details = require("../admin-booking-details.js");

test("booking details include customer and assigned driver name and phone", () => {
  const model = details.buildDetailsModel({
    bookingId: "b-1",
    booking: { customerEmail: "cust@example.com", driverEmail: "driver@example.com", pickup: "Gondpipri", drop: "Chandrapur", status: "started", driverLocation: { lat: 19.6, lng: 79.7, accuracy: 8 } },
    customerProfile: { name: "Customer One", phone: "9876543210" },
    driverProfile: { name: "Driver One", phone: "9123456780" }
  });
  const html = details.renderDetailsMarkup(model);
  assert.match(html, /Customer One/);
  assert.match(html, /9876543210/);
  assert.match(html, /Driver One/);
  assert.match(html, /9123456780/);
  assert.match(html, /adminBookingGpsMap/);
});

test("missing profile and invalid GPS data are shown safely", () => {
  const model = details.buildDetailsModel({ bookingId: "b-2", booking: { driverLocation: { lat: 999, lng: 79 } } });
  const html = details.renderDetailsMarkup(model);
  assert.match(html, /मोबाईल उपलब्ध नाही/);
  assert.match(html, /GPS Location उपलब्ध नाही/);
  assert.doesNotMatch(html, /adminBookingGpsMap/);
});

test("untrusted profile and booking values are HTML escaped", () => {
  const model = details.buildDetailsModel({
    bookingId: "<img>",
    booking: { pickup: "<script>alert(1)</script>" },
    customerProfile: { name: "<b>evil</b>", phone: "&123" }
  });
  const html = details.renderDetailsMarkup(model);
  assert.doesNotMatch(html, /<script>|<img>|<b>evil/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img&gt;/);
});

test("booking contact snapshot fields are used when profiles are incomplete", () => {
  const model = details.buildDetailsModel({
    bookingId: "b-3",
    booking: {
      customerName: "Snapshot Customer",
      customerPhone: "9988776655",
      customerEmail: "snapshot@example.com",
      driverEmail: "partner@example.com",
      estimatedFare: 850,
      distanceKm: 42.5
    },
    customerProfile: {},
    driverProfile: { name: "Partner Driver", phone: "8877665544" }
  });
  const html = details.renderDetailsMarkup(model);
  assert.match(html, /Snapshot Customer/);
  assert.match(html, /9988776655/);
  assert.match(html, /Partner Driver/);
  assert.match(html, /8877665544/);
  assert.match(html, /₹850/);
  assert.match(html, /42\.5 km/);
});

test("missing fare and distance are labeled unavailable", () => {
  const model = details.buildDetailsModel({ bookingId: "b-4", booking: {} });
  const html = details.renderDetailsMarkup(model);
  assert.match(html, /अंदाजे भाडे/);
  assert.match(html, /अंतर \(km\)/);
  assert.equal(model.fare, "उपलब्ध नाही");
  assert.equal(model.distance, "उपलब्ध नाही");
});

test("Admin booking details show trip start request decision and timestamps", () => {
  const model = details.buildDetailsModel({
    bookingId: "b-start",
    booking: {
      status: "accepted",
      startRequestId: "a".repeat(32),
      startRequestBy: "driver-1",
      startRequestAtLabel: "17/12/2026, 10:00",
      customerStartDecision: "confirmed",
      customerStartRespondedAtLabel: "17/12/2026, 10:02",
      startedAtLabel: ""
    }
  });
  const html = details.renderDetailsMarkup(model);
  assert.match(html, /Trip Start/);
  assert.match(html, /confirmed|मंजुरी/);
  assert.match(html, /17\/12\/2026, 10:00/);
});


test("Worker API response maps customer, driver, and payment into the Admin detail model", () => {
  const input = details.buildWorkerDetailsInput({
    booking: { id: "worker-b-1", pickup: "Gondpipari", drop: "Chandrapur", status: "accepted", serviceType: "ride", createdAt: "2026-12-18T10:00:00.000Z" },
    customer: { uid: "c1", name: "Worker Customer", phone: "9876543210", email: "customer@example.test" },
    driver: { uid: "d1", name: "Worker Driver", phone: "9123456780", email: "driver@example.test" },
    driverApplication: { registration: "MH34AB1234" },
    payment: { provider: "razorpay", orderId: "order_test", paymentId: "pay_test", amountPaise: 12500, commissionPaise: 1250, ownerPayablePaise: 11250, paidAt: "2026-12-18T10:05:00.000Z", routeDistanceVerified: true }
  });
  const model = details.buildDetailsModel(input);
  const html = details.renderDetailsMarkup(model);
  assert.equal(model.bookingId, "worker-b-1");
  assert.equal(model.customer.name, "Worker Customer");
  assert.equal(model.driver.name, "Worker Driver");
  assert.equal(model.payment.amount, "₹125.00");
  assert.equal(model.payment.commission, "₹12.50");
  assert.equal(model.payment.ownerPayable, "₹112.50");
  assert.match(html, /order_test/);
  assert.match(html, /pay_test/);
  assert.match(html, /मार्ग अंतर पडताळले/);
});

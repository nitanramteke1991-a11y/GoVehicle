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

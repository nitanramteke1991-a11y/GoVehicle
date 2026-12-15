const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const app = fs.readFileSync("app.js", "utf8");
const rules = fs.readFileSync("firestore.rules", "utf8");

test("driver booking feed is gated by the driver's online profile", () => {
  assert.match(app, /async function loadDriver\(\)[\s\S]*?isOnline/);
  assert.match(app, /function online\(flag\)[\s\S]*?loadDriver\(\)/);
});

test("acceptance transaction verifies the driver is online", () => {
  assert.match(app, /async function accept\(id\)[\s\S]*?driverSnap[\s\S]*?isOnline/);
  assert.match(app, /async function accept\(id\)[\s\S]*?status !== "pending"/);
});

test("Firestore blocks offline drivers from accepting a booking", () => {
  assert.match(rules, /function isDriverOnline\(\)/);
  assert.match(rules, /isDriverOnline\(\)[\s\S]*?request\.resource\.data\.assignedDriverId == request\.auth\.uid/);
});

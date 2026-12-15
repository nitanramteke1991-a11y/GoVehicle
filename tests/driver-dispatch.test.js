const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const app = fs.readFileSync("app.js", "utf8");
const rules = fs.readFileSync("firestore.rules", "utf8");
function section(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, start + " must exist");
  const to = end ? source.indexOf(end, from + start.length) : source.length;
  return source.slice(from, to < 0 ? source.length : to);
}

test("driver booking feed is gated by the driver's online profile", () => {
  const load = section(app, "async function loadDriver()", "async function accept(");
  const setOnline = section(app, "async function online(flag)", "function startDriverLocation(");
  assert.match(load, /isOnline/);
  assert.match(setOnline, /loadDriver\(\)/);
});

test("acceptance transaction verifies the driver is online", () => {
  const accept = section(app, "async function accept(id)", "async function updateTrip(");
  assert.match(accept, /driverSnap[\s\S]*?isOnline/);
  assert.match(accept, /status\\s*!==\\s*"pending"/);
});

test("Firestore blocks offline drivers from accepting a booking", () => {
  assert.match(rules, /function isDriverOnline\(\)/);
  assert.match(rules, /isDriverOnline\(\)[\s\S]*?request\.resource\.data\.assignedDriverId == request\.auth\.uid/);
});

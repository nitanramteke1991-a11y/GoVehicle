import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { inspectExport } from "../scripts/dry-run-import-d1.mjs";
import { COLLECTIONS } from "../scripts/export-firestore-for-d1.mjs";

const stamp = value => ({ __type: "firestore-timestamp", value });

function writeFixture(recordsByCollection) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "govehicle-migration-"));
  const manifest = {
    format: "govehicle-firestore-ndjson-v1",
    readOnly: true,
    exportedAt: "2026-12-18T00:00:00.000Z",
    collections: {}
  };
  for (const name of COLLECTIONS) {
    const records = recordsByCollection[name] || [];
    fs.writeFileSync(path.join(dir, name + ".ndjson"), records.map(x => JSON.stringify(x)).join("\n") + (records.length ? "\n" : ""));
    manifest.collections[name] = { count: records.length, file: name + ".ndjson" };
  }
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
  return dir;
}

const user = (id = "u1", overrides = {}) => ({
  collection: "users", id, path: `users/${id}`,
  data: {
    uid: id, email: "a@example.test", role: "customer", name: "Test User",
    createdAt: stamp("2026-12-18T00:00:00.000Z"),
    updatedAt: stamp("2026-12-18T00:00:00.000Z"),
    isOnline: false, ...overrides
  }
});

const driverApplication = (id = "app1", ownerUid = "d1", overrides = {}) => ({
  collection: "driverApplications", id, path: `driverApplications/${id}`,
  data: {
    ownerUid, applicantEmail: "driver@example.test", name: "Test Driver",
    phone: "9000000000", registration: "TEST-123", vehicleType: "Sedan",
    capacity: "4", status: "pending",
    createdAt: stamp("2026-12-18T00:00:00.000Z"),
    ...overrides
  }
});

const booking = (id = "b1", overrides = {}) => ({
  collection: "bookings", id, path: `bookings/${id}`,
  data: {
    customerId: "u1", customerEmail: "a@example.test", service: "ride",
    pickup: "A", drop: "B", date: "2026-12-19", time: "10:00",
    vehicle: "Sedan", quantity: "1", status: "pending",
    assignedDriverId: null, createdAt: stamp("2026-12-18T00:00:00.000Z"),
    ...overrides
  }
});

test("Firestore export allowlist is explicit and stable", () => {
  assert.deepEqual(COLLECTIONS, ["users","bookings","driverApplications","fareSettings","goodsVehicles","rideOffers","seatBookings","sosAlerts"]);
});

test("dry-run validates the observed users and bookings source shapes", () => {
  const dir = writeFixture({ users: [user()], bookings: [booking()] });
  try {
    const report = inspectExport(dir);
    assert.equal(report.mode, "DRY_RUN_ONLY_NO_DATABASE_CONNECTION_NO_WRITES");
    assert.equal(report.totals.documents, 2);
    assert.equal(report.totals.candidateRows, 2);
    assert.equal(report.totals.issues, 0);
    assert.equal(report.collections.users.targetTable, "users");
    assert.equal(report.collections.bookings.targetTable, "bookings");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("dry-run rejects a user missing uid and a booking with invalid createdAt", () => {
  const dir = writeFixture({
    users: [user("u1", { uid: undefined })],
    bookings: [booking("b1", { createdAt: "not-a-timestamp" })]
  });
  try {
    const report = inspectExport(dir);
    assert.equal(report.totals.candidateRows, 0);
    assert.ok(report.collections.users.issues.some(x => x.field === "uid"));
    assert.ok(report.collections.bookings.issues.some(x => x.field === "createdAt"));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("dry-run detects manifest count mismatch and malformed JSON", () => {
  const dir = writeFixture({});
  try {
    fs.writeFileSync(path.join(dir, "users.ndjson"), "{broken\n");
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
    manifest.collections.users.count = 1;
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
    const report = inspectExport(dir);
    assert.ok(report.totals.issues >= 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("dry-run excludes every duplicate document ID from candidate rows", () => {
  const dir = writeFixture({ users: [user("same-user"), user("same-user")] });
  try {
    const report = inspectExport(dir);
    assert.equal(report.collections.users.candidateRows, 0);
    assert.equal(report.collections.users.issues.filter(x => x.reason === "duplicate_document_id").length, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("dry-run accepts a user without optional name and keeps the source record eligible", () => {
  const dir = writeFixture({ users: [user("u-no-name", { name: undefined })] });
  try {
    const report = inspectExport(dir);
    assert.equal(report.collections.users.candidateRows, 1);
    assert.equal(report.collections.users.issues.length, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("dry-run rejects a user UID that differs from its Firestore document ID", () => {
  const dir = writeFixture({ users: [user("document-u1", { uid: "different-u1" })] });
  try {
    const report = inspectExport(dir);
    assert.equal(report.collections.users.candidateRows, 0);
    assert.ok(report.collections.users.issues.some(x => x.reason === "user_uid_document_id_mismatch"));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("dry-run validates booking and driver application references", () => {
  const dir = writeFixture({
    users: [user("u1"), user("d1", { role: "driver" })],
    bookings: [booking("b1", { assignedDriverId: "d1" })],
    driverApplications: [driverApplication("app1", "d1")]
  });
  try {
    const report = inspectExport(dir);
    assert.equal(report.totals.candidateRows, 4);
    assert.equal(report.totals.issues, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("dry-run excludes bookings with orphan references and applications owned by non-drivers", () => {
  const dir = writeFixture({
    users: [user("u1")],
    bookings: [booking("b-orphan", { customerId: "missing-customer", assignedDriverId: "missing-driver" })],
    driverApplications: [driverApplication("app-wrong-role", "u1")]
  });
  try {
    const report = inspectExport(dir);
    assert.equal(report.collections.bookings.candidateRows, 0);
    assert.equal(report.collections.driverApplications.candidateRows, 0);
    assert.equal(report.totals.candidateRows, 1);
    assert.equal(report.totals.issues, 3);
    assert.ok(report.collections.bookings.issues.some(x => x.field === "customerId" && x.reason === "unresolved_user_reference"));
    assert.ok(report.collections.bookings.issues.some(x => x.field === "assignedDriverId" && x.reason === "unresolved_user_reference"));
    assert.ok(report.collections.driverApplications.issues.some(x => x.field === "ownerUid" && x.reason === "referenced_user_is_not_driver"));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

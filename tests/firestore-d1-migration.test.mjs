import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { inspectExport } from "../scripts/dry-run-import-d1.mjs";
import { COLLECTIONS } from "../scripts/export-firestore-for-d1.mjs";

test("Firestore export allowlist is explicit and stable", () => {
  assert.deepEqual(COLLECTIONS, ["users","bookings","driverApplications","fareSettings","goodsVehicles","rideOffers","seatBookings","sosAlerts"]);
});

test("D1 import rehearsal validates counts and reports issues without a database", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "govehicle-migration-"));
  try {
    const manifest = { format: "govehicle-firestore-ndjson-v1", readOnly: true, exportedAt: "2026-12-18T00:00:00.000Z", collections: {} };
    for (const name of COLLECTIONS) {
      const records = name === "users" ? [{ collection: name, id: "u1", path: "users/u1", data: { email: "a@example.test" } }] : [];
      fs.writeFileSync(path.join(dir, name + ".ndjson"), records.map(x => JSON.stringify(x)).join("\n") + (records.length ? "\n" : ""));
      manifest.collections[name] = { count: records.length, file: name + ".ndjson" };
    }
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
    const report = inspectExport(dir);
    assert.equal(report.mode, "DRY_RUN_ONLY_NO_DATABASE_CONNECTION_NO_WRITES");
    assert.equal(report.totals.documents, 1);
    assert.equal(report.totals.issues, 0);
    assert.equal(report.collections.users.targetTable, "users");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("dry-run detects manifest count mismatch and malformed JSON", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "govehicle-migration-"));
  try {
    const manifest = { format: "govehicle-firestore-ndjson-v1", readOnly: true, collections: {} };
    for (const name of COLLECTIONS) {
      fs.writeFileSync(path.join(dir, name + ".ndjson"), name === "users" ? "{broken\n" : "");
      manifest.collections[name] = { count: name === "users" ? 1 : 0 };
    }
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
    const report = inspectExport(dir);
    assert.ok(report.totals.issues >= 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("dry-run excludes every duplicate document ID from candidate rows", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "govehicle-migration-"));
  try {
    const manifest = { format: "govehicle-firestore-ndjson-v1", readOnly: true, collections: {} };
    for (const name of COLLECTIONS) {
      const records = name === "users"
        ? [
            { collection: name, id: "same-user", path: "users/same-user", data: { email: "a@example.test" } },
            { collection: name, id: "same-user", path: "users/same-user", data: { email: "b@example.test" } }
          ]
        : [];
      fs.writeFileSync(path.join(dir, name + ".ndjson"), records.map(x => JSON.stringify(x)).join("\\n") + (records.length ? "\\n" : ""));
      manifest.collections[name] = { count: records.length };
    }
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
    const report = inspectExport(dir);
    assert.equal(report.collections.users.candidateRows, 0);
    assert.equal(report.collections.users.issues.filter(x => x.reason === "duplicate_document_id").length, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

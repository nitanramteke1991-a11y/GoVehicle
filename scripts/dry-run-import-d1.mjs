#!/usr/bin/env node
/**
 * Validation-only D1 import preview.
 * Never opens a D1 database and never writes to Firestore or D1.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { COLLECTIONS } from "./export-firestore-for-d1.mjs";

const TARGETS = {
  users: "users",
  bookings: "bookings",
  driverApplications: "driver_applications",
  fareSettings: "fare_settings",
  goodsVehicles: "goods_vehicles",
  rideOffers: "ride_offers",
  seatBookings: "seat_bookings",
  sosAlerts: "sos_alerts"
};

const isNonEmptyString = value => typeof value === "string" && value.trim().length > 0;
const isFirestoreTimestamp = value =>
  value && typeof value === "object" &&
  value.__type === "firestore-timestamp" &&
  isNonEmptyString(value.value) &&
  !Number.isNaN(Date.parse(value.value));

function validateKnownRecord(name, data, documentId) {
  const issues = [];
  const requireString = field => {
    if (!isNonEmptyString(data[field])) issues.push({ reason: "missing_or_invalid_field", field });
  };
  const requireTimestamp = field => {
    if (!isFirestoreTimestamp(data[field])) issues.push({ reason: "missing_or_invalid_timestamp", field });
  };

  if (name === "users") {
    // `name` is optional in the observed Firestore user shape; preserve it in profile_json.
    for (const field of ["uid", "email", "role"]) requireString(field);
    if (isNonEmptyString(data.uid) && data.uid !== documentId) {
      issues.push({ reason: "user_uid_document_id_mismatch", field: "uid" });
    }
    if (!["customer", "driver"].includes(data.role)) {
      issues.push({ reason: "unsupported_user_role", field: "role" });
    }
    requireTimestamp("createdAt");
    requireTimestamp("updatedAt");
    for (const field of ["driverApproved", "isOnline"]) {
      if (data[field] !== undefined && typeof data[field] !== "boolean") {
        issues.push({ reason: "invalid_boolean_field", field });
      }
    }
  } else if (name === "bookings") {
    for (const field of [
      "customerId", "customerEmail", "service", "pickup", "drop",
      "date", "time", "vehicle", "quantity", "status"
    ]) requireString(field);
    requireTimestamp("createdAt");
    if (data.assignedDriverId !== undefined &&
        data.assignedDriverId !== null &&
        !isNonEmptyString(data.assignedDriverId)) {
      issues.push({ reason: "invalid_assigned_driver_id", field: "assignedDriverId" });
    }
  } else if (name === "driverApplications") {
    for (const field of ["ownerUid", "applicantEmail", "name", "phone", "registration", "vehicleType", "capacity", "status"]) {
      requireString(field);
    }
    if (!["pending", "approved", "rejected"].includes(data.status)) {
      issues.push({ reason: "unsupported_application_status", field: "status" });
    }
    requireTimestamp("createdAt");
    if (data.reviewedAt !== undefined && data.reviewedAt !== null &&
        !isFirestoreTimestamp(data.reviewedAt)) {
      issues.push({ reason: "invalid_optional_timestamp", field: "reviewedAt" });
    }
  } else if (name === "goodsVehicles") {
    const capacity = data.capacityKg ?? data.capacity_kg;
    if (typeof capacity !== "number" || !Number.isFinite(capacity) || capacity <= 0 || capacity > 100000) {
      issues.push({ reason: "invalid_vehicle_capacity", field: "capacityKg" });
    }
    if (!["pending", "approved", "rejected"].includes(data.status)) {
      issues.push({ reason: "unsupported_vehicle_status", field: "status" });
    }
  }
  return issues;
}

export function inspectExport(inputDir) {
  const manifestPath = path.join(inputDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (manifest.format !== "govehicle-firestore-ndjson-v1" || manifest.readOnly !== true) {
    throw new Error("Unsupported or unsafe export manifest format");
  }

  const structurallyValid = { users: [], bookings: [], driverApplications: [] };

  const report = {
    mode: "DRY_RUN_ONLY_NO_DATABASE_CONNECTION_NO_WRITES",
    exportedAt: manifest.exportedAt,
    mappingVersion: 2,
    collections: {},
    totals: { documents: 0, candidateRows: 0, issues: 0 }
  };

  for (const name of COLLECTIONS) {
    const file = path.join(inputDir, `${name}.ndjson`);
    if (!fs.existsSync(file)) throw new Error(`Missing collection file: ${name}.ndjson`);
    const issues = [];
    const parsed = [];
    let documentCount = 0;

    for (const [index, line] of fs.readFileSync(file, "utf8").split(/\r?\n/).entries()) {
      if (!line.trim()) continue;
      let record;
      try {
        record = JSON.parse(line);
      } catch {
        issues.push({ line: index + 1, reason: "invalid_json" });
        continue;
      }
      documentCount++;
      parsed.push({ record, line: index + 1 });
    }

    const idCounts = new Map();
    for (const { record } of parsed) {
      if (record && typeof record.id === "string" && record.id) {
        idCounts.set(record.id, (idCounts.get(record.id) || 0) + 1);
      }
    }

    let candidateRows = 0;
    for (const { record, line } of parsed) {
      if (!record || record.collection !== name || !isNonEmptyString(record.id)) {
        issues.push({ line, reason: "invalid_collection_or_document_id" });
        continue;
      }
      if (idCounts.get(record.id) > 1) {
        issues.push({ line, id: record.id, reason: "duplicate_document_id" });
        continue;
      }
      if (!record.data || typeof record.data !== "object" || Array.isArray(record.data)) {
        issues.push({ line, id: record.id, reason: "invalid_document_data" });
        continue;
      }

      const recordIssues = validateKnownRecord(name, record.data, record.id);
      if (recordIssues.length) {
        for (const issue of recordIssues) issues.push({ line, id: record.id, ...issue });
        continue;
      }
      candidateRows++;
      if (structurallyValid[name]) structurallyValid[name].push({ record, line });
    }

    const declared = manifest.collections?.[name]?.count;
    if (declared !== documentCount) {
      issues.push({ reason: "manifest_count_mismatch", declared, actual: documentCount });
    }

    report.collections[name] = {
      targetTable: TARGETS[name],
      sourceDocuments: documentCount,
      candidateRows,
      issues
    };
    report.totals.documents += documentCount;
    report.totals.issues += issues.length;
  }

  // Validate cross-collection references only after each collection has passed its own checks.
  const eligibleUsers = new Map(structurallyValid.users.map(({ record }) => [record.data.uid, record.data]));
  const invalidRelationalRows = new Set();
  const addReferenceIssue = (collection, entry, field, reason) => {
    const key = `${collection}:${entry.record.id}`;
    if (!invalidRelationalRows.has(key)) {
      invalidRelationalRows.add(key);
      report.collections[collection].candidateRows--;
    }
    report.collections[collection].issues.push({
      line: entry.line,
      id: entry.record.id,
      reason,
      field
    });
    report.totals.issues++;
  };

  for (const entry of structurallyValid.bookings) {
    const data = entry.record.data;
    if (!eligibleUsers.has(data.customerId)) {
      addReferenceIssue("bookings", entry, "customerId", "unresolved_user_reference");
    }
    if (data.assignedDriverId !== undefined && data.assignedDriverId !== null) {
      const driver = eligibleUsers.get(data.assignedDriverId);
      if (!driver) {
        addReferenceIssue("bookings", entry, "assignedDriverId", "unresolved_user_reference");
      } else if (driver.role !== "driver") {
        addReferenceIssue("bookings", entry, "assignedDriverId", "referenced_user_is_not_driver");
      }
    }
  }

  for (const entry of structurallyValid.driverApplications) {
    const owner = eligibleUsers.get(entry.record.data.ownerUid);
    if (!owner) {
      addReferenceIssue("driverApplications", entry, "ownerUid", "unresolved_user_reference");
    } else if (owner.role !== "driver") {
      addReferenceIssue("driverApplications", entry, "ownerUid", "referenced_user_is_not_driver");
    }
  }

  report.totals.candidateRows = Object.values(report.collections)
    .reduce((total, collection) => total + collection.candidateRows, 0);
  return report;
}

async function main() {
  if (!process.argv.includes("--dry-run")) {
    throw new Error("This tool is validation-only. Pass --dry-run.");
  }
  const inputDir = path.resolve(process.env.GOVEHICLE_EXPORT_DIR || "private-firestore-export");
  const report = inspectExport(inputDir);
  const output = JSON.stringify(report, null, 2) + "\n";
  const reportPath = path.join(inputDir, "d1-dry-run-report.json");
  fs.writeFileSync(reportPath, output, { mode: 0o600 });
  process.stdout.write(output);
  if (report.totals.issues) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

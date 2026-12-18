#!/usr/bin/env node
/**
 * Validation-only D1 import preview. It never opens a D1 database and has no
 * write path. It checks export integrity, collection allowlists, IDs and
 * minimum fields, then emits a deterministic reconciliation report.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { COLLECTIONS } from "./export-firestore-for-d1.mjs";

const REQUIRED = {
  users: [["email"]],
  bookings: [["customerUid", "customer_uid", "customerId"], ["status"]],
  driverApplications: [["ownerUid", "owner_uid", "userId"], ["status"]],
  fareSettings: [["settings", "settingsJson", "baseFare", "updatedAt", "updated_at"]],
  goodsVehicles: [["ownerUid", "owner_uid"], ["registration"], ["vehicleType", "vehicle_type"], ["capacityKg", "capacity_kg"], ["status"]],
  rideOffers: [["driverUid", "driver_uid"], ["status"]],
  seatBookings: [["offerId", "offer_id"], ["customerUid", "customer_uid"], ["driverUid", "driver_uid"], ["status"]],
  sosAlerts: [["ownerUid", "owner_uid", "userId"], ["contactName", "contact_name"], ["contactPhone", "contact_phone"], ["status"]]
};
const TARGETS = {
  users: "users", bookings: "bookings", driverApplications: "driver_applications",
  fareSettings: "fare_settings", goodsVehicles: "goods_vehicles",
  rideOffers: "ride_offers", seatBookings: "seat_bookings", sosAlerts: "sos_alerts"
};
const hasAllGroups = (obj, groups) => groups.every(keys => keys.some(key => obj[key] !== undefined && obj[key] !== null && obj[key] !== ""));
export function inspectExport(inputDir) {
  const manifestPath = path.join(inputDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (manifest.format !== "govehicle-firestore-ndjson-v1" || manifest.readOnly !== true) {
    throw new Error("Unsupported or unsafe export manifest format");
  }
  const report = { mode: "DRY_RUN_ONLY_NO_DATABASE_CONNECTION_NO_WRITES", exportedAt: manifest.exportedAt, collections: {}, totals: { documents: 0, issues: 0 } };
  for (const name of COLLECTIONS) {
    const file = path.join(inputDir, `${name}.ndjson`);
    if (!fs.existsSync(file)) throw new Error(`Missing collection file: ${name}.ndjson`);
    const seen = new Set();
    const issues = [];
    let count = 0;
    for (const [index, line] of fs.readFileSync(file, "utf8").split(/\r?\n/).entries()) {
      if (!line.trim()) continue;
      let record;
      try { record = JSON.parse(line); } catch { issues.push({ line: index + 1, reason: "invalid_json" }); continue; }
      if (record.collection !== name || typeof record.id !== "string" || !record.id) {
        issues.push({ line: index + 1, reason: "invalid_collection_or_document_id" }); continue;
      }
      if (seen.has(record.id)) issues.push({ line: index + 1, id: record.id, reason: "duplicate_document_id" });
      seen.add(record.id);
      if (!record.data || typeof record.data !== "object" || Array.isArray(record.data)) {
        issues.push({ line: index + 1, id: record.id, reason: "invalid_document_data" }); continue;
      }
      const required = REQUIRED[name] || [];
      if (required.length && !hasAllGroups(record.data, required)) {
        issues.push({ line: index + 1, id: record.id, reason: "missing_minimum_fields", fields: required });
      }
      count++;
    }
    const declared = manifest.collections?.[name]?.count;
    if (declared !== count) issues.push({ reason: "manifest_count_mismatch", declared, actual: count });
    report.collections[name] = { targetTable: TARGETS[name], sourceDocuments: count, candidateRows: count - issues.filter(x => x.reason === "missing_minimum_fields" || x.reason === "invalid_document_data" || x.reason === "invalid_collection_or_document_id").length, issues };
    report.totals.documents += count;
    report.totals.issues += issues.length;
  }
  return report;
}
async function main() {
  if (!process.argv.includes("--dry-run")) throw new Error("This tool is validation-only. Pass --dry-run.");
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

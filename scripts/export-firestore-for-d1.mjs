#!/usr/bin/env node
/**
 * Read-only Firestore export for GoVehicle's D1 migration rehearsal.
 * This script NEVER writes to Firestore. It writes a local NDJSON snapshot.
 * Run only on a trusted machine with least-privilege Firestore read access.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { FieldPath, getFirestore } from "firebase-admin/firestore";

export const COLLECTIONS = Object.freeze([
  "users", "bookings", "driverApplications", "fareSettings",
  "goodsVehicles", "rideOffers", "seatBookings", "sosAlerts"
]);

function encode(value) {
  if (value && typeof value.toDate === "function") {
    return { __type: "firestore-timestamp", value: value.toDate().toISOString() };
  }
  if (value instanceof Date) return { __type: "date", value: value.toISOString() };
  if (value && typeof value.latitude === "number" && typeof value.longitude === "number") {
    return { __type: "firestore-geopoint", latitude: value.latitude, longitude: value.longitude };
  }
  if (value && typeof value.path === "string" && value.firestore) {
    return { __type: "firestore-document-reference", path: value.path };
  }
  if (value instanceof Uint8Array) return { __type: "firestore-bytes", base64: Buffer.from(value).toString("base64") };
  if (Array.isArray(value)) return value.map(encode);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]));
  }
  return value;
}

export async function exportFirestore({ db, outDir, collections = COLLECTIONS, pageSize = 400 }) {
  if (!db || !outDir) throw new Error("db and outDir are required");
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 500) throw new Error("pageSize must be 1..500");
  const allowed = new Set(COLLECTIONS);
  for (const name of collections) if (!allowed.has(name)) throw new Error(`Collection not allowlisted: ${name}`);
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) throw new Error("Export directory must be empty; choose a new GOVEHICLE_EXPORT_DIR to avoid overwriting existing files.");
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(outDir, 0o700);
  const summary = { format: "govehicle-firestore-ndjson-v1", exportedAt: new Date().toISOString(), readOnly: true, collections: {} };
  for (const name of collections) {
    const file = path.join(outDir, `${name}.ndjson`);
    const fd = fs.openSync(file, "wx", 0o600);
    let last = null;
    let count = 0;
    try {
      while (true) {
        let query = db.collection(name).orderBy(FieldPath.documentId()).limit(pageSize);
        if (last) query = query.startAfter(last);
        const page = await query.get();
        if (page.empty) break;
        for (const doc of page.docs) {
          const record = { collection: name, id: doc.id, path: doc.ref.path, data: encode(doc.data()) };
          fs.writeSync(fd, JSON.stringify(record) + "\n");
          count++;
        }
        last = page.docs[page.docs.length - 1];
        if (page.size < pageSize) break;
      }
    } finally {
      fs.closeSync(fd);
    }
    summary.collections[name] = { count, file: path.basename(file) };
  }
  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(summary, null, 2), { mode: 0o600, flag: "wx" });
  return summary;
}

async function main() {
  if (!process.argv.includes("--confirm-read-only")) {
    throw new Error("Refusing to connect. Re-run with --confirm-read-only after reviewing the export scope.");
  }
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("Set FIREBASE_PROJECT_ID to the GoVehicle Firebase project ID.");
  const outDir = path.resolve(process.env.GOVEHICLE_EXPORT_DIR || path.join(os.tmpdir(), `govehicle-firestore-export-${randomUUID()}`));
  const repoRoot = path.resolve(process.cwd()) + path.sep;
  if (outDir === path.resolve(process.cwd()) || outDir.startsWith(repoRoot)) {
    throw new Error("Refusing to write personal data inside the repository. Set GOVEHICLE_EXPORT_DIR to a private folder outside the project.");
  }
  const app = initializeApp({ credential: applicationDefault(), projectId });
  try {
    const summary = await exportFirestore({ db: getFirestore(app), outDir });
    process.stdout.write(JSON.stringify({ outDir, summary }, null, 2) + "\n");
  } finally {
    await app.delete();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

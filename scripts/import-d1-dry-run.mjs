const COLLECTIONS = Object.freeze({
  users: { table: 'users', required: ['email'], key: 'uid' },
  bookings: { table: 'bookings', required: ['customer_uid', 'status'], key: 'id' },
  driverApplications: { table: 'driver_applications', required: ['owner_uid', 'status'], key: 'application_id' },
  fareSettings: { table: 'fare_settings', required: [], key: 'setting_id' },
  goodsVehicles: { table: 'goods_vehicles', required: ['owner_uid', 'registration', 'vehicle_type', 'capacity_kg', 'status'], key: 'vehicle_id' },
  rideOffers: { table: 'ride_offers', required: ['driver_uid', 'status', 'departure_at'], key: 'offer_id' },
  seatBookings: { table: 'seat_bookings', required: ['offer_id', 'customer_uid', 'driver_uid', 'status'], key: 'seat_booking_id' },
  sosAlerts: { table: 'sos_alerts', required: ['owner_uid', 'user_role', 'contact_name', 'contact_phone', 'status'], key: 'alert_id' }
});

const first = (...values) => values.find(value => value !== undefined && value !== null && value !== '');
const text = value => typeof value === 'string' ? value.trim() : '';
const finite = value => typeof value === 'number' && Number.isFinite(value);

function projectRecord(collection, doc) {
  const data = doc.data;
  const row = { id: doc.id };
  switch (collection) {
    case 'users':
      row.uid = doc.id;
      row.email = text(first(data.email, data.emailAddress));
      row.role = first(data.role, 'customer');
      row.driver_approved = data.driverApproved === true || data.driver_approved === 1 ? 1 : 0;
      row.is_online = data.isOnline === true || data.is_online === 1 ? 1 : 0;
      row.profile_json = JSON.stringify(data);
      break;
    case 'bookings':
      row.customer_uid = text(first(data.customerUid, data.customer_uid, data.customerId));
      row.owner_uid = text(first(data.ownerUid, data.owner_uid, data.driverUid)) || null;
      row.status = text(data.status);
      row.payment_status = text(first(data.paymentStatus, data.payment_status)) || 'unpaid';
      row.booking_json = JSON.stringify(data);
      row.created_at = first(data.createdAt, data.created_at, null);
      row.updated_at = first(data.updatedAt, data.updated_at, row.created_at);
      break;
    case 'driverApplications':
      row.application_id = doc.id;
      row.owner_uid = text(first(data.ownerUid, data.owner_uid, data.userId, data.uid));
      row.status = text(data.status);
      row.application_json = JSON.stringify(data);
      row.created_at = first(data.createdAt, data.created_at, null);
      break;
    case 'fareSettings':
      row.setting_id = doc.id;
      row.settings_json = JSON.stringify(data);
      row.version = text(data.version) || null;
      row.updated_at = first(data.updatedAt, data.updated_at, null);
      break;
    case 'goodsVehicles':
      row.vehicle_id = doc.id;
      row.owner_uid = text(first(data.ownerUid, data.owner_uid, data.driverUid));
      row.registration = text(first(data.registration, data.registrationNumber, data.vehicleNumber));
      row.vehicle_type = text(first(data.vehicleType, data.vehicle_type, data.type));
      row.capacity_kg = first(data.capacityKg, data.capacity_kg, data.capacity);
      row.status = text(first(data.status, data.approvalStatus));
      row.availability = data.availability === 'online' || data.isOnline === true ? 'online' : 'offline';
      row.vehicle_json = JSON.stringify(data);
      row.created_at = first(data.createdAt, data.created_at, null);
      row.updated_at = first(data.updatedAt, data.updated_at, row.created_at);
      break;
    case 'rideOffers':
      row.offer_id = doc.id;
      row.driver_uid = text(first(data.driverUid, data.ownerUid, data.driver_uid));
      row.status = text(data.status);
      row.offer_json = JSON.stringify(data);
      row.departure_at = first(data.departureAt, data.departure_at, null);
      row.created_at = first(data.createdAt, data.created_at, null);
      row.updated_at = first(data.updatedAt, data.updated_at, row.created_at);
      break;
    case 'seatBookings':
      row.seat_booking_id = doc.id;
      row.offer_id = text(first(data.offerId, data.offer_id));
      row.customer_uid = text(first(data.customerUid, data.customer_uid, data.userId));
      row.driver_uid = text(first(data.driverUid, data.driver_uid));
      row.status = text(data.status);
      row.booking_json = JSON.stringify(data);
      row.created_at = first(data.createdAt, data.created_at, null);
      row.updated_at = first(data.updatedAt, data.updated_at, row.created_at);
      break;
    case 'sosAlerts':
      row.alert_id = doc.id;
      row.owner_uid = text(first(data.ownerUid, data.userId, data.uid));
      row.user_role = text(first(data.userRole, data.role));
      row.contact_name = text(first(data.contactName, data.emergencyContactName));
      row.contact_phone = text(first(data.contactPhone, data.emergencyContactPhone));
      row.status = text(data.status);
      break;
  }
  return row;
}

export function buildDryRunReport(exportData) {
  if (!exportData || exportData.format !== 'govehicle-firestore-export-v1' ||
      !exportData.collections || typeof exportData.collections !== 'object' ||
      Array.isArray(exportData.collections)) {
    throw new Error('Invalid export format: expected govehicle-firestore-export-v1 envelope');
  }

  const unknown = Object.keys(exportData.collections).filter(name => !COLLECTIONS[name]);
  if (unknown.length) throw new Error(`Unsupported collection: ${unknown.join(', ')}`);

  const report = {
    format: 'govehicle-d1-dry-run-report-v1',
    mode: 'DRY_RUN_NO_DATABASE_WRITES',
    sourceProjectId: exportData.projectId || null,
    exportedAt: exportData.exportedAt || null,
    generatedAt: new Date().toISOString(),
    collections: {},
    issues: [],
    totalSource: 0,
    totalReady: 0,
    totalBlocked: 0
  };

  for (const [collection, config] of Object.entries(COLLECTIONS)) {
    const docs = exportData.collections[collection] ?? [];
    if (!Array.isArray(docs)) throw new Error(`Collection ${collection} must be an array`);
    const ids = docs.filter(doc => doc && typeof doc.id === 'string').map(doc => doc.id);
    const duplicateIds = new Set(ids.filter((id, index) => ids.indexOf(id) !== index));
    let ready = 0;
    let blocked = 0;
    for (const doc of docs) {
      report.totalSource += 1;
      const validEnvelope = doc && typeof doc.id === 'string' && doc.id.length > 0 &&
        doc.data && typeof doc.data === 'object' && !Array.isArray(doc.data);
      const duplicate = validEnvelope && duplicateIds.has(doc.id);
      const row = validEnvelope ? projectRecord(collection, doc) : {};
      const invalidRole = collection === 'users' && !['customer', 'driver'].includes(row.role);
      const invalidStatus = collection === 'goodsVehicles' && !['pending', 'approved', 'rejected'].includes(row.status);
      const invalidCapacity = collection === 'goodsVehicles' && !finite(row.capacity_kg);
      const missing = config.required.filter(field => row[field] === undefined || row[field] === null || row[field] === '');
      if (!validEnvelope || duplicate || invalidRole || invalidStatus || invalidCapacity || missing.length) {
        blocked += 1;
        const code = !validEnvelope ? 'INVALID_DOCUMENT' : duplicate ? 'DUPLICATE_DOCUMENT_ID' :
          invalidRole ? 'UNSUPPORTED_USER_ROLE' : invalidStatus ? 'UNSUPPORTED_VEHICLE_STATUS' :
          invalidCapacity ? 'INVALID_VEHICLE_CAPACITY' : 'MISSING_REQUIRED_FIELDS';
        report.issues.push({ collection, code, missingFields: missing });
      } else {
        ready += 1;
      }
    }
    report.collections[collection] = {
      targetTable: config.table,
      source: docs.length,
      ready,
      blocked,
      targetKey: config.key
    };
    report.totalReady += ready;
    report.totalBlocked += blocked;
  }
  report.notes = [
    'No D1 binding is opened and no SQL statements are executed by this command.',
    'Ready means the source record passed the preliminary mapping checks; it is not approval for production import.',
    'Payment identifiers and money fields are retained in source JSON for review; no paid-state or monetary columns are auto-mapped.',
    'booking_locations has no direct source collection in the current inventory and is not imported.',
    'Review collection field mappings against a real export before any future import implementation.'
  ];
  return report;
}

async function main() {
  const args = process.argv.slice(2);
  const inputIndex = args.indexOf('--input');
  const outputIndex = args.indexOf('--out');
  if (inputIndex < 0 || !args[inputIndex + 1]) {
    throw new Error('Usage: node scripts/import-d1-dry-run.mjs --input <export.json> [--out <report.json>]');
  }
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const inputPath = path.resolve(args[inputIndex + 1]);
  const exportData = JSON.parse(await fs.readFile(inputPath, 'utf8'));
  const report = buildDryRunReport(exportData);
  const json = JSON.stringify(report, null, 2) + '\n';
  if (outputIndex >= 0 && args[outputIndex + 1]) {
    const outputPath = path.resolve(args[outputIndex + 1]);
    await fs.writeFile(outputPath, json, { mode: 0o600, flag: 'wx' });
    process.stdout.write(`Dry-run report saved: ${outputPath}\n`);
  }
  process.stdout.write([
    'GoVehicle Firestore → D1 dry-run (NO DATABASE WRITES)',
    `Source records: ${report.totalSource}`,
    `Preliminary ready: ${report.totalReady}`,
    `Blocked for review: ${report.totalBlocked}`,
    ...Object.entries(report.collections).filter(([, value]) => value.source > 0)
      .map(([name, value]) => `${name}: ${value.ready} ready / ${value.blocked} blocked`)
  ].join('\n') + '\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => { process.stderr.write(`Dry-run failed: ${error.message}\n`); process.exitCode = 1; });
}

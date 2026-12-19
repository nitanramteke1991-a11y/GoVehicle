-- Initial GoVehicle D1 schema. Money is stored as integer paise.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  customer_uid TEXT NOT NULL,
  owner_uid TEXT,
  status TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  payment_provider TEXT,
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  payment_amount_paise INTEGER,
  payment_currency TEXT NOT NULL DEFAULT 'INR',
  fare_total_paise INTEGER,
  commission_paise INTEGER,
  owner_payable_paise INTEGER,
  booking_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bookings_customer_status ON bookings(customer_uid, status, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_owner_status ON bookings(owner_uid, status, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_payment_status ON bookings(payment_status, status);
CREATE INDEX IF NOT EXISTS idx_bookings_razorpay_order ON bookings(razorpay_order_id);

CREATE TABLE IF NOT EXISTS fare_settings (
  setting_id TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL,
  version TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS razorpay_webhook_events (
  event_digest TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payment_id TEXT,
  order_id TEXT,
  processed_at TEXT NOT NULL
);

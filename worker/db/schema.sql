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
  paid_at TEXT,
  route_distance_verified INTEGER NOT NULL DEFAULT 0 CHECK (route_distance_verified IN (0, 1)),
  booking_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_customer_status
  ON bookings(customer_uid, status, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_owner_status
  ON bookings(owner_uid, status, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_driver_status
  ON bookings(owner_uid, status, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_payment_status
  ON bookings(payment_status, status);
CREATE INDEX IF NOT EXISTS idx_bookings_razorpay_order
  ON bookings(razorpay_order_id);

CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'driver')),
  driver_approved INTEGER NOT NULL DEFAULT 0 CHECK (driver_approved IN (0, 1)),
  is_online INTEGER NOT NULL DEFAULT 0 CHECK (is_online IN (0, 1)),
  profile_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_role_approval_online
  ON users(role, driver_approved, is_online);

CREATE TABLE IF NOT EXISTS driver_applications (
  application_id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  application_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  reviewed_by TEXT,
  reviewed_at TEXT,
  rejection_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_driver_applications_status_created
  ON driver_applications(status, created_at);
CREATE INDEX IF NOT EXISTS idx_driver_applications_owner_created
  ON driver_applications(owner_uid, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_driver_applications_one_pending_owner
  ON driver_applications(owner_uid) WHERE status = 'pending';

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

CREATE TABLE IF NOT EXISTS goods_vehicles (
  vehicle_id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  registration TEXT NOT NULL UNIQUE,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('Pickup', 'Mini Truck', 'Truck')),
  capacity_kg REAL NOT NULL CHECK (capacity_kg > 0 AND capacity_kg <= 100000),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  availability TEXT NOT NULL DEFAULT 'offline' CHECK (availability IN ('online', 'offline')),
  vehicle_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  reviewed_by TEXT,
  reviewed_at TEXT,
  rejection_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_goods_vehicles_owner_status
  ON goods_vehicles(owner_uid, status, updated_at);
CREATE INDEX IF NOT EXISTS idx_goods_vehicles_status_capacity
  ON goods_vehicles(status, capacity_kg, vehicle_type);
CREATE INDEX IF NOT EXISTS idx_goods_vehicles_status_availability
  ON goods_vehicles(status, availability, capacity_kg);

CREATE TABLE IF NOT EXISTS booking_locations (
  booking_id TEXT PRIMARY KEY,
  driver_uid TEXT NOT NULL,
  latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m REAL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booking_locations_driver_updated
  ON booking_locations(driver_uid, updated_at);

CREATE TABLE IF NOT EXISTS sos_alerts (
  alert_id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  user_role TEXT NOT NULL CHECK (user_role IN ('customer', 'driver')),
  account_name TEXT NOT NULL DEFAULT '',
  account_email TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL,
  contact_phone TEXT NOT NULL CHECK (length(contact_phone) = 10),
  latitude REAL CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude REAL CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  accuracy_m REAL CHECK (accuracy_m IS NULL OR accuracy_m BETWEEN 0 AND 10000),
  status TEXT NOT NULL CHECK (status IN ('open', 'acknowledged', 'resolved')),
  created_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_sos_alerts_created_status ON sos_alerts(created_at, status);

CREATE TABLE IF NOT EXISTS ride_offers (
  offer_id TEXT PRIMARY KEY,
  driver_uid TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'full', 'cancelled')),
  offer_json TEXT NOT NULL,
  departure_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ride_offers_status_departure ON ride_offers(status, departure_at);
CREATE INDEX IF NOT EXISTS idx_ride_offers_driver_departure ON ride_offers(driver_uid, departure_at);

CREATE TABLE IF NOT EXISTS seat_bookings (
  seat_booking_id TEXT PRIMARY KEY,
  offer_id TEXT NOT NULL,
  customer_uid TEXT NOT NULL,
  driver_uid TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'cancelled')),
  booking_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_seat_bookings_customer_created ON seat_bookings(customer_uid, created_at);
CREATE INDEX IF NOT EXISTS idx_seat_bookings_driver_created ON seat_bookings(driver_uid, created_at);

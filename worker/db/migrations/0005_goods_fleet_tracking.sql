CREATE TABLE IF NOT EXISTS goods_vehicles (
  vehicle_id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  registration TEXT NOT NULL UNIQUE,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('Pickup', 'Mini Truck', 'Truck')),
  capacity_kg REAL NOT NULL CHECK (capacity_kg > 0 AND capacity_kg <= 100000),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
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

-- Add authenticated user profiles and server-verified route-distance gate.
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

ALTER TABLE bookings ADD COLUMN route_distance_verified INTEGER NOT NULL DEFAULT 0 CHECK (route_distance_verified IN (0, 1));

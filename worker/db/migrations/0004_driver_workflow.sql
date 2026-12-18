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

CREATE INDEX IF NOT EXISTS idx_bookings_driver_status
  ON bookings(owner_uid, status, created_at);

CREATE INDEX IF NOT EXISTS idx_bookings_driver_status
  ON bookings(owner_uid, status, created_at);

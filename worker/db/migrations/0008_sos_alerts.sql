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

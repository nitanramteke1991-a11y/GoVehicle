ALTER TABLE goods_vehicles ADD COLUMN availability TEXT NOT NULL DEFAULT 'offline' CHECK (availability IN ('online', 'offline'));
CREATE INDEX IF NOT EXISTS idx_goods_vehicles_status_availability
  ON goods_vehicles(status, availability, capacity_kg);

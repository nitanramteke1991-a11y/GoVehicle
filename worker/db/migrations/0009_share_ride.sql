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

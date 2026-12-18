-- Add the server-confirmed payment capture timestamp.
ALTER TABLE bookings ADD COLUMN paid_at TEXT;

#!/usr/bin/env python3
"""Run the real D1 SQLite migrations against an in-memory SQLite database."""
from pathlib import Path
import json
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "worker" / "db" / "migrations"
REPOSITORY = ROOT / "worker" / "db" / "repository.mjs"


def apply_migrations(connection):
    files = sorted(MIGRATIONS.glob("*.sql"))
    assert len(files) == 9, f"Expected nine ordered migrations, found {len(files)}"
    for path in files:
        connection.executescript(path.read_text(encoding="utf-8"))
    return files


def production_report_sql():
    source = REPOSITORY.read_text(encoding="utf-8")
    match = re.search(
        r"async getAdminReports\(range = null\).*?\x60(SELECT.*?FROM bookings\s+WHERE \(\?1 IS NULL OR \(created_at >= \?1 AND created_at < \?2\)\))\x60",
        source,
        re.S,
    )
    assert match, "Could not locate the production getAdminReports SQL"
    return match.group(1)


def booking(connection, booking_id, created_at, status, payment_status, fare, commission, owner, payload):
    connection.execute(
        """INSERT INTO bookings
        (id, customer_uid, status, payment_status, fare_total_paise,
         commission_paise, owner_payable_paise, booking_json, created_at, updated_at)
        VALUES (?, 'customer-1', ?, ?, ?, ?, ?, ?, ?, ?)""",
        (booking_id, status, payment_status, fare, commission, owner,
         json.dumps(payload), created_at, created_at),
    )


def main():
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    files = apply_migrations(db)

    # The canonical schema and the ordered migrations must describe the same
    # application tables, columns, and named indexes.
    canonical = sqlite3.connect(":memory:")
    canonical.executescript((ROOT / "worker" / "db" / "schema.sql").read_text(encoding="utf-8"))
    table_names = lambda conn: sorted(row[0] for row in conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    ))
    assert table_names(db) == table_names(canonical)
    for table in table_names(db):
        cols = lambda conn: sorted((r[1], r[2], r[3], r[4]) for r in conn.execute(f"PRAGMA table_info({table})"))
        assert cols(db) == cols(canonical), f"Column mismatch for {table}: {cols(db)} != {cols(canonical)}"
        indexes = lambda conn: sorted(r[1] for r in conn.execute(f"PRAGMA index_list({table})") if not r[1].startswith("sqlite_autoindex"))
        assert indexes(db) == indexes(canonical), f"Index mismatch for {table}"

    # The route verification flag must reject values outside its boolean domain.
    try:
        booking(db, "invalid-route-flag", "2026-12-01T00:00:00.000Z", "pending", "unpaid", 0, 0, 0, {})
        db.execute("UPDATE bookings SET route_distance_verified = 2 WHERE id = 'invalid-route-flag'")
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("route_distance_verified accepted a value outside 0/1")
    db.execute("DELETE FROM bookings WHERE id = 'invalid-route-flag'")

    db.execute(
        "INSERT INTO users (uid,email,role,driver_approved,is_online,profile_json,created_at,updated_at) VALUES "
        "('driver-1','d1@example.test','driver',1,1,'{}','2026-12-01','2026-12-01'),"
        "('driver-2','d2@example.test','driver',0,1,'{}','2026-12-01','2026-12-01')"
    )

    # New goods fleet, SOS, and Share Ride tables are migrated and constrained.
    db.execute(
        "INSERT INTO goods_vehicles (vehicle_id, owner_uid, registration, vehicle_type, capacity_kg, status, vehicle_json, created_at, updated_at) "
        "VALUES ('goods-1','driver-1','MH34AB1234','Pickup',1500,'approved','{}','2026-12-01','2026-12-01')"
    )
    assert db.execute("SELECT availability FROM goods_vehicles WHERE vehicle_id='goods-1'").fetchone()[0] == "offline"
    db.execute("UPDATE goods_vehicles SET availability='online' WHERE vehicle_id='goods-1'")
    assert db.execute("SELECT availability FROM goods_vehicles WHERE vehicle_id='goods-1'").fetchone()[0] == "online"

    db.execute(
        "INSERT INTO sos_alerts (alert_id,owner_uid,user_role,contact_name,contact_phone,status,created_at) "
        "VALUES ('sos-1','customer-1','customer','Family','9876543210','open','2026-12-01')"
    )
    try:
        db.execute(
            "INSERT INTO sos_alerts (alert_id,owner_uid,user_role,contact_name,contact_phone,status,created_at) "
            "VALUES ('sos-invalid','customer-1','customer','Family','123','open','2026-12-01')"
        )
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("SOS accepted an invalid emergency phone")

    db.execute(
        "INSERT INTO ride_offers (offer_id,driver_uid,status,offer_json,departure_at,created_at,updated_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        ("offer-1", "driver-1", "open", json.dumps({"availableSeats": 2}),
         "2027-01-01T04:30:00.000Z", "2026-12-01", "2026-12-01"),
    )
    db.execute(
        "INSERT INTO seat_bookings (seat_booking_id,offer_id,customer_uid,driver_uid,status,booking_json,created_at,updated_at) "
        "VALUES ('seat-1','offer-1','customer-1','driver-1','pending','{}','2026-12-01','2026-12-01')"
    )
    assert db.execute("SELECT COUNT(*) FROM seat_bookings").fetchone()[0] == 1

    # Dec 1 IST begins at 2026-11-30 18:30 UTC. Dec 18 ends exclusively at
    # 2026-12-18 18:30 UTC.
    booking(db, "before", "2026-11-30T18:29:59.999Z", "pending", "unpaid", 0, 0, 0, {})
    booking(db, "start", "2026-11-30T18:30:00.000Z", "completed", "paid", 10000, 1000, 9000,
            {"serviceType": "goods", "goodsDetails": {"weightKg": 42.5}})
    booking(db, "middle", "2026-12-10T10:00:00.000Z", "pending", "unpaid", 0, 0, 0,
            {"serviceType": "passenger"})
    booking(db, "end-minus", "2026-12-18T18:29:59.999Z", "cancelled", "paid", 5000, 500, 4500,
            {"serviceType": "goods", "goodsDetails": {"weightKg": 7.5}})
    booking(db, "end", "2026-12-18T18:30:00.000Z", "accepted", "unpaid", 0, 0, 0, {})

    sql = production_report_sql()
    params = ("2026-11-30T18:30:00.000Z", "2026-12-18T18:30:00.000Z")
    row = db.execute(sql, params).fetchone()
    expected = {
        "totalBookings": 3, "pendingBookings": 1, "acceptedBookings": 0,
        "startedBookings": 0, "completedBookings": 1, "cancelledBookings": 1,
        "paidAmountPaise": 15000, "commissionPaise": 1500,
        "ownerPayablePaise": 13500, "goodsBookings": 2,
        "goodsCompleted": 1, "goodsWeightKg": 50.0,
        "approvedDrivers": 1, "onlineDrivers": 1,
    }
    actual = {key: row[key] for key in expected}
    assert actual == expected, f"Date-filtered production report mismatch: {actual}"

    all_time = db.execute(sql, (None, None)).fetchone()
    assert all_time["totalBookings"] == 5
    assert all_time["paidAmountPaise"] == 15000

    # The partial unique index must prevent two pending applications for one owner.
    db.execute(
        "INSERT INTO driver_applications (application_id,owner_uid,status,application_json,created_at) "
        "VALUES ('app-1','driver-1','pending','{}','2026-12-01')"
    )
    try:
        db.execute(
            "INSERT INTO driver_applications (application_id,owner_uid,status,application_json,created_at) "
            "VALUES ('app-2','driver-1','pending','{}','2026-12-02')"
        )
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("Duplicate pending driver application was accepted")

    print(f"PASS: applied {len(files)} migrations; schema parity, route guard, report SQL, IST boundaries, and uniqueness checks passed")


if __name__ == "__main__":
    main()

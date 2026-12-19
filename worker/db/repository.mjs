function parseJson(value, fallback = null) {
  if (typeof value !== 'string') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

function requireDb(db) {
  if (!db || typeof db.prepare !== 'function') throw new TypeError('A Cloudflare D1 binding is required.');
  return db;
}

export function createRepository(binding) {
  const db = requireDb(binding);
  return {
    async getBooking(bookingId) {
      const row = await db.prepare('SELECT * FROM bookings WHERE id = ?1').bind(bookingId).first();
      if (!row) return null;
      return { ...row, booking: parseJson(row.booking_json, {}) };
    },

    async getCustomerBooking(bookingId, customerUid) {
      const row = await db.prepare(
        'SELECT * FROM bookings WHERE id = ?1 AND customer_uid = ?2'
      ).bind(bookingId, customerUid).first();
      return row ? { ...row, booking: parseJson(row.booking_json, {}) } : null;
    },

    async saveVerifiedBookingRoute({ bookingId, customerUid, distanceKm, durationSeconds, provider, now }) {
      const result = await db.prepare(
        `UPDATE bookings SET route_distance_verified = 1,
          booking_json = json_set(booking_json,
            '$.distanceKm', ?1, '$.routeDistanceVerified', true,
            '$.routeVerifiedAt', ?2, '$.routeProvider', ?3,
            '$.estimatedDurationMin', ?4),
          updated_at = ?2
        WHERE id = ?5 AND customer_uid = ?6 AND status = 'pending'
          AND payment_status IN ('unpaid', 'failed')`
      ).bind(distanceKm, now, provider, Math.max(1, Math.round(durationSeconds / 60)), bookingId, customerUid).run();
      if (!result.meta || result.meta.changes !== 1) {
        throw Object.assign(new Error('Booking is not eligible for route verification.'), { status: 409 });
      }
      return this.getBooking(bookingId);
    },

    async getAdminBookingDetails(bookingId) {
      const record = await this.getBooking(bookingId);
      if (!record) return null;
      const customerProfile = await this.getUserProfile(record.customer_uid);
      const driverProfile = record.owner_uid ? await this.getUserProfile(record.owner_uid) : null;
      const driverApplication = record.owner_uid ? await this.getLatestDriverApplication(record.owner_uid) : null;
      const profileSummary = profile => profile ? {
        uid: profile.uid || '',
        name: profile.name || '',
        email: profile.email || '',
        phone: profile.phone || '',
        registration: profile.registration || '',
        vehicleType: profile.vehicleType || '',
        capacity: profile.capacity || '',
        driverApproved: profile.driverApproved === true,
        isOnline: profile.isOnline === true
      } : null;
      return {
        booking: {
          ...record.booking,
          id: record.id,
          customerUid: record.customer_uid,
          ownerUid: record.owner_uid,
          status: record.status,
          paymentStatus: record.payment_status,
          createdAt: record.created_at,
          updatedAt: record.updated_at
        },
        payment: {
          provider: record.payment_provider || null,
          orderId: record.razorpay_order_id || null,
          paymentId: record.razorpay_payment_id || null,
          amountPaise: Number.isSafeInteger(record.payment_amount_paise) ? record.payment_amount_paise : null,
          currency: record.payment_currency || 'INR',
          commissionPaise: Number.isSafeInteger(record.commission_paise) ? record.commission_paise : null,
          ownerPayablePaise: Number.isSafeInteger(record.owner_payable_paise) ? record.owner_payable_paise : null,
          paidAt: record.paid_at || null,
          routeDistanceVerified: record.route_distance_verified === 1
        },
        customer: profileSummary(customerProfile),
        driver: profileSummary(driverProfile),
        driverApplication
      };
    },

    async getFareSettings(settingId = 'default') {
      const row = await db.prepare(
        'SELECT settings_json, version, updated_at FROM fare_settings WHERE setting_id = ?1'
      ).bind(settingId).first();
      return row ? { ...parseJson(row.settings_json, {}), version: row.version, updatedAt: row.updated_at } : null;
    },


    async getUserProfile(uid) {
      const row = await db.prepare('SELECT profile_json FROM users WHERE uid = ?1').bind(uid).first();
      return row ? parseJson(row.profile_json, null) : null;
    },

    async createUserProfile(profile, now = new Date().toISOString()) {
      const safe = { ...profile, driverApproved: false, isOnline: false };
      await db.prepare(
        `INSERT OR IGNORE INTO users (uid, email, role, driver_approved, is_online, profile_json, created_at, updated_at)
         VALUES (?1, ?2, 'customer', 0, 0, ?3, ?4, ?4)`
      ).bind(profile.uid, profile.email || '', JSON.stringify(safe), now).run();
      return this.getUserProfile(profile.uid);
    },

    async updateUserProfile(uid, patch, now = new Date().toISOString()) {
      const current = await this.getUserProfile(uid);
      if (!current) return null;
      const updated = { ...current, ...patch, updatedAt: now };
      const result = await db.prepare(
        'UPDATE users SET profile_json = ?1, updated_at = ?2 WHERE uid = ?3'
      ).bind(JSON.stringify(updated), now, uid).run();
      if (!result.meta || result.meta.changes !== 1) return null;
      return updated;
    },

    async saveFareSettings(settings, updatedBy, now = new Date().toISOString()) {
      const existing = await this.getFareSettings('default');
      const version = Number(existing?.version || 0) + 1;
      const saved = { ...settings, version, updatedAt: now, updatedBy };
      await db.prepare(
        `INSERT INTO fare_settings (setting_id, settings_json, version, updated_at)
         VALUES ('default', ?1, ?2, ?3)
         ON CONFLICT(setting_id) DO UPDATE SET
           settings_json = excluded.settings_json,
           version = excluded.version,
           updated_at = excluded.updated_at`
      ).bind(JSON.stringify(saved), String(version), now).run();
      return saved;
    },

    async createBooking({ bookingId, customerUid, booking, now = new Date().toISOString() }) {
      await db.prepare(
        `INSERT INTO bookings
          (id, customer_uid, owner_uid, status, payment_status, route_distance_verified, booking_json, created_at, updated_at)
         VALUES (?1, ?2, NULL, 'pending', 'unpaid', 0, ?3, ?4, ?4)`
      ).bind(bookingId, customerUid, JSON.stringify(booking), now).run();
      return bookingId;
    },

    async listCustomerBookings(customerUid, limit = 100) {
      const result = await db.prepare(
        'SELECT id, status, payment_status, booking_json, created_at, updated_at FROM bookings WHERE customer_uid = ?1 ORDER BY created_at DESC LIMIT ?2'
      ).bind(customerUid, Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({
        id: row.id, status: row.status, paymentStatus: row.payment_status,
        createdAt: row.created_at, updatedAt: row.updated_at,
        ...parseJson(row.booking_json, {})
      }));
    },

    async getAdminReports(range = null) {
      const row = await db.prepare(
        `SELECT
          COUNT(*) AS totalBookings,
          COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pendingBookings,
          COALESCE(SUM(CASE WHEN status = 'accepted' THEN 1 ELSE 0 END), 0) AS acceptedBookings,
          COALESCE(SUM(CASE WHEN status = 'started' THEN 1 ELSE 0 END), 0) AS startedBookings,
          COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completedBookings,
          COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelledBookings,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN COALESCE(fare_total_paise, 0) ELSE 0 END), 0) AS paidAmountPaise,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN COALESCE(commission_paise, 0) ELSE 0 END), 0) AS commissionPaise,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN COALESCE(owner_payable_paise, 0) ELSE 0 END), 0) AS ownerPayablePaise,
          COALESCE(SUM(CASE WHEN json_extract(booking_json, '$.serviceType') = 'goods' THEN 1 ELSE 0 END), 0) AS goodsBookings,
          COALESCE(SUM(CASE WHEN json_extract(booking_json, '$.serviceType') = 'goods' AND status = 'completed' THEN 1 ELSE 0 END), 0) AS goodsCompleted,
          COALESCE(SUM(CASE WHEN json_extract(booking_json, '$.serviceType') = 'goods' THEN COALESCE(CAST(json_extract(booking_json, '$.goodsDetails.weightKg') AS REAL), 0) ELSE 0 END), 0) AS goodsWeightKg,
          (SELECT COUNT(*) FROM users WHERE role = 'driver' AND driver_approved = 1) AS approvedDrivers,
          (SELECT COUNT(*) FROM users WHERE role = 'driver' AND driver_approved = 1 AND is_online = 1) AS onlineDrivers
         FROM bookings
         WHERE (?1 IS NULL OR (created_at >= ?1 AND created_at < ?2))`
      ).bind(range?.startAt || null, range?.endBefore || null).first();
      const keys = [
        'totalBookings', 'pendingBookings', 'acceptedBookings', 'startedBookings',
        'completedBookings', 'cancelledBookings', 'paidAmountPaise', 'commissionPaise',
        'ownerPayablePaise', 'goodsBookings', 'goodsCompleted', 'goodsWeightKg',
        'approvedDrivers', 'onlineDrivers'
      ];
      return Object.fromEntries(keys.map(key => [key, Number(row?.[key] || 0)]));
    },

    async listAdminBookings(limit = 100) {
      const result = await db.prepare(
        'SELECT id, customer_uid, owner_uid, status, payment_status, booking_json, created_at, updated_at FROM bookings ORDER BY created_at DESC LIMIT ?1'
      ).bind(Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({
        id: row.id, customerUid: row.customer_uid, ownerUid: row.owner_uid,
        status: row.status, paymentStatus: row.payment_status,
        createdAt: row.created_at, updatedAt: row.updated_at,
        ...parseJson(row.booking_json, {})
      }));
    },


    async getLatestDriverApplication(uid) {
      const row = await db.prepare(
        'SELECT application_id, owner_uid, status, application_json, created_at, reviewed_by, reviewed_at, rejection_reason FROM driver_applications WHERE owner_uid = ?1 ORDER BY created_at DESC LIMIT 1'
      ).bind(uid).first();
      return row ? { id: row.application_id, ownerUid: row.owner_uid, status: row.status,
        ...parseJson(row.application_json, {}), createdAt: row.created_at,
        reviewedBy: row.reviewed_by, reviewedAt: row.reviewed_at, rejectionReason: row.rejection_reason } : null;
    },

    async createDriverApplication({ applicationId, ownerUid, application, now }) {
      const pending = await db.prepare(
        "SELECT application_id FROM driver_applications WHERE owner_uid = ?1 AND status = 'pending' LIMIT 1"
      ).bind(ownerUid).first();
      if (pending) throw Object.assign(new Error('तुमचा Driver अर्ज आधीच प्रलंबित आहे.'), { status: 409 });
      try {
        await db.prepare(
          "INSERT INTO driver_applications (application_id, owner_uid, status, application_json, created_at) VALUES (?1, ?2, 'pending', ?3, ?4)"
        ).bind(applicationId, ownerUid, JSON.stringify(application), now).run();
      } catch (error) {
        if (/unique constraint|constraint failed/i.test(String(error?.message || error))) {
          throw Object.assign(new Error('तुमचा Driver अर्ज आधीच प्रलंबित आहे.'), { status: 409 });
        }
        throw error;
      }
      return this.getLatestDriverApplication(ownerUid);
    },

    async listDriverApplications(status = 'pending', limit = 100) {
      const result = await db.prepare(
        'SELECT application_id, owner_uid, status, application_json, created_at, reviewed_by, reviewed_at, rejection_reason FROM driver_applications WHERE (?1 IS NULL OR status = ?1) ORDER BY created_at DESC LIMIT ?2'
      ).bind(status, Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({
        id: row.application_id, ownerUid: row.owner_uid, status: row.status,
        ...parseJson(row.application_json, {}), createdAt: row.created_at,
        reviewedBy: row.reviewed_by, reviewedAt: row.reviewed_at, rejectionReason: row.rejection_reason
      }));
    },

    async reviewDriverApplication({ applicationId, reviewerUid, decision, reason = '', now }) {
      if (!['approved', 'rejected'].includes(decision)) throw Object.assign(new Error('अर्जाचा निर्णय योग्य नाही.'), { status: 400 });
      if (typeof db.batch !== 'function') throw new TypeError('D1 batch transactions are required.');
      const review = db.prepare(
        `UPDATE driver_applications SET status = ?1, reviewed_by = ?2, reviewed_at = ?3, rejection_reason = ?4
         WHERE application_id = ?5 AND status = 'pending'
           AND EXISTS (SELECT 1 FROM users WHERE uid = driver_applications.owner_uid)`
      ).bind(decision, reviewerUid, now, reason, applicationId);
      const promote = db.prepare(
        `UPDATE users SET role = 'driver', driver_approved = 1, is_online = 0,
           profile_json = json_set(profile_json,
             '$.role', 'driver', '$.driverApproved', true, '$.isOnline', false,
             '$.name', COALESCE(json_extract((SELECT application_json FROM driver_applications WHERE application_id = ?2), '$.name'), json_extract(profile_json, '$.name'), ''),
             '$.phone', COALESCE(json_extract((SELECT application_json FROM driver_applications WHERE application_id = ?2), '$.phone'), json_extract(profile_json, '$.phone'), ''),
             '$.registration', COALESCE(json_extract((SELECT application_json FROM driver_applications WHERE application_id = ?2), '$.registration'), ''),
             '$.vehicleType', COALESCE(json_extract((SELECT application_json FROM driver_applications WHERE application_id = ?2), '$.vehicleType'), ''),
             '$.capacity', COALESCE(json_extract((SELECT application_json FROM driver_applications WHERE application_id = ?2), '$.capacity'), ''),
             '$.updatedAt', ?1),
           updated_at = ?1
         WHERE uid = (SELECT owner_uid FROM driver_applications WHERE application_id = ?2 AND status = 'approved' AND reviewed_by = ?3 AND reviewed_at = ?1)
           AND ?4 = 'approved'`
      ).bind(now, applicationId, reviewerUid, decision);
      const results = await db.batch([review, promote]);
      const changed = results?.[0]?.meta?.changes || 0;
      if (changed !== 1) throw Object.assign(new Error('अर्ज सापडला नाही किंवा आधीच तपासला आहे.'), { status: 409 });
      return { reviewed: true, approved: decision === 'approved', profilePromoted: decision === 'approved' };
    },


    async listDrivers(limit = 100) {
      const result = await db.prepare(
        "SELECT uid, email, role, driver_approved, is_online, profile_json, created_at, updated_at FROM users WHERE role = 'driver' ORDER BY updated_at DESC LIMIT ?1"
      ).bind(Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({
        ...parseJson(row.profile_json, {}),
        uid: row.uid, email: row.email, role: row.role,
        driverApproved: row.driver_approved === 1,
        isOnline: row.is_online === 1,
        createdAt: row.created_at, updatedAt: row.updated_at
      }));
    },


    async getRideOffer(offerId) {
      const row = await db.prepare("SELECT offer_id, driver_uid, status, offer_json, departure_at FROM ride_offers WHERE offer_id = ?1").bind(offerId).first();
      return row ? { ...parseJson(row.offer_json, {}), id: row.offer_id, driverUid: row.driver_uid, status: row.status, departureAt: row.departure_at } : null;
    },

    async createRideOffer({ offerId, driverUid, offer, now }) {
      await db.prepare("INSERT INTO ride_offers (offer_id, driver_uid, status, offer_json, departure_at, created_at, updated_at) VALUES (?1, ?2, 'open', ?3, ?4, ?5, ?5)")
        .bind(offerId, driverUid, JSON.stringify(offer), offer.departureAt, now).run();
      return { id: offerId, driverUid, status: 'open', ...offer, createdAt: now };
    },

    async listRideOffers(limit = 100) {
      const result = await db.prepare("SELECT ro.offer_id, ro.driver_uid, ro.status, ro.offer_json, ro.departure_at FROM ride_offers ro JOIN users u ON u.uid = ro.driver_uid WHERE ro.status = 'open' AND u.role = 'driver' AND u.driver_approved = 1 AND u.is_online = 1 ORDER BY ro.departure_at ASC LIMIT ?1").bind(Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({ ...parseJson(row.offer_json, {}), id: row.offer_id, driverUid: row.driver_uid, status: row.status, departureAt: row.departure_at }));
    },

    async listDriverRideOffers(driverUid, limit = 100) {
      const result = await db.prepare("SELECT offer_id, driver_uid, status, offer_json, departure_at FROM ride_offers WHERE driver_uid = ?1 ORDER BY departure_at DESC LIMIT ?2").bind(driverUid, Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({ id: row.offer_id, driverUid: row.driver_uid, status: row.status, ...parseJson(row.offer_json, {}), departureAt: row.departure_at }));
    },

    async createSeatBooking({ bookingId, offerId, customerUid, driverUid, booking, seatCount, now }) {
      if (typeof db.batch !== 'function') throw new TypeError('D1 batch transactions are required.');
      const reserve = db.prepare(
        "UPDATE ride_offers SET offer_json = json_set(offer_json, '$.availableSeats', CAST(json_extract(offer_json, '$.availableSeats') AS INTEGER) - ?1, '$.reservedSeats', CAST(json_extract(offer_json, '$.reservedSeats') AS INTEGER) + ?1, '$.lastSeatBookingId', ?2), status = CASE WHEN CAST(json_extract(offer_json, '$.availableSeats') AS INTEGER) - ?1 = 0 THEN 'full' ELSE 'open' END, updated_at = ?3 WHERE offer_id = ?4 AND status = 'open' AND departure_at > ?3 AND CAST(json_extract(offer_json, '$.availableSeats') AS INTEGER) >= ?1"
      ).bind(seatCount, bookingId, now, offerId);
      const insert = db.prepare(
        "INSERT INTO seat_bookings (seat_booking_id, offer_id, customer_uid, driver_uid, status, booking_json, created_at, updated_at) SELECT ?1, ?2, ?3, ?4, 'pending', ?5, ?6, ?6 FROM ride_offers WHERE offer_id = ?2 AND json_extract(offer_json, '$.lastSeatBookingId') = ?1"
      ).bind(bookingId, offerId, customerUid, driverUid, JSON.stringify(booking), now);
      const results = await db.batch([reserve, insert]);
      if ((results?.[0]?.meta?.changes || 0) !== 1 || (results?.[1]?.meta?.changes || 0) !== 1) {
        throw Object.assign(new Error('आवश्यक सीट्स आता उपलब्ध नाहीत.'), { status: 409 });
      }
      return { id: bookingId, offerId, driverUid, status: 'pending', ...booking, createdAt: now };
    },

    async listSeatBookings({ field, uid, limit = 100 }) {
      const allowed = { customer: 'customer_uid', driver: 'driver_uid' };
      const column = allowed[field];
      if (!column) throw new TypeError('Invalid seat booking scope.');
      const result = await db.prepare("SELECT seat_booking_id, offer_id, customer_uid, driver_uid, status, booking_json, created_at FROM seat_bookings WHERE " + column + " = ?1 ORDER BY created_at DESC LIMIT ?2").bind(uid, Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({ id: row.seat_booking_id, offerId: row.offer_id, customerUid: row.customer_uid, driverUid: row.driver_uid, status: row.status, ...parseJson(row.booking_json, {}), createdAt: row.created_at }));
    },

    async listAdminRideShare(limit = 100) {
      const [offers, bookings] = await Promise.all([
        db.prepare("SELECT offer_id, driver_uid, status, offer_json, departure_at FROM ride_offers ORDER BY departure_at DESC LIMIT ?1").bind(limit).all(),
        db.prepare("SELECT seat_booking_id, offer_id, customer_uid, driver_uid, status, booking_json, created_at FROM seat_bookings ORDER BY created_at DESC LIMIT ?1").bind(limit).all()
      ]);
      return {
        offers: (offers.results || []).map(row => ({ ...parseJson(row.offer_json, {}), id: row.offer_id, driverUid: row.driver_uid, status: row.status, departureAt: row.departure_at })),
        bookings: (bookings.results || []).map(row => ({ id: row.seat_booking_id, offerId: row.offer_id, customerUid: row.customer_uid, driverUid: row.driver_uid, status: row.status, ...parseJson(row.booking_json, {}), createdAt: row.created_at }))
      };
    },

    async acceptSeatBooking({ bookingId, driverUid, now }) {
      const result = await db.prepare("UPDATE seat_bookings SET status = 'accepted', updated_at = ?1 WHERE seat_booking_id = ?2 AND driver_uid = ?3 AND status = 'pending'").bind(now, bookingId, driverUid).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('सीट बुकिंग उपलब्ध नाही किंवा आधीच स्वीकारले आहे.'), { status: 409 });
      return { id: bookingId, status: 'accepted', updatedAt: now };
    },

    async createSosAlert({ alertId, ownerUid, userRole, accountName, accountEmail, contactName, contactPhone, location, now }) {
      await db.prepare(
        "INSERT INTO sos_alerts (alert_id, owner_uid, user_role, account_name, account_email, contact_name, contact_phone, latitude, longitude, accuracy_m, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'open', ?11)"
      ).bind(alertId, ownerUid, userRole, accountName, accountEmail, contactName, contactPhone,
        location ? location.lat : null, location ? location.lng : null, location ? location.accuracyMeters : null, now).run();
      return { alertId, status: 'open', createdAt: now };
    },

    async listSosAlerts(limit = 50) {
      const result = await db.prepare(
        "SELECT alert_id, owner_uid, user_role, account_name, account_email, contact_name, contact_phone, latitude, longitude, accuracy_m, status, created_at, resolved_at FROM sos_alerts ORDER BY created_at DESC LIMIT ?1"
      ).bind(Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({
        id: row.alert_id, ownerUid: row.owner_uid, userRole: row.user_role,
        accountName: row.account_name, accountEmail: row.account_email,
        contactName: row.contact_name, contactPhone: row.contact_phone,
        location: row.latitude == null || row.longitude == null ? null : { lat: row.latitude, lng: row.longitude, accuracyMeters: row.accuracy_m },
        status: row.status, createdAt: row.created_at, resolvedAt: row.resolved_at
      }));
    },

    async updateSosAlertStatus({ alertId, status, now }) {
      const result = await db.prepare(
        "UPDATE sos_alerts SET status = ?1, resolved_at = CASE WHEN ?1 = 'resolved' THEN ?2 ELSE resolved_at END WHERE alert_id = ?3 AND status IN ('open', 'acknowledged')"
      ).bind(status, now, alertId).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('SOS अलर्ट सापडला नाही किंवा आधीच पूर्ण झाला आहे.'), { status: 409 });
      return { alertId, status, updatedAt: now };
    },

    async getAvailableGoodsVehicle(vehicleId) {
      const row = await db.prepare(
        `SELECT gv.vehicle_id, gv.owner_uid, gv.registration, gv.vehicle_type, gv.capacity_kg, gv.vehicle_json, gv.availability
         FROM goods_vehicles gv JOIN users u ON u.uid = gv.owner_uid
         WHERE gv.vehicle_id = ?1 AND gv.status = 'approved' AND gv.availability = 'online'
           AND u.role = 'driver' AND u.driver_approved = 1 AND u.is_online = 1`
      ).bind(vehicleId).first();
      return row ? { id: row.vehicle_id, ownerUid: row.owner_uid, registration: row.registration,
        vehicleType: row.vehicle_type, capacityKg: row.capacity_kg, availability: row.availability, ...parseJson(row.vehicle_json, {}) } : null;
    },

    async listAvailableGoodsVehicles({ vehicleType = null, minCapacityKg = 0, limit = 100 } = {}) {
      const result = await db.prepare(
        `SELECT gv.vehicle_id, gv.owner_uid, gv.registration, gv.vehicle_type, gv.capacity_kg, gv.vehicle_json, gv.availability
         FROM goods_vehicles gv JOIN users u ON u.uid = gv.owner_uid
         WHERE gv.status = 'approved' AND gv.availability = 'online' AND u.role = 'driver' AND u.driver_approved = 1 AND u.is_online = 1
           AND (?1 IS NULL OR gv.vehicle_type = ?1) AND gv.capacity_kg >= ?2
         ORDER BY gv.capacity_kg ASC LIMIT ?3`
      ).bind(vehicleType, minCapacityKg, Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({ id: row.vehicle_id, ownerUid: row.owner_uid,
        registration: row.registration, vehicleType: row.vehicle_type, capacityKg: row.capacity_kg,
        ...parseJson(row.vehicle_json, {}) }));
    },

    async setOwnerGoodsVehicleAvailability({ vehicleId, ownerUid, availability, now }) {
      const result = await db.prepare(
        "UPDATE goods_vehicles SET availability = ?1, updated_at = ?2 WHERE vehicle_id = ?3 AND owner_uid = ?4 AND status = 'approved' AND EXISTS (SELECT 1 FROM users WHERE uid = ?4 AND role = 'driver' AND driver_approved = 1 AND is_online = 1)"
      ).bind(availability, now, vehicleId, ownerUid).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('मंजूर Online Driver चे स्वतःचे वाहनच बदलता येईल.'), { status: 409 });
      return { id: vehicleId, availability, updatedAt: now };
    },

    async listOwnerGoodsVehicles(ownerUid, limit = 100) {
      const result = await db.prepare(
        'SELECT vehicle_id, owner_uid, registration, vehicle_type, capacity_kg, status, availability, vehicle_json, created_at, updated_at, reviewed_at, rejection_reason FROM goods_vehicles WHERE owner_uid = ?1 ORDER BY created_at DESC LIMIT ?2'
      ).bind(ownerUid, Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({ id: row.vehicle_id, ownerUid: row.owner_uid,
        registration: row.registration, vehicleType: row.vehicle_type, capacityKg: row.capacity_kg,
        status: row.status, ...parseJson(row.vehicle_json, {}), createdAt: row.created_at,
        updatedAt: row.updated_at, reviewedAt: row.reviewed_at, rejectionReason: row.rejection_reason }));
    },

    async registerGoodsVehicle({ vehicleId, ownerUid, registration, vehicleType, capacityKg, details, now }) {
      let result;
      try {
        result = await db.prepare(
          `INSERT INTO goods_vehicles (vehicle_id, owner_uid, registration, vehicle_type, capacity_kg, status, vehicle_json, created_at, updated_at)
           SELECT ?1, ?2, ?3, ?4, ?5, 'pending', ?6, ?7, ?7
           WHERE EXISTS (SELECT 1 FROM users WHERE uid = ?2 AND role = 'driver' AND driver_approved = 1)`
        ).bind(vehicleId, ownerUid, registration, vehicleType, capacityKg, JSON.stringify(details), now).run();
      } catch (error) {
        if (/unique constraint|constraint failed/i.test(String(error?.message || error))) {
          throw Object.assign(new Error('या वाहन क्रमांकाची नोंद आधीच आहे.'), { status: 409 });
        }
        throw error;
      }
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('मंजूर Driver खाते आवश्यक आहे.'), { status: 409 });
      return { id: vehicleId, ownerUid, registration, vehicleType, capacityKg, status: 'pending', ...details, createdAt: now };
    },

    async updateOwnerGoodsVehicle({ vehicleId, ownerUid, registration, vehicleType, capacityKg, details, now }) {
      let result;
      try {
        result = await db.prepare(
          `UPDATE goods_vehicles SET registration = ?1, vehicle_type = ?2, capacity_kg = ?3,
            vehicle_json = ?4, status = 'pending', reviewed_by = NULL, reviewed_at = NULL, rejection_reason = NULL, updated_at = ?5
           WHERE vehicle_id = ?6 AND owner_uid = ?7 AND status IN ('pending', 'rejected')`
        ).bind(registration, vehicleType, capacityKg, JSON.stringify(details), now, vehicleId, ownerUid).run();
      } catch (error) {
        if (/unique constraint|constraint failed/i.test(String(error?.message || error))) {
          throw Object.assign(new Error('या वाहन क्रमांकाची नोंद आधीच आहे.'), { status: 409 });
        }
        throw error;
      }
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('हे वाहन बदलण्यासाठी उपलब्ध नाही.'), { status: 409 });
      return { id: vehicleId, ownerUid, registration, vehicleType, capacityKg, status: 'pending', ...details, updatedAt: now };
    },

    async listAdminGoodsVehicles(status = 'pending', limit = 100) {
      const result = await db.prepare(
        'SELECT vehicle_id, owner_uid, registration, vehicle_type, capacity_kg, status, availability, vehicle_json, created_at, updated_at, reviewed_by, reviewed_at, rejection_reason FROM goods_vehicles WHERE (?1 IS NULL OR status = ?1) ORDER BY created_at DESC LIMIT ?2'
      ).bind(status, Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({ id: row.vehicle_id, ownerUid: row.owner_uid,
        registration: row.registration, vehicleType: row.vehicle_type, capacityKg: row.capacity_kg,
        status: row.status, ...parseJson(row.vehicle_json, {}), createdAt: row.created_at,
        updatedAt: row.updated_at, reviewedBy: row.reviewed_by, reviewedAt: row.reviewed_at,
        rejectionReason: row.rejection_reason }));
    },

    async reviewGoodsVehicle({ vehicleId, reviewerUid, decision, reason = '', now }) {
      if (!['approved', 'rejected'].includes(decision)) throw Object.assign(new Error('वाहनाचा निर्णय योग्य नाही.'), { status: 400 });
      const result = await db.prepare(
        `UPDATE goods_vehicles SET status = ?1, reviewed_by = ?2, reviewed_at = ?3, rejection_reason = ?4, updated_at = ?3
         WHERE vehicle_id = ?5 AND status = 'pending'
           AND EXISTS (SELECT 1 FROM users WHERE uid = goods_vehicles.owner_uid AND role = 'driver' AND driver_approved = 1)`
      ).bind(decision, reviewerUid, now, reason, vehicleId).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('वाहन सापडले नाही किंवा आधीच तपासले आहे.'), { status: 409 });
      return { reviewed: true, approved: decision === 'approved' };
    },

    async recordDriverLocation({ bookingId, driverUid, latitude, longitude, accuracyM, now }) {
      const result = await db.prepare(
        `INSERT INTO booking_locations (booking_id, driver_uid, latitude, longitude, accuracy_m, updated_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE EXISTS (SELECT 1 FROM bookings WHERE id = ?1 AND owner_uid = ?2 AND status = 'started'
           AND json_extract(booking_json, '$.serviceType') IN ('ride', 'goods'))
         ON CONFLICT(booking_id) DO UPDATE SET driver_uid = excluded.driver_uid,
           latitude = excluded.latitude, longitude = excluded.longitude, accuracy_m = excluded.accuracy_m, updated_at = excluded.updated_at
         WHERE booking_locations.driver_uid = excluded.driver_uid`
      ).bind(bookingId, driverUid, latitude, longitude, accuracyM, now).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('फक्त स्वतःच्या सुरू असलेल्या Trip साठी Location पाठवता येते.'), { status: 403 });
      return { bookingId, latitude, longitude, accuracyM, updatedAt: now };
    },

    async getCustomerTripLocation({ bookingId, customerUid }) {
      const row = await db.prepare(
        `SELECT l.booking_id, l.latitude, l.longitude, l.accuracy_m, l.updated_at
         FROM booking_locations l JOIN bookings b ON b.id = l.booking_id
         WHERE l.booking_id = ?1 AND b.customer_uid = ?2 AND b.status = 'started'`
      ).bind(bookingId, customerUid).first();
      return row ? { bookingId: row.booking_id, latitude: row.latitude, longitude: row.longitude,
        accuracyM: row.accuracy_m, updatedAt: row.updated_at } : null;
    },

    async markGoodsDeliveryArrived({ bookingId, driverUid, now }) {
      const result = await db.prepare(
        `UPDATE bookings SET booking_json = json_set(booking_json,
          '$.deliveryStatus', 'awaiting_customer_confirmation', '$.deliveryArrivedAt', ?1),
          updated_at = ?1
         WHERE id = ?2 AND owner_uid = ?3 AND status = 'started'
           AND json_extract(booking_json, '$.serviceType') = 'goods'
           AND (json_extract(booking_json, '$.deliveryStatus') IS NULL OR json_extract(booking_json, '$.deliveryStatus') = 'in_transit')`
      ).bind(now, bookingId, driverUid).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('हे Goods Delivery Arrival साठी पात्र नाही.'), { status: 409 });
      return this.getBooking(bookingId);
    },

    async confirmGoodsDelivery({ bookingId, customerUid, now }) {
      const result = await db.prepare(
        `UPDATE bookings SET status = 'completed',
          booking_json = json_set(booking_json, '$.status', 'completed', '$.deliveryStatus', 'received',
            '$.receiptConfirmedAt', ?1), updated_at = ?1
         WHERE id = ?2 AND customer_uid = ?3 AND status = 'started'
           AND json_extract(booking_json, '$.serviceType') = 'goods'
           AND json_extract(booking_json, '$.deliveryStatus') = 'awaiting_customer_confirmation'`
      ).bind(now, bookingId, customerUid).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('Delivery ग्राहकाकडून पुष्टी करण्यासाठी उपलब्ध नाही.'), { status: 409 });
      return this.getBooking(bookingId);
    },

    async setDriverAvailability(uid, isOnline, now) {
      const result = await db.prepare(
        `UPDATE users SET is_online = ?1,
          profile_json = json_set(profile_json, '$.isOnline', json(?2), '$.updatedAt', ?3),
          updated_at = ?3
         WHERE uid = ?4 AND role = 'driver' AND driver_approved = 1`
      ).bind(isOnline ? 1 : 0, isOnline ? 'true' : 'false', now, uid).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('मंजूर Driver खाते आवश्यक आहे.'), { status: 403 });
      return { isOnline };
    },

    async listAvailableBookings(uid, limit = 100) {
      const result = await db.prepare(
        `SELECT id, status, payment_status, booking_json, created_at, updated_at
         FROM bookings WHERE status = 'pending' AND owner_uid IS NULL AND payment_status = 'paid'
         AND (
           json_extract(booking_json, '$.serviceType') = 'ride'
           OR (json_extract(booking_json, '$.serviceType') = 'goods'
             AND EXISTS (SELECT 1 FROM goods_vehicles gv
               WHERE gv.vehicle_id = json_extract(bookings.booking_json, '$.goodsVehicleId')
                 AND gv.owner_uid = ?1 AND gv.status = 'approved'))
         )
         AND EXISTS (SELECT 1 FROM users WHERE uid = ?1 AND role = 'driver' AND driver_approved = 1 AND is_online = 1)
         ORDER BY created_at ASC LIMIT ?2`
      ).bind(uid, Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({ id: row.id, status: row.status, paymentStatus: row.payment_status,
        createdAt: row.created_at, updatedAt: row.updated_at, ...parseJson(row.booking_json, {}) }));
    },

    async listAssignedBookings(uid, limit = 100) {
      const result = await db.prepare(
        "SELECT id, status, payment_status, booking_json, created_at, updated_at FROM bookings WHERE owner_uid = ?1 ORDER BY created_at DESC LIMIT ?2"
      ).bind(uid, Math.max(1, Math.min(100, limit))).all();
      return (result.results || []).map(row => ({ id: row.id, status: row.status, paymentStatus: row.payment_status,
        createdAt: row.created_at, updatedAt: row.updated_at, ...parseJson(row.booking_json, {}) }));
    },

    async acceptBooking({ bookingId, driverUid, driverEmail, now }) {
      const result = await db.prepare(
        `UPDATE bookings SET owner_uid = ?1, status = 'accepted',
          booking_json = json_set(booking_json, '$.status', 'accepted', '$.assignedDriverId', ?1, '$.driverEmail', ?2, '$.acceptedAt', ?3),
          updated_at = ?3
         WHERE id = ?4 AND status = 'pending' AND owner_uid IS NULL AND payment_status = 'paid'
           AND (
             json_extract(booking_json, '$.serviceType') = 'ride'
             OR (json_extract(booking_json, '$.serviceType') = 'goods'
               AND EXISTS (SELECT 1 FROM goods_vehicles gv
                 WHERE gv.vehicle_id = json_extract(bookings.booking_json, '$.goodsVehicleId')
                   AND gv.owner_uid = ?1 AND gv.status = 'approved'))
           )
           AND EXISTS (SELECT 1 FROM users WHERE uid = ?1 AND role = 'driver' AND driver_approved = 1 AND is_online = 1)`
      ).bind(driverUid, driverEmail, now, bookingId).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('हे बुकिंग उपलब्ध नाही किंवा आधीच स्वीकारले आहे.'), { status: 409 });
      return this.getBooking(bookingId);
    },

    async updateAssignedBooking({ bookingId, driverUid, action, now }) {
      const transitions = {
        'start-request': {
          sql: `UPDATE bookings SET booking_json = json_set(booking_json,
            '$.startRequestId', ?1, '$.startRequestAt', ?2, '$.startRequestBy', ?3,
            '$.customerStartDecision', 'pending', '$.customerStartRespondedAt', NULL), updated_at = ?2
            WHERE id = ?4 AND owner_uid = ?3 AND status = 'accepted'
              AND (json_extract(booking_json, '$.startRequestId') IS NULL OR json_extract(booking_json, '$.customerStartDecision') = 'declined')`,
          values: id => [id, now, driverUid, bookingId]
        },
        start: {
          sql: `UPDATE bookings SET status = 'started',
            booking_json = json_set(booking_json, '$.status', 'started', '$.startedAt', ?1), updated_at = ?1
            WHERE id = ?2 AND owner_uid = ?3 AND status = 'accepted'
              AND json_extract(booking_json, '$.customerStartDecision') = 'confirmed'
              AND json_extract(booking_json, '$.startRequestBy') = ?3`,
          values: () => [now, bookingId, driverUid]
        },
        complete: {
          sql: `UPDATE bookings SET status = 'completed',
            booking_json = json_set(booking_json, '$.status', 'completed'), updated_at = ?1
            WHERE id = ?2 AND owner_uid = ?3 AND status = 'started'
              AND json_extract(booking_json, '$.serviceType') = 'ride'`,
          values: () => [now, bookingId, driverUid]
        }
      };
      const transition = transitions[action];
      if (!transition) throw new TypeError('Unsupported booking transition.');
      const params = transition.values(crypto.randomUUID().replaceAll('-', '').slice(0, 32));
      const result = await db.prepare(transition.sql).bind(...params).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('या टप्प्यासाठी बुकिंगची स्थिती योग्य नाही.'), { status: 409 });
      return this.getBooking(bookingId);
    },

    async decideStartRequest({ bookingId, customerUid, requestId, decision, now }) {
      if (!['confirmed', 'declined'].includes(decision)) throw Object.assign(new Error('निर्णय योग्य नाही.'), { status: 400 });
      const result = await db.prepare(
        `UPDATE bookings SET booking_json = json_set(booking_json,
          '$.customerStartDecision', ?1, '$.customerStartRespondedAt', ?2), updated_at = ?2
         WHERE id = ?3 AND customer_uid = ?4 AND status = 'accepted'
           AND json_extract(booking_json, '$.startRequestId') = ?5
           AND json_extract(booking_json, '$.customerStartDecision') = 'pending'
           AND json_extract(booking_json, '$.startRequestBy') = owner_uid`
      ).bind(decision, now, bookingId, customerUid, requestId).run();
      if (!result.meta || result.meta.changes !== 1) throw Object.assign(new Error('Start request उपलब्ध नाही किंवा आधीच उत्तर दिले आहे.'), { status: 409 });
      return this.getBooking(bookingId);
    },

    async saveBookingPaymentOrder({ bookingId, customerUid, orderId, amountPaise, currency = 'INR', farePaise, commissionPaise, ownerPayablePaise, now = new Date().toISOString() }) {
      if (![amountPaise, farePaise, commissionPaise, ownerPayablePaise].every(Number.isSafeInteger) ||
          amountPaise < 1 || farePaise < 1 || commissionPaise < 0 || ownerPayablePaise < 0 ||
          amountPaise !== farePaise || commissionPaise + ownerPayablePaise !== farePaise) {
        throw Object.assign(new Error('Payment amount does not match the booking fare.'), { status: 409 });
      }
      const result = await db.prepare(
        `UPDATE bookings SET payment_status = 'created', payment_provider = 'razorpay',
          razorpay_order_id = ?1, payment_amount_paise = ?2, payment_currency = ?3,
          fare_total_paise = ?4, commission_paise = ?5, owner_payable_paise = ?6,
          updated_at = ?7
        WHERE id = ?8 AND customer_uid = ?9 AND status = 'pending'
          AND payment_status IN ('unpaid', 'failed')`
      ).bind(orderId, amountPaise, currency, farePaise, commissionPaise, ownerPayablePaise, now, bookingId, customerUid).run();
      if (!result.meta || result.meta.changes !== 1) {
        throw Object.assign(new Error('Booking is not eligible for payment.'), { status: 409 });
      }
      return true;
    },



    async markCapturedPayment({ bookingId, customerUid, orderId, paymentId, amountPaise, now = new Date().toISOString() }) {
      if (![bookingId, customerUid, orderId, paymentId].every(value => typeof value === 'string' && value.length) ||
          !Number.isSafeInteger(amountPaise) || amountPaise < 1) {
        throw new TypeError('Valid captured payment details are required.');
      }
      const result = await db.prepare(
        `UPDATE bookings SET payment_status = 'paid', razorpay_payment_id = ?1,
          paid_at = COALESCE(paid_at, ?2), updated_at = ?2
         WHERE id = ?3 AND customer_uid = ?4 AND razorpay_order_id = ?5
           AND payment_amount_paise = ?6 AND payment_currency = 'INR'
           AND status = 'pending'
           AND (payment_status = 'created' OR (payment_status = 'paid' AND razorpay_payment_id = ?1))`
      ).bind(paymentId, now, bookingId, customerUid, orderId, amountPaise).run();
      return Boolean(result.meta && result.meta.changes === 1);
    },

    async settleCapturedPaymentWithWebhook({ eventDigest, eventId, eventType, paymentId, orderId, amountPaise, currency = 'INR', now = new Date().toISOString() }) {
      if (![eventDigest, eventId, eventType, paymentId, orderId].every(value => typeof value === 'string' && value.length) ||
          !Number.isSafeInteger(amountPaise) || amountPaise < 1) {
        throw new TypeError('Valid webhook and captured payment details are required.');
      }
      if (typeof db.batch !== 'function') throw new TypeError('D1 batch transactions are required.');
      const recordEvent = db.prepare(
        `INSERT OR IGNORE INTO razorpay_webhook_events
          (event_digest, event_id, event_type, payment_id, order_id, processed_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE EXISTS (
           SELECT 1 FROM bookings
           WHERE razorpay_order_id = ?5
             AND payment_amount_paise = ?7
             AND payment_currency = ?8
             AND status = 'pending'
             AND payment_status IN ('created', 'paid')
             AND (payment_status != 'paid' OR razorpay_payment_id = ?4)
         )`
      ).bind(eventDigest, eventId, eventType, paymentId, orderId, now, amountPaise, currency);
      const settleBooking = db.prepare(
        `UPDATE bookings SET payment_status = 'paid', razorpay_payment_id = ?1,
          paid_at = COALESCE(paid_at, ?2), updated_at = ?2
         WHERE razorpay_order_id = ?3 AND payment_amount_paise = ?4
           AND payment_currency = ?5 AND status = 'pending'
           AND (payment_status = 'created' OR (payment_status = 'paid' AND razorpay_payment_id = ?1))
           AND EXISTS (
             SELECT 1 FROM razorpay_webhook_events
             WHERE event_digest = ?6 AND event_id = ?7
               AND payment_id = ?1 AND order_id = ?3
           )`
      ).bind(paymentId, now, orderId, amountPaise, currency, eventDigest, eventId);
      const results = await db.batch([recordEvent, settleBooking]);
      const eventChanges = results?.[0]?.meta?.changes || 0;
      const bookingChanges = results?.[1]?.meta?.changes || 0;
      return { eventRecorded: eventChanges === 1, bookingSettled: bookingChanges === 1 };
    },

    async recordWebhookEvent({ eventDigest, eventId, eventType, paymentId = null, orderId = null, now = new Date().toISOString() }) {
      const result = await db.prepare(
        `INSERT OR IGNORE INTO razorpay_webhook_events
          (event_digest, event_id, event_type, payment_id, order_id, processed_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
      ).bind(eventDigest, eventId, eventType, paymentId, orderId, now).run();
      return Boolean(result.meta && result.meta.changes === 1);
    }
  };
}

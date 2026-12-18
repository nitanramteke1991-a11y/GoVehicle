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

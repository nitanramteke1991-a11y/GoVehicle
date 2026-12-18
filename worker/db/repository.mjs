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

'use strict';

const crypto = require('node:crypto');

async function claimPaymentOrderCreation(db, ref, userId, nowMs = Date.now(), leaseMs = 60000, token = crypto.randomUUID()) {
  return db.runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) return { kind: 'missing' };
    const booking = snapshot.data();
    if (booking.customerId !== userId) return { kind: 'forbidden' };
    if (booking.paymentStatus === 'paid') return { kind: 'already_paid' };
    if (!['unpaid', 'created'].includes(booking.paymentStatus || 'unpaid')) return { kind: 'not_payable' };
    const payable = booking.status === 'pending' ||
      (booking.status === 'completed' && booking.paymentRequired === true);
    if (!payable) return { kind: 'not_payable' };
    if (booking.paymentStatus === 'created') return { kind: 'existing', booking };

    const leaseUntil = Number(booking.paymentOrderCreationLeaseUntilMs || 0);
    if (booking.paymentOrderCreationStatus === 'creating' && leaseUntil > nowMs) {
      return { kind: 'busy' };
    }

    transaction.update(ref, {
      paymentOrderCreationStatus: 'creating',
      paymentOrderCreationToken: token,
      paymentOrderCreationLeaseUntilMs: nowMs + leaseMs
    });
    return { kind: 'claimed', booking, token };
  });
}

module.exports = { claimPaymentOrderCreation };

"use strict";

const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { defineSecret, defineString } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");

admin.initializeApp();

const msg91AuthKey = defineSecret("MSG91_AUTHKEY");
const msg91TemplateId = defineString("MSG91_TEMPLATE_ID");

function cleanIndianMobile(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return "91" + digits;
  if (/^91[6-9]\d{9}$/.test(digits)) return digits;
  return null;
}

function mapsUrl(location) {
  if (!location || typeof location.lat !== "number" || typeof location.lng !== "number") {
    return "GPS location unavailable";
  }
  return "https://maps.google.com/?q=" + location.lat + "," + location.lng;
}

exports.notifyEmergencyContactOnSos = onDocumentCreated(
  {
    document: "sosAlerts/{alertId}",
    region: "asia-south1",
    retry: true,
    secrets: [msg91AuthKey],
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const ref = snap.ref;
    const alert = snap.data() || {};
    const mobile = cleanIndianMobile(alert.contactPhone);
    if (!mobile) {
      await ref.set({ smsStatus: "skipped", smsError: "Emergency contact mobile is missing or invalid." }, { merge: true });
      logger.warn("SOS SMS skipped: invalid emergency contact number", { alertId: event.params.alertId });
      return;
    }

    // Claim this alert before calling the provider so duplicate event deliveries do not send twice.
    const claimed = await admin.firestore().runTransaction(async (tx) => {
      const latest = await tx.get(ref);
      const status = latest.get("smsStatus");
      if (status && status !== "failed") return false;
      tx.set(ref, { smsStatus: "sending", smsAttemptedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
      return true;
    });
    if (!claimed) return;

    try {
      const templateId = msg91TemplateId.value();
      if (!templateId) throw new Error("MSG91_TEMPLATE_ID is not configured.");
      const payload = {
        template_id: templateId,
        recipients: [{
          mobiles: mobile,
          VAR1: String(alert.accountName || "GoVehicle user").slice(0, 60),
          VAR2: alert.userRole === "driver" ? "Driver" : "Customer",
          VAR3: mapsUrl(alert.location),
        }],
      };
      const response = await fetch("https://control.msg91.com/api/v5/flow", {
        method: "POST",
        headers: {
          accept: "application/json",
          authkey: msg91AuthKey.value(),
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.type !== "success") {
        throw new Error("MSG91 rejected SOS SMS (HTTP " + response.status + ").");
      }
      await ref.set({
        smsStatus: "sent",
        smsProvider: "MSG91",
        smsRequestId: String(result.message || ""),
        smsSentAt: admin.firestore.FieldValue.serverTimestamp(),
        smsError: admin.firestore.FieldValue.delete(),
      }, { merge: true });
      logger.info("SOS emergency contact SMS accepted by MSG91", { alertId: event.params.alertId });
    } catch (error) {
      await ref.set({
        smsStatus: "failed",
        smsError: String(error.message || "SMS delivery request failed").slice(0, 300),
        smsFailedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      logger.error("SOS emergency contact SMS failed", { alertId: event.params.alertId, error: String(error.message || error) });
      throw error;
    }
  }
);

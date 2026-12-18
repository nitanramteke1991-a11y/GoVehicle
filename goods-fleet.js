(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GoVehicleGoodsFleet = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  const TYPES = new Set(["Pickup", "Mini Truck", "Truck"]);

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]));
  }

  function buildGoodsVehiclePayload(input, ownerUid) {
    const data = input || {};
    if (!ownerUid || typeof ownerUid !== "string") throw new Error("वाहनमालकाचे खाते आवश्यक आहे.");
    if (!TYPES.has(data.vehicleType)) throw new Error("Pickup, Mini Truck किंवा Truck निवडा.");
    const capacityKg = root.GoVehicleGoodsVehicleModel
      ? root.GoVehicleGoodsVehicleModel.normalizeCapacityKg(data.capacity, data.capacityUnit)
      : normalizeCapacity(data.capacity, data.capacityUnit);
    const registration = String(data.registration || "").toUpperCase().replace(/\\s+/g, "");
    if (!/^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$/.test(registration)) {
      throw new Error("वैध वाहन क्रमांक भरा. उदा. MH34AB1234.");
    }
    return {
      ownerUid,
      vehicleType: data.vehicleType,
      capacityKg,
      registration,
      approvalStatus: "pending",
      availability: "offline"
    };
  }

  function normalizeCapacity(value, unit) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("वाहनाची क्षमता शून्यापेक्षा जास्त भरा.");
    const normalized = String(unit || "kg").toLowerCase();
    if (["t", "ton", "tons", "tonne", "tonnes"].includes(normalized)) return amount * 1000;
    if (["kg", "kgs", "kilogram", "kilograms"].includes(normalized)) return amount;
    throw new Error("क्षमता kg किंवा tonne मध्ये भरा.");
  }

  function buildGoodsVehicleReviewUpdate(action, adminUid, reason) {
    if (!adminUid || typeof adminUid !== "string") throw new Error("Admin खाते आवश्यक आहे.");
    if (action !== "approve" && action !== "reject") throw new Error("फक्त Approve किंवा Reject करता येईल.");
    const rejectionReason = String(reason || "").trim();
    if (action === "reject" && !rejectionReason) throw new Error("Reject करण्याचे कारण लिहा.");
    return {
      approvalStatus: action === "approve" ? "approved" : "rejected",
      reviewedBy: adminUid,
      rejectionReason: action === "reject" ? rejectionReason : ""
    };
  }

  function statusLabel(status) {
    return ({ pending: "मंजुरी प्रलंबित", approved: "मंजूर", rejected: "नाकारले" })[status] || "स्थिती उपलब्ध नाही";
  }

  function renderOwnerFleetMarkup(vehicles) {
    if (!Array.isArray(vehicles) || !vehicles.length) return '<p class="muted">अजून मालवाहू वाहन नोंदवलेले नाही.</p>';
    return vehicles.map(vehicle => {
      const id = escapeHtml(vehicle.id);
      const availability = vehicle.availability === "online" ? "online" : "offline";
      const toggle = vehicle.approvalStatus === "approved"
        ? '<button class="btn secondary" type="button" data-goods-availability="' + id + '" data-next-availability="' + (availability === "online" ? "offline" : "online") + '">' + (availability === "online" ? "Offline करा" : "Online करा") + '</button>'
        : "";
      return '<article class="item"><h3>' + escapeHtml(vehicle.vehicleType) + ' · ' + escapeHtml(vehicle.registration) + '</h3>'
        + '<p>क्षमता: ' + escapeHtml(vehicle.capacityKg) + ' kg</p>'
        + '<p>Admin स्थिती: <span class="tag">' + escapeHtml(statusLabel(vehicle.approvalStatus)) + '</span></p>'
        + '<p>उपलब्धता: ' + escapeHtml(availability === "online" ? "Online" : "Offline") + '</p>'
        + (vehicle.rejectionReason ? '<p>कारण: ' + escapeHtml(vehicle.rejectionReason) + '</p>' : "")
        + toggle + '</article>';
    }).join("");
  }

  function renderAdminFleetMarkup(vehicles) {
    if (!Array.isArray(vehicles) || !vehicles.length) return '<p class="muted">मंजुरीसाठी नवीन मालवाहू वाहन नाही.</p>';
    return vehicles.map(vehicle => {
      const id = escapeHtml(vehicle.id);
      const review = vehicle.approvalStatus === "pending"
        ? '<div class="toolbar"><button class="btn" type="button" data-goods-review="approve" data-vehicle-id="' + id + '">Approve</button><button class="btn danger" type="button" data-goods-review="reject" data-vehicle-id="' + id + '">Reject</button></div>'
        : "";
      return '<article class="item"><h3>' + escapeHtml(vehicle.vehicleType) + ' · ' + escapeHtml(vehicle.registration) + '</h3>'
        + '<p>मालक: ' + escapeHtml(vehicle.ownerName || vehicle.ownerEmail || vehicle.ownerUid) + '</p>'
        + '<p>क्षमता: ' + escapeHtml(vehicle.capacityKg) + ' kg · उपलब्धता: ' + escapeHtml(vehicle.availability) + '</p>'
        + '<p>स्थिती: <span class="tag">' + escapeHtml(statusLabel(vehicle.approvalStatus)) + '</span></p>'
        + (vehicle.rejectionReason ? '<p>Reject कारण: ' + escapeHtml(vehicle.rejectionReason) + '</p>' : "")
        + review + '</article>';
    }).join("");
  }

  return { buildGoodsVehiclePayload, buildGoodsVehicleReviewUpdate, renderOwnerFleetMarkup, renderAdminFleetMarkup, escapeHtml };
});

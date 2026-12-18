(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GoVehicleGoodsCustomer = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]));
  }
  function getGoodsVehicleChoices(vehicles, cargoWeightKg) {
    const model = root.GoVehicleGoodsVehicleModel;
    if (!model) throw new Error("मालवाहू वाहन मॉडेल लोड झाले नाही.");
    return model.getEligibleGoodsVehicles(vehicles, cargoWeightKg);
  }
  function renderGoodsVehicleChoices(vehicles, cargoWeightKg, selectedId) {
    const choices = getGoodsVehicleChoices(vehicles, cargoWeightKg);
    if (!choices.length) return '<p class="notice">या वजनासाठी सध्या मंजूर आणि Online मालवाहू वाहन उपलब्ध नाही. वजन तपासा किंवा नंतर प्रयत्न करा.</p>';
    return choices.map(vehicle => {
      const id = escapeHtml(vehicle.id);
      const selected = String(vehicle.id) === String(selectedId || "");
      return '<button class="item goods-vehicle-choice' + (selected ? ' selected' : '') + '" type="button" data-goods-vehicle-id="' + id + '" aria-pressed="' + (selected ? 'true' : 'false') + '">'
        + '<strong>' + escapeHtml(vehicle.vehicleType) + '</strong><p>क्षमता: ' + escapeHtml(Number(vehicle.capacityKg).toLocaleString("en-IN")) + ' kg</p>'
        + '<span class="tag">' + (selected ? 'निवडले' : 'वाहन निवडा') + '</span></button>';
    }).join("");
  }
  function buildCustomerGoodsBookingFields(vehicles, selectedId, cargo) {
    const weightKg = root.GoVehicleGoodsVehicleModel.normalizeCargoWeightKg(cargo && cargo.weight, cargo && cargo.unit);
    const eligible = getGoodsVehicleChoices(vehicles, weightKg);
    const selected = eligible.find(vehicle => String(vehicle.id) === String(selectedId || ""));
    if (!selected) throw new Error("मालाच्या वजनासाठी उपलब्ध मंजूर वाहन निवडा.");
    return root.GoVehicleGoodsVehicleModel.buildGoodsBookingFields(selected, cargo);
  }
  return { getGoodsVehicleChoices, renderGoodsVehicleChoices, buildCustomerGoodsBookingFields, escapeHtml };
});

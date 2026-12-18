(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GoVehicleGoodsCustomer = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  function getGoodsVehicleChoices() { return []; }
  function renderGoodsVehicleChoices() { return ""; }
  function buildCustomerGoodsBookingFields() { throw new Error("मंजूर मालवाहू वाहन निवडा."); }
  return { getGoodsVehicleChoices, renderGoodsVehicleChoices, buildCustomerGoodsBookingFields };
});

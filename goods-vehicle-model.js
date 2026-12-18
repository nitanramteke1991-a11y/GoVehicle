(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GoVehicleGoodsVehicleModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const GOODS_VEHICLE_TYPES = new Set(['Pickup', 'Mini Truck', 'Truck']);

  function positiveNumber(value, label) {
    if (typeof value === 'string' && value.trim() === '') throw new Error(label + ' आवश्यक आहे.');
    const number = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(number) || number <= 0) throw new Error(label + ' शून्यापेक्षा जास्त वैध संख्या असणे आवश्यक आहे.');
    return number;
  }

  function toKilograms(value, unit, label) {
    const amount = positiveNumber(value, label);
    const normalizedUnit = String(unit || 'kg').trim().toLowerCase();
    if (['kg', 'kgs', 'kilogram', 'kilograms'].includes(normalizedUnit)) return amount;
    if (['t', 'ton', 'tons', 'tonne', 'tonnes'].includes(normalizedUnit)) return amount * 1000;
    throw new Error('वजनाचे एकक kg किंवा tonne असणे आवश्यक आहे.');
  }

  function normalizeCapacityKg(value, unit) {
    return toKilograms(value, unit, 'वाहनाची क्षमता');
  }

  function normalizeCargoWeightKg(value, unit) {
    return toKilograms(value, unit, 'मालाचे वजन');
  }

  function getEligibleGoodsVehicles(vehicles, cargoWeightKg) {
    const weight = normalizeCargoWeightKg(cargoWeightKg, 'kg');
    if (!Array.isArray(vehicles)) return [];
    return vehicles.filter(vehicle => {
      if (!vehicle || !GOODS_VEHICLE_TYPES.has(vehicle.vehicleType)) return false;
      if (vehicle.approvalStatus !== 'approved' || vehicle.availability !== 'online') return false;
      const capacity = Number(vehicle.capacityKg);
      return Number.isFinite(capacity) && capacity > 0 && capacity >= weight;
    });
  }

  function buildGoodsBookingFields(vehicle, cargo) {
    if (!vehicle || !vehicle.id || !vehicle.ownerUid) throw new Error('मंजूर मालवाहू वाहन निवडा.');
    const weightKg = normalizeCargoWeightKg(cargo && cargo.weight, cargo && cargo.unit);
    const capacityKg = normalizeCapacityKg(vehicle.capacityKg, 'kg');
    if (vehicle.approvalStatus !== 'approved' || vehicle.availability !== 'online' || !GOODS_VEHICLE_TYPES.has(vehicle.vehicleType)) {
      throw new Error('निवडलेले वाहन सध्या बुकिंगसाठी उपलब्ध नाही.');
    }
    if (capacityKg < weightKg) throw new Error('मालाचे वजन वाहनाच्या क्षमतेपेक्षा जास्त आहे.');
    return {
      goodsVehicleId: String(vehicle.id),
      goodsVehicleOwnerUid: String(vehicle.ownerUid),
      goodsDetails: {
        category: String((cargo && cargo.category) || '').trim(),
        weight: String(weightKg),
        weightKg,
        dimensions: String((cargo && cargo.dimensions) || '').trim(),
        loadingHelp: !!(cargo && cargo.loadingHelp),
        unloadingHelp: !!(cargo && cargo.unloadingHelp)
      }
    };
  }

  return { normalizeCapacityKg, normalizeCargoWeightKg, getEligibleGoodsVehicles, buildGoodsBookingFields };
});

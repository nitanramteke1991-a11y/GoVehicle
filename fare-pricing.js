'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GoVehicleFarePricing = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULT_SETTINGS = {
    currency: 'INR',
    version: 1,
    rates: {
      ride: {
        Auto: { baseFare: 30, perKm: 12, minimumFare: 50 },
        Hatchback: { baseFare: 50, perKm: 13, minimumFare: 80 },
        Sedan: { baseFare: 70, perKm: 16, minimumFare: 100 },
        SUV: { baseFare: 100, perKm: 20, minimumFare: 150 },
        Premium: { baseFare: 150, perKm: 25, minimumFare: 200 }
      },
      goods: {
        Pickup: { baseFare: 80, perKm: 18, minimumFare: 150 },
        'Mini Truck': { baseFare: 150, perKm: 24, minimumFare: 250 },
        Truck: { baseFare: 250, perKm: 32, minimumFare: 400 }
      }
    },
    multipliers: { outstation: 1.2, roundTrip: 2 },
    fees: { scheduled: 0, loading: 100, unloading: 100, waitingPerMinute: 0 }
  };

  function createDefaultFareSettings() {
    return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  }

  function finiteNonNegative(value, label) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) throw new Error(label + ' योग्य भरा.');
    return number;
  }

  function calculateFare(input, settings) {
    const data = input || {};
    const config = settings || {};
    const service = data.serviceType || data.service || 'ride';
    const vehicle = String(data.vehicle || '');
    const rate = config.rates && config.rates[service] && config.rates[service][vehicle];
    if (!rate) throw new Error('या सेवा आणि वाहनासाठी भाड्याचे दर उपलब्ध नाहीत. Admin कडून दर सेट करा.');
    const distanceKm = finiteNonNegative(data.distanceKm, 'प्रवासाचे अंतर');
    if (distanceKm <= 0) throw new Error('प्रवासाचे अंतर शून्यापेक्षा जास्त असणे आवश्यक आहे.');
    const baseFare = finiteNonNegative(rate.baseFare, 'Base Fare');
    const perKm = finiteNonNegative(rate.perKm, 'प्रति किलोमीटर दर');
    const minimumFare = finiteNonNegative(rate.minimumFare, 'किमान भाडे');
    const multipliers = config.multipliers || {};
    const fees = config.fees || {};
    const hasOutstationRate = data.tripType === 'outstation'
      && rate.outstationPerKm !== undefined && rate.outstationPerKm !== null;
    const outstationMultiplier = data.tripType === 'outstation' && !hasOutstationRate
      ? finiteNonNegative(multipliers.outstation, 'Outstation गुणक') : 1;
    const appliedPerKmRate = hasOutstationRate
      ? finiteNonNegative(rate.outstationPerKm, 'Outstation प्रति किलोमीटर दर') : perKm;
    const roundTripMultiplier = data.tripPlan === 'round_trip'
      ? finiteNonNegative(multipliers.roundTrip, 'Round Trip गुणक') : 1;
    const billableDistanceKm = Number((distanceKm * outstationMultiplier * roundTripMultiplier).toFixed(2));
    const distanceFare = billableDistanceKm * appliedPerKmRate;
    const beforeMinimum = baseFare + distanceFare;
    const minimumFareAdjustment = Math.max(0, minimumFare - beforeMinimum);
    const scheduledFee = data.bookingMode === 'scheduled' ? finiteNonNegative(fees.scheduled || 0, 'Scheduled शुल्क') : 0;
    const loadingFee = service === 'goods' && data.goodsDetails && data.goodsDetails.loadingHelp
      ? finiteNonNegative(fees.loading || 0, 'Loading शुल्क') : 0;
    const unloadingFee = service === 'goods' && data.goodsDetails && data.goodsDetails.unloadingHelp
      ? finiteNonNegative(fees.unloading || 0, 'Unloading शुल्क') : 0;
    const waitingMinutes = data.waitingMinutes === undefined
      ? 0 : finiteNonNegative(data.waitingMinutes, 'Waiting मिनिटे');
    const waitingFeePerMinute = finiteNonNegative(fees.waitingPerMinute || 0, 'Waiting प्रति मिनिट शुल्क');
    const waitingFee = waitingMinutes > 0 ? waitingMinutes * waitingFeePerMinute : 0;
    const subtotal = Math.max(beforeMinimum, minimumFare) + scheduledFee + loadingFee + unloadingFee + waitingFee;
    const totalFare = Math.round(subtotal);
    return {
      currency: 'INR',
      totalFare,
      distanceKm: Number(distanceKm.toFixed(2)),
      billableDistanceKm,
      settingsVersion: Number(config.version || 1),
      breakdown: {
        baseFare: Math.round(baseFare),
        distanceFare: Math.round(distanceFare),
        minimumFareAdjustment: Math.round(minimumFareAdjustment),
        scheduledFee: Math.round(scheduledFee),
        loadingFee: Math.round(loadingFee),
        unloadingFee: Math.round(unloadingFee),
        waitingFee: Math.round(waitingFee)
      }
    };
  }

  return { createDefaultFareSettings, calculateFare };
});

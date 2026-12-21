'use strict';

const {
  json,
  getAdmin,
  authenticate,
  getFareQuote,
} = require('../_lib/razorpay');

const RIDE_VEHICLES = new Set(['Auto', 'Hatchback', 'Sedan', 'SUV', 'Premium']);
const GOODS_VEHICLES = new Set(['Pickup', 'Mini Truck', 'Truck']);

function invalid(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function normalizeQuoteInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw invalid('Fare quote details are required.');
  }
  const serviceType = body.serviceType;
  if (!['ride', 'goods'].includes(serviceType)) {
    throw invalid('Choose a valid service type.');
  }
  const vehicle = typeof body.vehicle === 'string' ? body.vehicle.trim() : '';
  const allowedVehicles = serviceType === 'goods' ? GOODS_VEHICLES : RIDE_VEHICLES;
  if (!allowedVehicles.has(vehicle)) {
    throw invalid('Choose a supported vehicle.');
  }
  const distanceKm = Number(body.distanceKm);
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 10000) {
    throw invalid('Enter a valid travel distance in kilometres.');
  }
  const tripType = body.tripType || 'local';
  const bookingMode = body.bookingMode || 'now';
  const tripPlan = body.tripPlan || 'one_way';
  if (!['local', 'outstation'].includes(tripType)) {
    throw invalid('Choose a valid trip type.');
  }
  if (!['now', 'scheduled'].includes(bookingMode)) {
    throw invalid('Choose a valid booking mode.');
  }
  if (!['one_way', 'round_trip', 'multi_city'].includes(tripPlan) ||
      (tripType === 'local' && tripPlan !== 'one_way')) {
    throw invalid('Trip plan does not match the selected trip type.');
  }

  const suppliedGoods = body.goodsDetails && typeof body.goodsDetails === 'object'
    ? body.goodsDetails : {};
  const loadingHelp = suppliedGoods.loadingHelp ?? false;
  const unloadingHelp = suppliedGoods.unloadingHelp ?? false;
  if (typeof loadingHelp !== 'boolean' || typeof unloadingHelp !== 'boolean') {
    throw invalid('Goods loading and unloading options must be true or false.');
  }

  return {
    service: serviceType,
    serviceType,
    vehicle,
    distanceKm,
    tripType,
    bookingMode,
    tripPlan,
    goodsDetails: { loadingHelp, unloadingHelp },
  };
}

function createQuoteHandler(dependencies) {
  const deps = dependencies || {};
  const authenticateUser = deps.authenticate || authenticate;
  const getAdminApp = deps.getAdmin || getAdmin;
  const quoteFare = deps.getFareQuote || getFareQuote;

  return async function quoteHandler(req, res) {
    if (req.method !== 'POST') {
      return json(res, 405, { error: 'Method not allowed.' });
    }
    try {
      await authenticateUser(req);
      const booking = normalizeQuoteInput(req.body);
      const db = getAdminApp().firestore();
      const result = await quoteFare(db, booking);
      return json(res, 200, {
        quote: result.quote,
        settingsVersion: result.settingsVersion,
      });
    } catch (error) {
      const status = error.status || 500;
      return json(
        res,
        status,
        { error: status === 500 ? 'Fare quote is temporarily unavailable.' : error.message },
      );
    }
  };
}

const handler = createQuoteHandler();
handler.createQuoteHandler = createQuoteHandler;
handler.normalizeQuoteInput = normalizeQuoteInput;

module.exports = handler;

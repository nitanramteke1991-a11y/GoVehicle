'use strict';

const { json, getAdmin, authenticate, getFareQuote } = require('../_lib/razorpay');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
  try {
    await authenticate(req);
    const body = req.body || {};
    const serviceType = String(body.serviceType || 'ride');
    const vehicle = String(body.vehicle || '').trim();
    const distanceKm = Number(body.distanceKm);
    const tripType = String(body.tripType || 'local');
    const bookingMode = String(body.bookingMode || 'now');
    const tripPlan = String(body.tripPlan || 'one_way');
    if (!['ride', 'goods'].includes(serviceType) || !vehicle ||
        !Number.isFinite(distanceKm) || distanceKm <= 0 ||
        !['local', 'outstation'].includes(tripType) ||
        !['now', 'scheduled'].includes(bookingMode) ||
        !['one_way', 'round_trip', 'multi_city'].includes(tripPlan) ||
        (tripType === 'local' && tripPlan !== 'one_way')) {
      return json(res, 400, { error: 'Valid service, vehicle, distance and trip options are required.' });
    }
    const goodsDetails = body.goodsDetails && typeof body.goodsDetails === 'object'
      ? {
          loadingHelp: body.goodsDetails.loadingHelp === true,
          unloadingHelp: body.goodsDetails.unloadingHelp === true
        }
      : {};
    let result;
    try {
      result = await getFareQuote(getAdmin().firestore(), {
        serviceType, vehicle, distanceKm, tripType, bookingMode, tripPlan, goodsDetails
      });
    } catch (error) {
      return json(res, 400, { error: error.message || 'Fare quote could not be calculated.' });
    }
    return json(res, 200, { quote: result.quote, settingsVersion: result.settingsVersion });
  } catch (error) {
    console.error('Fare quote failed:', error.message);
    return json(res, error.status || 500, {
      error: error.status ? error.message : 'Fare quote service is temporarily unavailable.'
    });
  }
};

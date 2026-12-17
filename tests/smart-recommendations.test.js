'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const smart = require('../smart-recommendations.js');

test('recommends only pending bookings matching an approved online driver vehicle', () => {
  const bookings = [
    { id: 'a', status: 'pending', vehicle: 'Sedan', pickup: 'A', drop: 'B', bookingMode: 'now' },
    { id: 'b', status: 'pending', vehicle: 'SUV', pickup: 'A', drop: 'C', bookingMode: 'now' },
    { id: 'c', status: 'accepted', vehicle: 'Sedan', pickup: 'A', drop: 'D', bookingMode: 'now' }
  ];
  const result = smart.rankDriverBookings(bookings, { driverApproved: true, isOnline: true, vehicleType: 'Sedan' });
  assert.deepEqual(result.map(item => item.id), ['a']);
});

test('does not recommend bookings to offline or unapproved drivers', () => {
  const bookings = [{ id: 'a', status: 'pending', vehicle: 'Sedan' }];
  assert.deepEqual(smart.rankDriverBookings(bookings, { driverApproved: true, isOnline: false, vehicleType: 'Sedan' }), []);
  assert.deepEqual(smart.rankDriverBookings(bookings, { driverApproved: false, isOnline: true, vehicleType: 'Sedan' }), []);
});

test('ranks immediate requests before scheduled bookings and never changes source records', () => {
  const bookings = [
    { id: 'later', status: 'pending', vehicle: 'Sedan', bookingMode: 'scheduled', scheduleAt: new Date('2027-01-02T10:00:00') },
    { id: 'now', status: 'pending', vehicle: 'Sedan', bookingMode: 'now' }
  ];
  const result = smart.rankDriverBookings(bookings, { driverApproved: true, isOnline: true, vehicleType: 'Sedan' });
  assert.deepEqual(result.map(item => item.id), ['now', 'later']);
  assert.equal(bookings[0].recommendationReason, undefined);
});

test('summarizes popular routes, vehicles, statuses and estimated booking value', () => {
  const insights = smart.buildAdminAnalytics([
    { pickup: 'A', drop: 'B', vehicle: 'Sedan', service: 'ride', status: 'completed', estimatedFare: 500 },
    { pickup: 'A', drop: 'B', vehicle: 'Sedan', service: 'ride', status: 'pending', estimatedFare: 300 },
    { pickup: 'A', drop: 'C', vehicle: 'Pickup', service: 'goods', status: 'cancelled', estimatedFare: 900 }
  ], [{ driverApproved: true, isOnline: true }, { driverApproved: true, isOnline: false }]);
  assert.deepEqual(insights.topRoutes[0], { route: 'A → B', count: 2 });
  assert.equal(insights.vehicleCounts.Sedan, 2);
  assert.equal(insights.serviceCounts.ride, 2);
  assert.equal(insights.statusCounts.completed, 1);
  assert.equal(insights.estimatedBookingValue, 800);
  assert.equal(insights.onlineDrivers, 1);
});

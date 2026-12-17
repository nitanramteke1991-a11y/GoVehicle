'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOffer, buildSeatBooking, positiveInt } = require('../share-ride');
const future = new Date(Date.now() + 86400000);
const date = future.getFullYear() + '-' + String(future.getMonth()+1).padStart(2,'0') + '-' + String(future.getDate()).padStart(2,'0');
test('offer validates driver, route, future departure and seats', () => {
  const offer = buildOffer({origin:'Gondpipari',destination:'Chandrapur',stops:'Pombhurna',totalSeats:4,farePerSeat:150,date,time:'10:00'},
    {uid:'driver-1',name:'Driver',registration:'MH34CD4921',vehicleType:'SUV'}, new Date());
  assert.deepEqual(offer.route,['Gondpipari','Pombhurna','Chandrapur']);
  assert.equal(offer.availableSeats,4);
  assert.equal(offer.status,'open');
});
test('offer rejects repeated route stops and invalid seat counts', () => {
  assert.throws(()=>buildOffer({origin:'A',destination:'B',stops:['A'],totalSeats:2,farePerSeat:100,date,time:'10:00'},
    {uid:'d',name:'D',registration:'X',vehicleType:'SUV'},new Date()),/पुन्हा/);
  assert.throws(()=>positiveInt(1.5,'सीट'),/पूर्णांक/);
});
test('customer may reserve multiple seats on a forward route segment', () => {
  const booking = buildSeatBooking({offerId:'offer-1',pickup:'Pombhurna',drop:'Chandrapur',seatCount:2},
    {uid:'customer-1',name:'Customer',email:'c@example.com'},
    {driverId:'driver-1',route:['Gondpipari','Pombhurna','Chandrapur'],availableSeats:3,status:'open',farePerSeat:120,departureAt:future});
  assert.equal(booking.seatCount,2);
  assert.equal(booking.totalFare,240);
});
test('seat booking rejects over-capacity, reverse and off-route requests', () => {
  const offer={driverId:'d',route:['A','B','C'],availableSeats:1,status:'open',farePerSeat:100,departureAt:future};
  assert.throws(()=>buildSeatBooking({pickup:'A',drop:'C',seatCount:2},{uid:'c'},offer),/उपलब्ध नाहीत/);
  assert.throws(()=>buildSeatBooking({pickup:'C',drop:'A',seatCount:1},{uid:'c'},offer),/योग्य क्रमाने/);
  assert.throws(()=>buildSeatBooking({pickup:'X',drop:'C',seatCount:1},{uid:'c'},offer),/योग्य क्रमाने/);
});

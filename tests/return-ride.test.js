'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { findMatchingReturnOffers } = require('../return-ride');

const now = new Date('2026-12-17T09:00:00');
const offers = [
  { id:'near-1', route:['Chandrapur','Gondpipari'], date:'2026-12-19', time:'17:30', availableSeats:3, status:'open', vehicleType:'Sedan' },
  { id:'near-2', route:['Chandrapur','Pombhurna','Gondpipari'], date:'2026-12-19', time:'16:45', availableSeats:2, status:'open', vehicleType:'SUV' },
  { id:'wrong-date', route:['Chandrapur','Gondpipari'], date:'2026-12-20', time:'17:00', availableSeats:4, status:'open', vehicleType:'Sedan' },
  { id:'wrong-way', route:['Gondpipari','Chandrapur'], date:'2026-12-19', time:'17:00', availableSeats:4, status:'open', vehicleType:'Sedan' },
  { id:'few-seats', route:['Chandrapur','Gondpipari'], date:'2026-12-19', time:'17:00', availableSeats:1, status:'open', vehicleType:'Sedan' },
  { id:'cancelled', route:['Chandrapur','Gondpipari'], date:'2026-12-19', time:'17:00', availableSeats:4, status:'cancelled', vehicleType:'Sedan' },
  { id:'too-late', route:['Chandrapur','Gondpipari'], date:'2026-12-19', time:'21:30', availableSeats:4, status:'open', vehicleType:'Sedan' },
  { id:'legacy-invalid', route:['Chandrapur','Gondpipari'], date:'bad-date', time:'bad-time', availableSeats:4, status:'open', vehicleType:'Sedan' }
];

test('return search finds same-day forward route offers within the time window and sorts nearest first', () => {
  const results = findMatchingReturnOffers(offers, {
    origin:'Chandrapur', destination:'Gondpipari', date:'2026-12-19',
    time:'17:00', passengers:2, vehicleType:'Any', timeWindowMinutes:120
  }, now);
  assert.deepEqual(results.map(x => x.id), ['near-2', 'near-1']);
});

test('return search respects selected vehicle, seats, route direction and open status', () => {
  const results = findMatchingReturnOffers(offers, {
    origin:'Chandrapur', destination:'Gondpipari', date:'2026-12-19',
    time:'17:00', passengers:2, vehicleType:'Sedan', timeWindowMinutes:120
  }, now);
  assert.deepEqual(results.map(x => x.id), ['near-1']);
});

test('return search rejects invalid or past search criteria', () => {
  assert.throws(() => findMatchingReturnOffers(offers, {
    origin:'', destination:'Gondpipari', date:'2026-12-19', time:'17:00', passengers:1
  }, now), /ठिकाण/);
  assert.throws(() => findMatchingReturnOffers(offers, {
    origin:'Chandrapur', destination:'Gondpipari', date:'2026-12-16', time:'17:00', passengers:1
  }, now), /भविष्यात/);
});

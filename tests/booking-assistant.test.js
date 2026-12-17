'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const assistant = require('../booking-assistant.js');

test('parses Marathi pickup, destination and tomorrow without submitting a booking', () => {
  const result = assistant.parseBookingRequest('मला उद्या गोंडपिपरीवरून चंद्रपूरला जायचे आहे', 'mr', new Date(2026, 11, 17, 9, 0));
  assert.equal(result.pickup, 'गोंडपिपरी');
  assert.equal(result.drop, 'चंद्रपूर');
  assert.equal(result.date, '2026-12-18');
  assert.equal(result.readyToFill, true);
  assert.equal(result.readyToBook, false);
});

test('parses English from-to route and explicit time', () => {
  const result = assistant.parseBookingRequest('I want to go from Gondpipari to Chandrapur tomorrow at 10:30', 'en', new Date(2026, 11, 17, 9, 0));
  assert.equal(result.pickup, 'Gondpipari');
  assert.equal(result.drop, 'Chandrapur');
  assert.equal(result.date, '2026-12-18');
  assert.equal(result.time, '10:30');
  assert.equal(result.bookingMode, 'scheduled');
});

test('parses Hindi route and tomorrow', () => {
  const result = assistant.parseBookingRequest('मुझे कल गोंडपिपरी से चंद्रपुर जाना है', 'hi', new Date(2026, 11, 17, 9, 0));
  assert.equal(result.pickup, 'गोंडपिपरी');
  assert.equal(result.drop, 'चंद्रपुर');
  assert.equal(result.date, '2026-12-18');
});

test('does not invent missing route or time details', () => {
  const result = assistant.parseBookingRequest('मला उद्या प्रवास करायचा आहे', 'mr', new Date(2026, 11, 17, 9, 0));
  assert.equal(result.pickup, '');
  assert.equal(result.drop, '');
  assert.equal(result.time, '');
  assert.deepEqual(result.missingFields, ['pickup', 'drop']);
});

test('rejects empty requests and invalid dates without throwing', () => {
  const result = assistant.parseBookingRequest('', 'mr', new Date(2026, 11, 17, 9, 0));
  assert.equal(result.readyToFill, false);
  assert.ok(result.message);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharing = require('../message-sharing');

test('Marathi templates exist for booking confirmation, driver details, trip status, and SOS', () => {
  for (const eventType of ['booking-confirmation', 'driver-details', 'trip-status', 'sos']) {
    const message = sharing.buildShareMessage({ eventType, language: 'mr', booking: { pickup: 'गोंडपिपरी', drop: 'चंद्रपूर' } });
    assert.ok(message.length > 10);
    assert.match(message, /GoVehicle/);
  }
});

test('missing optional booking fields are omitted without fabricated values', () => {
  const message = sharing.buildShareMessage({ eventType: 'booking-confirmation', language: 'mr', booking: {} });
  assert.doesNotMatch(message, /undefined|null|NaN|नाव उपलब्ध नाही|गोंडपिपरी/);
});

test('Firestore timestamp fields are formatted instead of rendered as objects', () => {
  const message = sharing.buildShareMessage({
    eventType: 'trip-status',
    booking: { date: { toDate: () => new Date('2026-12-19T10:00:00Z') } },
  });
  assert.doesNotMatch(message, /\[object Object\]/);
  assert.match(message, /तारीख:/);
});

test('SMS intent uses an editable composer URL and encodes the phone and message', () => {
  const message = 'GoVehicle & नमस्कार';
  const url = sharing.buildSmsIntent('9876543210', message);
  assert.equal(url, 'sms:9876543210?body=' + encodeURIComponent(message));
});

test('WhatsApp Click-to-Chat normalizes an Indian mobile number and encodes the message', () => {
  const message = 'Trip update: Gondpipari → Chandrapur';
  const url = sharing.buildWhatsAppIntent('9876543210', message);
  assert.equal(url, 'https://wa.me/919876543210?text=' + encodeURIComponent(message));
});

test('SOS location is included only when explicitly selected and coordinates are valid', () => {
  const booking = { accountName: 'Customer' };
  const location = { lat: 19.6, lng: 79.7 };
  const withoutLocation = sharing.buildShareMessage({ eventType: 'sos', booking, location, includeLocation: false });
  const withLocation = sharing.buildShareMessage({ eventType: 'sos', booking, location, includeLocation: true });
  const invalid = sharing.buildShareMessage({ eventType: 'sos', booking, location: { lat: 999, lng: 999 }, includeLocation: true });
  assert.doesNotMatch(withoutLocation, /maps\.google/);
  assert.match(withLocation, /maps\.google/);
  assert.doesNotMatch(invalid, /maps\.google/);
});

test('all three portals expose an editable share dialog and separate SMS and WhatsApp actions', () => {
  const root = path.join(__dirname, '..');
  for (const page of ['customer.html', 'driver.html', 'admin.html']) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(html, /id="gvShareDialog"/);
    assert.match(html, /id="gvShareSms"/);
    assert.match(html, /id="gvShareWhatsApp"/);
    assert.match(html, /id="gvShareMessage"/);
  }
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const safety = fs.readFileSync(path.join(root, 'safety-sos.js'), 'utf8');
  assert.match(app, /data-share-event/);
  assert.match(safety, /data-sos-share/);
});

test('share wording requires the user to review and send; it never claims delivery', () => {
  const root = path.join(__dirname, '..');
  for (const page of ['customer.html', 'driver.html', 'admin.html']) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(html, /संदेश तपासून संबंधित ॲपमधून Send करा/);
  }
  const helper = fs.readFileSync(path.join(root, 'message-sharing.js'), 'utf8');
  assert.doesNotMatch(helper, /SMS sent|WhatsApp sent|message delivered/i);
});

test('message helper does not use network APIs or paid messaging providers', () => {
  const helper = fs.readFileSync(path.join(__dirname, '..', 'message-sharing.js'), 'utf8');
  assert.doesNotMatch(helper, /fetch\s*\(|XMLHttpRequest|twilio|whatsapp business api/i);
});

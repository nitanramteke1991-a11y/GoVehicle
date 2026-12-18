'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GoVehicleMessageSharing = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const EVENT_TYPES = ['booking-confirmation', 'driver-details', 'trip-status', 'sos'];

  function clean(value) {
    if (value === undefined || value === null) return '';
    if (value && typeof value.toDate === 'function') {
      try { return value.toDate().toLocaleString('mr-IN'); } catch (_) { return ''; }
    }
    if (value instanceof Date) return value.toLocaleString('mr-IN');
    if (typeof value === 'object') return '';
    const result = String(value).trim();
    return result === 'undefined' || result === 'null' || result === 'NaN' ? '' : result;
  }

  function isValidLocation(location) {
    if (!location || typeof location !== 'object') return false;
    const lat = Number(location.lat), lng = Number(location.lng);
    return Number.isFinite(lat) && Number.isFinite(lng)
      && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  }

  function buildLocationUrl(location) {
    if (!isValidLocation(location)) return '';
    return 'https://maps.google.com/?q=' + encodeURIComponent(Number(location.lat) + ',' + Number(location.lng));
  }

  function buildShareMessage({ eventType, language = 'mr', booking = {}, recipientRole = '', location = null, includeLocation = false } = {}) {
    if (!EVENT_TYPES.includes(eventType)) throw new Error('Unsupported message event type.');
    const b = booking && typeof booking === 'object' ? booking : {};
    const english = language === 'en';
    const lines = [];
    const add = (labelMr, labelEn, value) => {
      const text = clean(value);
      if (text) lines.push((english ? labelEn : labelMr) + ': ' + text);
    };
    const route = [clean(b.pickup), clean(b.drop)].filter(Boolean);
    const addRoute = () => {
      if (route.length === 2) lines.push((english ? 'Route: ' : 'मार्ग: ') + route[0] + ' → ' + route[1]);
      else {
        add('Pickup', 'Pickup', b.pickup);
        add('Destination', 'Destination', b.drop);
      }
    };
    const header = english ? 'GoVehicle' : 'GoVehicle';
    lines.push(header);

    if (eventType === 'booking-confirmation') {
      lines.push(english ? 'Booking request details' : 'बुकिंग विनंतीचा तपशील');
      addRoute();
      add('सेवा', 'Service', b.serviceType || b.service);
      add('वाहन', 'Vehicle', b.vehicle);
      add('तारीख', 'Date', b.date);
      add('वेळ', 'Time', b.time);
      add('अंदाजे भाडे', 'Estimated fare', b.estimatedFare !== undefined && clean(b.estimatedFare) ? '₹' + clean(b.estimatedFare) : '');
      add('स्थिती', 'Status', b.status);
    } else if (eventType === 'driver-details') {
      lines.push(english ? 'Driver and vehicle details' : 'Driver आणि वाहनाचा तपशील');
      add('Driver', 'Driver', b.driverName || b.name);
      add('मोबाईल', 'Mobile', b.driverPhone || b.phone);
      add('वाहन', 'Vehicle', b.vehicle);
      add('वाहन क्रमांक', 'Registration', b.registration);
      addRoute();
    } else if (eventType === 'trip-status') {
      lines.push(english ? 'Trip status update' : 'प्रवास स्थिती अपडेट');
      addRoute();
      add('स्थिती', 'Status', b.status);
      add('सेवा', 'Service', b.serviceType || b.service);
      add('तारीख', 'Date', b.date);
      add('वेळ', 'Time', b.time);
    } else if (eventType === 'sos') {
      lines.push(english ? 'Emergency SOS alert' : 'आपत्कालीन SOS सूचना');
      add('खाते', 'Account', b.accountName || b.accountEmail);
      add('संपर्क व्यक्ती', 'Emergency contact', b.contactName);
      add('संपर्क मोबाईल', 'Contact mobile', b.contactPhone);
      if (includeLocation) {
        const locationUrl = buildLocationUrl(location);
        if (locationUrl) lines.push((english ? 'Location: ' : 'लोकेशन: ') + locationUrl);
      }
    }

    if (recipientRole) {
      const roleLabel = english ? 'Recipient' : 'प्राप्तकर्ता';
      lines.push(roleLabel + ': ' + clean(recipientRole));
    }
    lines.push(english
      ? 'Please review this message and send it from your messaging app.'
      : 'कृपया संदेश तपासून संबंधित ॲपमधून Send करा.');
    return lines.filter(Boolean).join('\n');
  }

  function normalizePhone(phone, whatsapp = false) {
    const digits = clean(phone).replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length < 8 || digits.length > 15) throw new Error('Enter a valid mobile number.');
    if (whatsapp && digits.length === 10) return '91' + digits;
    return digits;
  }

  function buildSmsIntent(phone, message) {
    const body = clean(message);
    if (!body) throw new Error('Message cannot be empty.');
    const recipient = normalizePhone(phone);
    return 'sms:' + recipient + '?body=' + encodeURIComponent(body);
  }

  function buildWhatsAppIntent(phone, message) {
    const body = clean(message);
    if (!body) throw new Error('Message cannot be empty.');
    const recipient = normalizePhone(phone, true);
    return 'https://wa.me/' + recipient + '?text=' + encodeURIComponent(body);
  }

  return { buildShareMessage, buildSmsIntent, buildWhatsAppIntent, isValidLocation, buildLocationUrl };
});

'use strict';

function clean(value) { return String(value || '').trim(); }

function parseLocalDateTime(date, time, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean(date)) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(clean(time))) {
    throw new Error(label + ' योग्य भरा.');
  }
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const value = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (value.getFullYear() !== year || value.getMonth() !== month - 1 || value.getDate() !== day || value.getHours() !== hour || value.getMinutes() !== minute) {
    throw new Error(label + ' योग्य भरा.');
  }
  return value;
}

function routeContainsSegment(route, origin, destination) {
  if (!Array.isArray(route)) return false;
  const names = route.map(clean).map(value => value.toLocaleLowerCase());
  const from = names.indexOf(origin.toLocaleLowerCase());
  const to = names.indexOf(destination.toLocaleLowerCase());
  return from >= 0 && to > from;
}

function findMatchingReturnOffers(offers, criteria, now) {
  const input = criteria || {};
  const origin = clean(input.origin), destination = clean(input.destination);
  if (!origin || !destination || origin.toLocaleLowerCase() === destination.toLocaleLowerCase()) {
    throw new Error('परतीच्या प्रवासाची दोन्ही ठिकाणे योग्य भरा.');
  }
  const requestedAt = parseLocalDateTime(input.date, input.time, 'परतीची तारीख आणि वेळ');
  const current = now instanceof Date ? now : new Date();
  if (requestedAt.getTime() <= current.getTime()) throw new Error('परतीच्या प्रवासाची तारीख व वेळ भविष्यात असावी.');
  const passengers = Number(input.passengers);
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 50) throw new Error('प्रवासी संख्या 1 ते 50 दरम्यान असावी.');
  const windowMinutes = input.timeWindowMinutes == null ? 120 : Number(input.timeWindowMinutes);
  if (!Number.isInteger(windowMinutes) || windowMinutes < 0 || windowMinutes > 720) throw new Error('वेळेची मर्यादा योग्य नाही.');
  const vehicleType = clean(input.vehicleType);
  const windowMs = windowMinutes * 60 * 1000;
  return (Array.isArray(offers) ? offers : []).map(offer => {
    const item = offer || {};
    try {
      const departureAt = parseLocalDateTime(item.date, item.time, 'चालकाच्या प्रवासाची तारीख आणि वेळ');
      return { ...item, _departureAt: departureAt, _timeDistance: Math.abs(departureAt.getTime() - requestedAt.getTime()) };
    } catch (_) {
      return null;
    }
  }).filter(item => item && item.status === 'open').filter(item => {
    const route = item.route || [item.origin, ...(Array.isArray(item.stops) ? item.stops : []), item.destination];
    return item.status === 'open'
      && item.date === input.date
      && item._departureAt.getTime() > current.getTime()
      && item._timeDistance <= windowMs
      && Number(item.availableSeats) >= passengers
      && (!vehicleType || vehicleType === 'Any' || item.vehicleType === vehicleType)
      && routeContainsSegment(route, origin, destination);
  }).sort((a, b) => a._timeDistance - b._timeDistance || a._departureAt - b._departureAt)
    .map(({ _departureAt, _timeDistance, ...offer }) => offer);
}

if (typeof module === 'object' && module.exports) module.exports = { findMatchingReturnOffers, routeContainsSegment };
if (typeof window !== 'undefined') window.GoVehicleReturnRide = { findMatchingReturnOffers, routeContainsSegment };

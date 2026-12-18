const MAX_DISTANCE_KM = 10000;
const MAX_SNAP_DISTANCE_METERS = 5000;

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function validCoordinate(point) {
  return point && point.lat != null && point.lon != null && Number.isFinite(Number(point.lat)) && Number.isFinite(Number(point.lon)) &&
    Math.abs(Number(point.lat)) <= 90 && Math.abs(Number(point.lon)) <= 180;
}

function haversineMeters(a, b) {
  const radians = value => value * Math.PI / 180;
  const dLat = radians(b.lat - a.lat);
  const dLon = radians(b.lon - a.lon);
  const lat1 = radians(a.lat), lat2 = radians(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function routingBase(value) {
  if (typeof value !== 'string' || !value.trim()) throw httpError(503, 'Trusted routing service is not configured.');
  let url;
  try { url = new URL(value); } catch { throw httpError(503, 'Trusted routing service configuration is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw httpError(503, 'Trusted routing service must be an HTTPS base URL without credentials or path.');
  }
  return url.origin;
}

export async function verifyOsrmRoute({
  pickupCoords, dropCoords, baseUrl, fetcher = fetch
}) {
  if (!validCoordinate(pickupCoords) || !validCoordinate(dropCoords)) {
    throw httpError(400, 'Valid pickup and destination coordinates are required.');
  }
  const base = routingBase(baseUrl);
  const pickup = { lat: Number(pickupCoords.lat), lon: Number(pickupCoords.lon) };
  const drop = { lat: Number(dropCoords.lat), lon: Number(dropCoords.lon) };
  const coordinates = [pickup, drop].map(point => point.lon + ',' + point.lat).join(';');
  const endpoint = base + '/route/v1/driving/' + coordinates +
    '?overview=false&alternatives=false&steps=false';

  let response;
  try {
    response = await fetcher(endpoint, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    throw httpError(503, 'Routing service is temporarily unavailable.');
  }
  if (!response || !response.ok) throw httpError(503, 'Routing service is temporarily unavailable.');

  let data;
  try { data = await response.json(); } catch { throw httpError(502, 'Routing service returned an invalid response.'); }
  if (data?.code === 'NoRoute' || !Array.isArray(data?.routes) || data.routes.length === 0) {
    throw httpError(422, 'No drivable route was found between these locations.');
  }
  const route = data.routes[0];
  const distanceKm = Number(route?.distance) / 1000;
  const durationSeconds = Number(route?.duration);
  if (data.code !== 'Ok' || !Number.isFinite(distanceKm) || distanceKm <= 0 ||
      distanceKm > MAX_DISTANCE_KM || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw httpError(502, 'Routing service returned an implausible route.');
  }
  if (!Array.isArray(data.waypoints) || data.waypoints.length !== 2 ||
      !data.waypoints.every(point => Array.isArray(point?.location) && point.location.length === 2 &&
        Number.isFinite(Number(point.location[0])) && Number.isFinite(Number(point.location[1])))) {
    throw httpError(502, 'Routing service returned invalid snapped locations.');
  }
  const snappedPickup = { lon: Number(data.waypoints[0].location[0]), lat: Number(data.waypoints[0].location[1]) };
  const snappedDrop = { lon: Number(data.waypoints[1].location[0]), lat: Number(data.waypoints[1].location[1]) };
  if (haversineMeters(pickup, snappedPickup) > MAX_SNAP_DISTANCE_METERS ||
      haversineMeters(drop, snappedDrop) > MAX_SNAP_DISTANCE_METERS) {
    throw httpError(422, 'Pickup or destination is too far from a routable road. Please select a nearby map point.');
  }

  return {
    distanceKm: Math.round(distanceKm * 100) / 100,
    durationSeconds: Math.round(durationSeconds),
    provider: 'OSRM',
    attribution: '© OpenStreetMap contributors · Routing: OSRM'
  };
}

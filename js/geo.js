/**
 * YatraGuard — Geo Math, Offline Geo-Fencing, Nearest Help Finder & OSRM Routing
 */

const EARTH_RADIUS_M = 6371000;

export function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad) {
  return (rad * 180) / Math.PI;
}

/** Haversine distance in meters */
export function distanceMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/** Human-friendly distance string */
export function formatDistance(meters) {
  if (meters == null || Number.isNaN(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

/** Human-friendly duration string from seconds */
export function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '—';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

/** Initial compass bearing (degrees 0–360) and cardinal label */
export function compassBearing(lat1, lng1, lat2, lng2) {
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  const deg = (toDeg(Math.atan2(y, x)) + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = dirs[Math.round(deg / 45) % 8];
  return { deg: Math.round(deg), cardinal };
}

/** Ray-casting point in polygon ([[lat, lng], ...]) */
export function pointInPolygon(lat, lng, polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0], yi = polygon[i][1];
    const xj = polygon[j][0], yj = polygon[j][1];
    const intersect = ((yi > lng) !== (yj > lng)) &&
      (lat < ((xj - xi) * (lng - yi)) / (yj - yi + 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Check if user is inside a zone (circle or polygon) — 100% offline */
export function isInsideZone(lat, lng, zone) {
  if (!zone) return false;
  if (Array.isArray(zone.polygon) && zone.polygon.length >= 3) {
    return pointInPolygon(lat, lng, zone.polygon);
  }
  if (zone.lat != null && zone.lng != null && zone.radiusM) {
    return distanceMeters(lat, lng, zone.lat, zone.lng) <= Number(zone.radiusM);
  }
  return false;
}

/** Evaluate all active zones for a coordinate */
export function checkZones(lat, lng, zones) {
  const insideRisk = [];
  const insideSafe = [];
  for (const z of zones || []) {
    if (isInsideZone(lat, lng, z)) {
      if (z.type === 'safe') insideSafe.push(z);
      else insideRisk.push(z);
    }
  }
  return { insideRisk, insideSafe };
}

/** Find nearest police station and hospital from ACTUAL user coordinates */
export function findNearestHelp(lat, lng, helpCentres) {
  const sortWithDist = (list) =>
    (list || [])
      .filter((c) => c.lat != null && c.lng != null)
      .map((c) => ({
        ...c,
        distanceM: distanceMeters(lat, lng, c.lat, c.lng),
        bearing: compassBearing(lat, lng, c.lat, c.lng)
      }))
      .sort((a, b) => a.distanceM - b.distanceM);

  const sortedPolice = sortWithDist(helpCentres.police);
  const sortedHospitals = sortWithDist(helpCentres.hospitals);

  return {
    nearestPolice: sortedPolice[0] || null,
    nearestHospital: sortedHospitals[0] || null,
    allSorted: [...sortedPolice, ...sortedHospitals].sort((a, b) => a.distanceM - b.distanceM),
    policeSorted: sortedPolice,
    hospitalsSorted: sortedHospitals
  };
}

/** Build Google Maps directions URL */
export function googleMapsDirUrl(destLat, destLng, mode = 'walking', originLat = null, originLng = null) {
  const travel = mode === 'driving' ? 'driving' : 'walking';
  let url = `https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLng}&travelmode=${travel}`;
  if (originLat != null && originLng != null) {
    url += `&origin=${originLat},${originLng}`;
  }
  return url;
}

/** Build OpenStreetMap pin URL */
export function osmLink(lat, lng) {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=16/${lat.toFixed(6)}/${lng.toFixed(6)}`;
}

/**
 * Fetch live route via free OpenStreetMap OSRM service.
 * Returns { ok, coords, distanceM, durationS, mode } OR offline straight-line fallback.
 */
export async function fetchOsrmRoute(fromLat, fromLng, toLat, toLng, mode = 'walking', forceOffline = false) {
  const straightDist = distanceMeters(fromLat, fromLng, toLat, toLng);
  const bearing = compassBearing(fromLat, fromLng, toLat, toLng);

  const fallback = {
    ok: false,
    offline: true,
    mode,
    distanceM: straightDist,
    durationS: null,
    bearing,
    coords: [[fromLat, fromLng], [toLat, toLng]],
    dest: { lat: toLat, lng: toLng },
    message: 'Live routing needs internet. Showing straight-line distance, direction, and coordinates.'
  };

  if (forceOffline || !navigator.onLine) return fallback;

  const profile = mode === 'driving' ? 'driving' : 'foot';
  const url = `https://router.project-osrm.org/route/v1/${profile}/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 9000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!res.ok) return fallback;
    const data = await res.json();
    if (!data.routes || !data.routes.length) return fallback;
    const route = data.routes[0];
    const coords = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    // Adjust walking speed reasonably if OSRM foot server behaves like car profile
    let durationS = route.duration;
    if (mode === 'walking' && route.distance > 0) {
      const avgSpeed = route.distance / Math.max(durationS, 1);
      if (avgSpeed > 3.5) {
        durationS = Math.round(route.distance / 1.35); // ~4.8 km/h walking
      }
    }
    return {
      ok: true,
      offline: false,
      mode,
      distanceM: route.distance,
      durationS,
      bearing,
      coords,
      dest: { lat: toLat, lng: toLng }
    };
  } catch {
    clearTimeout(timeoutId);
    return fallback;
  }
}

/**
 * Clean tel: URI helper (returns tel:112 when no verified phone exists)
 */
export function cleanTelHref(phone) {
  if (!phone) return 'tel:112';
  const cleaned = String(phone).replace(/[^+\d]/g, '');
  return cleaned ? `tel:${cleaned}` : 'tel:112';
}

/** Safe SMS URI builder */
export function buildSosSmsHref(message, recipientPhone = '') {
  const cleanPhone = String(recipientPhone || '').replace(/[^+\d]/g, '');
  const sep = /iPad|iPhone|iPod/.test(navigator.userAgent) ? '&' : '?';
  return `sms:${cleanPhone}${sep}body=${encodeURIComponent(message)}`;
}

/** Time ago label */
export function timeAgo(ts) {
  if (!ts) return 'Never';
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 15) return 'Just now';
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

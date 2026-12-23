/**
 * YatraGuard — Leaflet Map Manager
 * Handles safe creation, tile layer caching, zone circles, pulsing SOS markers,
 * user location dot + accuracy ring, police/hospital pins, and OSRM route overlays.
 */

const activeMaps = new Map();

export function hasLeaflet() {
  return typeof window !== 'undefined' && typeof window.L !== 'undefined';
}

export function destroyMap(containerId) {
  const existing = activeMaps.get(containerId);
  if (existing) {
    try { existing.remove(); } catch {}
    activeMaps.delete(containerId);
  }
}

export function destroyAllMaps() {
  for (const id of Array.from(activeMaps.keys())) {
    destroyMap(id);
  }
}

export function createMap(containerId, center = [12.3052, 76.6552], zoom = 13) {
  if (!hasLeaflet()) {
    const el = document.getElementById(containerId);
    if (el) {
      el.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;padding:20px;text-align:center;background:#E5EEE8;color:#1B4332;font-weight:700;">
        <div>
          <div style="font-size:2rem;margin-bottom:8px;">🗺️</div>
          Map tiles need internet on first load.<br/>
          <span style="font-weight:400;font-size:0.86rem;">All GPS coordinates, distance, bearing, geo-fencing, SOS &amp; offline place cards still work fully offline.</span>
        </div>
      </div>`;
    }
    return null;
  }

  destroyMap(containerId);
  const el = document.getElementById(containerId);
  if (!el) return null;

  const map = window.L.map(el, {
    center,
    zoom,
    zoomControl: true,
    attributionControl: true
  });

  window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  activeMaps.set(containerId, map);

  // Ensure crisp resize after DOM paint
  setTimeout(() => {
    try { map.invalidateSize(); } catch {}
  }, 150);

  return map;
}

export function makeUserIcon() {
  return window.L.divIcon({
    className: '',
    html: '<div class="yg-user-marker" title="Your location"></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  });
}

export function makeSosIcon() {
  return window.L.divIcon({
    className: '',
    html: '<div class="yg-sos-marker" title="Active SOS Alert"></div>',
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });
}

export function makeEmojiIcon(emoji, bg = '#1B4332') {
  return window.L.divIcon({
    className: '',
    html: `<div style="width:30px;height:30px;border-radius:50%;background:${bg};color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${emoji}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15]
  });
}

export function renderZonesOnMap(map, zones, onClickZone = null) {
  if (!map || !hasLeaflet()) return;
  for (const z of zones || []) {
    const isSafe = z.type === 'safe';
    const color = isSafe
      ? '#2D6A4F'
      : (z.riskLevel === 'high' || z.riskLevel === 'critical')
        ? '#D62828'
        : '#D97706';

    let layer = null;
    if (Array.isArray(z.polygon) && z.polygon.length >= 3) {
      layer = window.L.polygon(z.polygon, {
        color,
        fillColor: color,
        fillOpacity: isSafe ? 0.14 : 0.22,
        weight: 2,
        dashArray: z.isSample ? '6,5' : null
      }).addTo(map);
    } else if (z.lat != null && z.lng != null && z.radiusM) {
      layer = window.L.circle([z.lat, z.lng], {
        radius: Number(z.radiusM),
        color,
        fillColor: color,
        fillOpacity: isSafe ? 0.14 : 0.22,
        weight: 2,
        dashArray: z.isSample ? '6,5' : null
      }).addTo(map);
    }
    if (layer) {
      const sampleTag = z.isSample ? '<br><em style="color:#92400E;">SAMPLE — verify by ground survey</em>' : '';
      layer.bindPopup(
        `<strong>${escapeHtml(z.name)}</strong><br>` +
        `Type: ${isSafe ? 'Safe Zone' : 'Risk Zone'} • Level: ${escapeHtml(z.riskLevel || '—')}<br>` +
        `Category: ${escapeHtml(z.category || '—')}${sampleTag}` +
        (z.notes ? `<br><small>${escapeHtml(z.notes)}</small>` : '')
      );
      if (onClickZone) layer.on('click', () => onClickZone(z));
    }
  }
}

export function drawRoutePolyline(map, routeObj, existingLayer = null) {
  if (!map || !hasLeaflet() || !routeObj) return null;
  if (existingLayer) {
    try { map.removeLayer(existingLayer); } catch {}
  }
  const style = routeObj.offline
    ? { color: '#D97706', weight: 4, dashArray: '8,8', opacity: 0.9 }
    : { color: routeObj.mode === 'driving' ? '#1D4ED8' : '#1B4332', weight: 5, opacity: 0.92 };
  const line = window.L.polyline(routeObj.coords, style).addTo(map);
  try {
    map.fitBounds(line.getBounds(), { padding: [36, 36] });
  } catch {}
  return line;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

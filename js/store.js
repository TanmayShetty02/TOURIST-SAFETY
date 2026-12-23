/**
 * YatraGuard — Offline-First Store & Sync Queue
 *
 * Persists all collections in localStorage (offline cache) AND syncs cleanly
 * with Firestore whenever Firebase is configured & online.
 * Ensures SOS delivery status is accurately tracked as "Waiting to send" vs "Delivered".
 */

import {
  SEED_CITIES,
  SEED_MYSURU_PLACES,
  SEED_MYSURU_TRAILS,
  SEED_MYSURU_ZONES,
  SEED_WEATHER_ALERTS,
  SEED_BUDDY_GROUPS
} from './seed-data.js';
import { fbSetDoc, fbDeleteDoc, fbGetCollection, fbSeedCitiesIfEmpty, getFirebaseState } from './firebase.js';

const STORAGE_KEY = 'yg_state_v2_mysuru';

function defaultState() {
  return {
    version: 2,
    activeCityId: 'mysuru',
    simulatedOffline: false,
    demoMode: false,
    currentUser: null,
    profile: {
      uid: 'guest',
      name: '',
      email: '',
      phone: '',
      role: 'tourist',
      bloodGroup: 'O+',
      medicalNotes: '',
      trustedContacts: [
        { name: '', phone: '', relation: 'Family' },
        { name: '', phone: '', relation: 'Friend' },
        { name: '', phone: '', relation: 'Homestay / Local' }
      ],
      passportConsent: false
    },
    cities: structuredClone(SEED_CITIES),
    places: structuredClone(SEED_MYSURU_PLACES),
    trails: structuredClone(SEED_MYSURU_TRAILS),
    zones: structuredClone(SEED_MYSURU_ZONES),
    weatherAlerts: structuredClone(SEED_WEATHER_ALERTS),
    buddies: structuredClone(SEED_BUDDY_GROUPS),
    treks: [],
    sosAlerts: [],
    locationReports: [],
    zoneEvents: [],
    offlineQueue: [], // queued mutations awaiting sync
    lastSyncAt: null,
    lastKnownLocation: {
      lat: 12.3052,
      lng: 76.6552,
      accuracy: 25,
      timestamp: null,
      isRealGps: false
    }
  };
}

let state = loadState();
const listeners = new Set();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const base = defaultState();
      return {
        ...base,
        ...parsed,
        profile: { ...base.profile, ...(parsed.profile || {}) },
        lastKnownLocation: { ...base.lastKnownLocation, ...(parsed.lastKnownLocation || {}) }
      };
    }
  } catch {}
  return defaultState();
}

export function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
  listeners.forEach((fn) => {
    try { fn(state); } catch {}
  });
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getState() {
  return state;
}

export function isEffectivelyOnline() {
  return navigator.onLine && !state.simulatedOffline;
}

export function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Pull fresh multi-city data from Firestore when connected */
export async function syncFromCloud() {
  const fb = getFirebaseState();
  if (fb.mode !== 'firebase' || !isEffectivelyOnline()) return false;
  try {
    await fbSeedCitiesIfEmpty(SEED_CITIES, SEED_MYSURU_PLACES);
    const [cities, zones, alerts, sos, reports, treks, zEvents, buddies] = await Promise.all([
      fbGetCollection(['cities']),
      fbGetCollection(['zones']),
      fbGetCollection(['weatherAlerts']),
      fbGetCollection(['sosAlerts']),
      fbGetCollection(['locationReports']),
      fbGetCollection(['treks']),
      fbGetCollection(['zoneEvents']),
      fbGetCollection(['buddies'])
    ]);

    if (cities && cities.length) {
      state.cities = cities;
      const allPlaces = [];
      for (const c of cities) {
        const cityPlaces = await fbGetCollection(['cities', c.id, 'places']);
        if (cityPlaces && cityPlaces.length) allPlaces.push(...cityPlaces);
      }
      if (allPlaces.length) state.places = allPlaces;
    }
    if (zones && zones.length) state.zones = zones;
    if (alerts && alerts.length) state.weatherAlerts = alerts;
    if (sos) state.sosAlerts = mergeById(state.sosAlerts, sos);
    if (reports) state.locationReports = mergeById(state.locationReports, reports);
    if (treks) state.treks = mergeById(state.treks, treks);
    if (zEvents) state.zoneEvents = mergeById(state.zoneEvents, zEvents);
    if (buddies && buddies.length) state.buddies = mergeById(state.buddies, buddies);

    state.lastSyncAt = Date.now();
    saveState();
    return true;
  } catch {
    return false;
  }
}

function mergeById(localArr, remoteArr) {
  const map = new Map();
  for (const item of localArr || []) map.set(item.id, item);
  for (const item of remoteArr || []) {
    const existing = map.get(item.id);
    // Keep unsynced local copy if waiting to send
    if (existing && existing.deliveryStatus === 'Waiting to send') continue;
    map.set(item.id, item);
  }
  return Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/** Queue or send a Firestore mutation */
async function sendOrQueue(pathSegments, data, meta = {}) {
  const online = isEffectivelyOnline();
  const fb = getFirebaseState();

  if (online) {
    if (fb.mode === 'firebase') {
      try {
        await fbSetDoc(pathSegments, data, true);
        return { delivered: true, syncedTo: 'firebase' };
      } catch {
        // Fall through to queue
      }
    } else {
      // Local pilot mode: immediately delivered to shared local Control Room
      return { delivered: true, syncedTo: 'local' };
    }
  }

  state.offlineQueue.push({
    id: uid('q'),
    pathSegments,
    data,
    meta,
    queuedAt: Date.now()
  });
  saveState();
  return { delivered: false, syncedTo: 'queued' };
}

/** Flush queued offline SOS alerts, points, zone events, and reports */
export async function flushOfflineQueue() {
  if (!isEffectivelyOnline()) return { flushed: 0, remaining: state.offlineQueue.length };

  const fb = getFirebaseState();
  const remaining = [];
  let flushed = 0;

  for (const item of state.offlineQueue) {
    let ok = false;
    if (fb.mode === 'firebase') {
      try {
        await fbSetDoc(item.pathSegments, { ...item.data, deliveryStatus: 'Delivered', syncedAt: Date.now() }, true);
        ok = true;
      } catch {
        ok = false;
      }
    } else {
      ok = true;
    }

    if (ok) {
      flushed++;
      if (item.meta?.kind === 'sos' && item.meta.id) {
        const s = state.sosAlerts.find((x) => x.id === item.meta.id);
        if (s) { s.deliveryStatus = 'Delivered'; s.syncedAt = Date.now(); }
      }
      if (item.meta?.kind === 'report' && item.meta.id) {
        const r = state.locationReports.find((x) => x.id === item.meta.id);
        if (r) { r.deliveryStatus = 'Delivered'; r.syncedAt = Date.now(); }
      }
      if (item.meta?.kind === 'zoneEvent' && item.meta.id) {
        const z = state.zoneEvents.find((x) => x.id === item.meta.id);
        if (z) { z.deliveryStatus = 'Delivered'; }
      }
      if (item.meta?.kind === 'trek' && item.meta.id) {
        const t = state.treks.find((x) => x.id === item.meta.id);
        if (t) { t.deliveryStatus = 'Delivered'; }
      }
    } else {
      remaining.push(item);
    }
  }

  state.offlineQueue = remaining;
  if (flushed > 0) state.lastSyncAt = Date.now();
  saveState();
  return { flushed, remaining: remaining.length };
}

/* ==================== DOMAIN MUTATIONS ==================== */

export async function saveProfile(updates) {
  state.profile = { ...state.profile, ...updates };
  if (state.currentUser) {
    state.currentUser = { ...state.currentUser, name: state.profile.name, role: state.profile.role };
  }
  saveState();
  await sendOrQueue(['users', state.profile.uid], {
    ...state.profile,
    updatedAt: Date.now()
  }, { kind: 'profile' });
}

export function setLastLocation(lat, lng, accuracy = null, isRealGps = true) {
  state.lastKnownLocation = {
    lat,
    lng,
    accuracy,
    timestamp: Date.now(),
    isRealGps
  };
  saveState();
}

export async function createSosAlert(payload) {
  const id = uid('sos');
  const online = isEffectivelyOnline();
  const alert = {
    id,
    userId: state.profile.uid,
    userName: state.profile.name || 'YatraGuard Tourist',
    userPhone: state.profile.phone || '',
    bloodGroup: state.profile.bloodGroup || '',
    medicalNotes: state.profile.medicalNotes || '',
    type: payload.type || 'Other',
    lat: payload.lat,
    lng: payload.lng,
    accuracy: payload.accuracy ?? null,
    battery: payload.battery ?? null,
    nearestPolice: payload.nearestPolice || null,
    nearestHospital: payload.nearestHospital || null,
    note: payload.note || '',
    cityId: state.activeCityId,
    status: 'New', // New | Responding | Resolved
    deliveryStatus: online ? 'Delivered' : 'Waiting to send',
    isDemo: Boolean(payload.isDemo),
    createdAt: Date.now(),
    syncedAt: online ? Date.now() : null,
    notifiedEmergencyServices: false // Explicit honesty flag: app does NOT call police/hospital automatically
  };

  state.sosAlerts.unshift(alert);
  saveState();

  const res = await sendOrQueue(['sosAlerts', id], alert, { kind: 'sos', id });
  if (!res.delivered) {
    alert.deliveryStatus = 'Waiting to send';
    saveState();
  }
  return alert;
}

export async function updateSosStatus(sosId, status) {
  const a = state.sosAlerts.find((x) => x.id === sosId);
  if (!a) return;
  a.status = status;
  a.updatedAt = Date.now();
  saveState();
  await sendOrQueue(['sosAlerts', sosId], a, { kind: 'sos', id: sosId });
}

export async function createLocationReport(payload) {
  const id = uid('rep');
  const online = isEffectivelyOnline();
  const report = {
    id,
    userId: state.profile.uid,
    userName: state.profile.name || 'YatraGuard Tourist',
    userPhone: state.profile.phone || '',
    lat: payload.lat,
    lng: payload.lng,
    accuracy: payload.accuracy ?? null,
    note: payload.note || 'Check-in pin shared from Live Map',
    cityId: state.activeCityId,
    deliveryStatus: online ? 'Delivered' : 'Waiting to send',
    isDemo: Boolean(payload.isDemo),
    createdAt: Date.now()
  };
  state.locationReports.unshift(report);
  saveState();
  const res = await sendOrQueue(['locationReports', id], report, { kind: 'report', id });
  if (!res.delivered) {
    report.deliveryStatus = 'Waiting to send';
    saveState();
  }
  return report;
}

export async function logZoneEvent(event) {
  const id = uid('ze');
  const online = isEffectivelyOnline();
  const rec = {
    id,
    userId: state.profile.uid,
    userName: state.profile.name || 'YatraGuard Tourist',
    zoneId: event.zoneId,
    zoneName: event.zoneName,
    eventType: event.eventType, // 'entered_risk' | 'exited_safe'
    riskLevel: event.riskLevel,
    lat: event.lat,
    lng: event.lng,
    isDemo: Boolean(event.isDemo),
    deliveryStatus: online ? 'Delivered' : 'Waiting to send',
    createdAt: Date.now()
  };
  state.zoneEvents.unshift(rec);
  if (state.zoneEvents.length > 80) state.zoneEvents.length = 80;
  saveState();
  const res = await sendOrQueue(['zoneEvents', id], rec, { kind: 'zoneEvent', id });
  if (!res.delivered) {
    rec.deliveryStatus = 'Waiting to send';
    saveState();
  }
  return rec;
}

export async function startTrek({ trailId, trailName, expectedReturnAt, lat, lng, isDemo = false }) {
  const id = uid('trek');
  const online = isEffectivelyOnline();
  const trek = {
    id,
    userId: state.profile.uid,
    userName: state.profile.name || 'YatraGuard Tourist',
    userPhone: state.profile.phone || '',
    cityId: state.activeCityId,
    trailId,
    trailName,
    expectedReturnAt,
    startedAt: Date.now(),
    endedAt: null,
    status: 'Active', // Active | Overdue | Completed
    overdueAlerted: false,
    points: [{ lat, lng, ts: Date.now() }],
    deliveryStatus: online ? 'Delivered' : 'Waiting to send',
    isDemo
  };
  state.treks.unshift(trek);
  saveState();
  const res = await sendOrQueue(['treks', id], trek, { kind: 'trek', id });
  if (!res.delivered) {
    trek.deliveryStatus = 'Waiting to send';
    saveState();
  }
  return trek;
}

export async function addTrekPoint(trekId, lat, lng) {
  const t = state.treks.find((x) => x.id === trekId);
  if (!t || t.status === 'Completed') return;
  const last = t.points[t.points.length - 1];
  // Throttle identical points lightly unless demo
  if (!t.isDemo && last && Math.abs(last.lat - lat) < 0.00003 && Math.abs(last.lng - lng) < 0.00003 && Date.now() - last.ts < 8000) {
    return;
  }
  t.points.push({ lat, lng, ts: Date.now() });
  if (t.points.length > 500) t.points.shift();
  t.lastUpdatedAt = Date.now();
  saveState();
  await sendOrQueue(['treks', trekId], t, { kind: 'trek', id: trekId });
}

export async function endTrek(trekId) {
  const t = state.treks.find((x) => x.id === trekId);
  if (!t) return;
  t.status = 'Completed';
  t.endedAt = Date.now();
  saveState();
  await sendOrQueue(['treks', trekId], t, { kind: 'trek', id: trekId });
}

/** Check overdue treks — works even if tourist phone went offline */
export function evaluateOverdueTreks() {
  const newlyOverdue = [];
  const now = Date.now();
  for (const t of state.treks) {
    if (t.status === 'Active' && t.expectedReturnAt && now > t.expectedReturnAt) {
      t.status = 'Overdue';
      if (!t.overdueAlerted) {
        t.overdueAlerted = true;
        newlyOverdue.push(t);
      }
    }
  }
  if (newlyOverdue.length) saveState();
  return newlyOverdue;
}

/* ==================== ADMIN: ZONES, CITIES, PLACES, ALERTS ==================== */

export async function upsertZone(zone) {
  const id = zone.id || uid('zone');
  const rec = { ...zone, id, updatedAt: Date.now() };
  const idx = state.zones.findIndex((z) => z.id === id);
  if (idx >= 0) state.zones[idx] = rec;
  else state.zones.unshift(rec);
  saveState();
  await sendOrQueue(['zones', id], rec, { kind: 'zone', id });
  return rec;
}

export async function deleteZone(zoneId) {
  state.zones = state.zones.filter((z) => z.id !== zoneId);
  saveState();
  const fb = getFirebaseState();
  if (fb.mode === 'firebase' && isEffectivelyOnline()) {
    try { await fbDeleteDoc(['zones', zoneId]); } catch {}
  }
}

export async function upsertCity(city) {
  const id = (city.id || city.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).replace(/^-|-$/g, '');
  const rec = { ...city, id };
  const idx = state.cities.findIndex((c) => c.id === id);
  if (idx >= 0) state.cities[idx] = rec;
  else state.cities.push(rec);
  saveState();
  await sendOrQueue(['cities', id], rec, { kind: 'city', id });
  return rec;
}

export async function upsertPlace(place) {
  const cityId = place.cityId || state.activeCityId || 'mysuru';
  const id = place.id || uid('place');
  const rec = { ...place, id, cityId, updatedAt: Date.now() };
  const idx = state.places.findIndex((p) => p.id === id);
  if (idx >= 0) state.places[idx] = rec;
  else state.places.push(rec);
  saveState();
  await sendOrQueue(['cities', cityId, 'places', id], rec, { kind: 'place', id });
  return rec;
}

export async function createWeatherAlert(alert) {
  const id = uid('wa');
  const rec = {
    id,
    cityId: alert.cityId || state.activeCityId,
    zoneName: alert.zoneName || 'All city zones',
    severity: alert.severity || 'moderate',
    title: alert.title,
    message: alert.message,
    issuedBy: state.profile.name || 'YatraGuard Admin',
    createdAt: Date.now(),
    active: true,
    isSample: false
  };
  state.weatherAlerts.unshift(rec);
  saveState();
  await sendOrQueue(['weatherAlerts', id], rec, { kind: 'alert', id });
  return rec;
}

export async function toggleWeatherAlert(id) {
  const a = state.weatherAlerts.find((x) => x.id === id);
  if (!a) return;
  a.active = !a.active;
  saveState();
  await sendOrQueue(['weatherAlerts', id], a, { kind: 'alert', id });
}

/* ==================== YATRA BUDDIES ==================== */

export async function createOrJoinBuddyGroup(code, groupName = null) {
  const norm = code.trim().toUpperCase();
  if (!norm) return null;
  let g = state.buddies.find((b) => b.code === norm);
  const myLoc = state.lastKnownLocation;
  const me = {
    uid: state.profile.uid,
    name: state.profile.name || 'YatraGuard Tourist',
    status: 'Active',
    lat: myLoc.lat,
    lng: myLoc.lng,
    updatedAt: Date.now()
  };
  if (!g) {
    g = {
      id: norm,
      code: norm,
      name: groupName || `Buddy Group ${norm}`,
      cityId: state.activeCityId,
      memberUids: [me.uid],
      members: { [me.uid]: me },
      createdAt: Date.now()
    };
    state.buddies.unshift(g);
  } else {
    if (!g.memberUids.includes(me.uid)) g.memberUids.push(me.uid);
    g.members[me.uid] = me;
  }
  saveState();
  await sendOrQueue(['buddies', norm], g, { kind: 'buddy', id: norm });
  return g;
}

export async function updateMyBuddyLocation(statusText = 'Active') {
  const loc = state.lastKnownLocation;
  for (const g of state.buddies) {
    if (g.memberUids.includes(state.profile.uid)) {
      g.members[state.profile.uid] = {
        uid: state.profile.uid,
        name: state.profile.name || 'YatraGuard Tourist',
        status: statusText,
        lat: loc.lat,
        lng: loc.lng,
        updatedAt: Date.now()
      };
      await sendOrQueue(['buddies', g.code], g, { kind: 'buddy', id: g.code });
    }
  }
  saveState();
}

export function clearDemoRecords() {
  state.sosAlerts = state.sosAlerts.filter((x) => !x.isDemo);
  state.treks = state.treks.filter((x) => !x.isDemo);
  state.zoneEvents = state.zoneEvents.filter((x) => !x.isDemo);
  state.locationReports = state.locationReports.filter((x) => !x.isDemo);
  state.offlineQueue = state.offlineQueue.filter((q) => !q.data?.isDemo);
  state.simulatedOffline = false;
  state.demoMode = false;
  saveState();
}

export function resetAllData() {
  state = defaultState();
  saveState();
}

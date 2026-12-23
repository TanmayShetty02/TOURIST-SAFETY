/**
 * YatraGuard — Main Application Controller
 * Tagline: "Safe on every trail"
 * Pilot City: Mysuru (Mysore), Karnataka, India
 */

import {
  APP_META,
  NATIONAL_HELPLINES,
  getSavedFirebaseConfig,
  saveFirebaseConfig,
  getGeminiApiKey,
  saveGeminiApiKey
} from './config.js';
import {
  initFirebase,
  getFirebaseState,
  fbSignIn,
  fbSignUp,
  fbSignOut
} from './firebase.js';
import { extractHelpCentres } from './seed-data.js';
import {
  distanceMeters,
  formatDistance,
  formatDuration,
  compassBearing,
  checkZones,
  findNearestHelp,
  googleMapsDirUrl,
  osmLink,
  fetchOsrmRoute,
  cleanTelHref,
  buildSosSmsHref,
  timeAgo
} from './geo.js';
import {
  getState,
  saveState,
  subscribe,
  isEffectivelyOnline,
  syncFromCloud,
  flushOfflineQueue,
  saveProfile,
  setLastLocation,
  createSosAlert,
  updateSosStatus,
  createLocationReport,
  logZoneEvent,
  startTrek,
  addTrekPoint,
  endTrek,
  evaluateOverdueTreks,
  upsertZone,
  deleteZone,
  upsertCity,
  upsertPlace,
  createWeatherAlert,
  toggleWeatherAlert,
  createOrJoinBuddyGroup,
  updateMyBuddyLocation,
  clearDemoRecords
} from './store.js';
import {
  SUPPORTED_LANGUAGES,
  EMERGENCY_PHRASES,
  speakText
} from './phrases.js';
import {
  playGeoFenceWarning,
  playControlRoomAlarm,
  playSosConfirm
} from './audio.js';
import { renderQrToCanvas } from './qrcode.js';
import {
  createMap,
  destroyAllMaps,
  makeUserIcon,
  makeSosIcon,
  makeEmojiIcon,
  renderZonesOnMap,
  drawRoutePolyline,
  escapeHtml
} from './maps.js';

/* ==================== RUNTIME UI STATE ==================== */
let activeTab = 'home';
let activeSubView = null; // null | 'profile' | 'buddies' | 'passport' | 'translate' | 'alerts' | 'demo'
let authMode = 'login';
let authRole = 'tourist';
let selectedSosType = 'Lost';
let exploreRouteMode = 'walking';
let selectedPlaceId = 'mysuru-palace';
let activeRouteResult = null;
let activeRouteTargetLabel = '';
let activeRouteLayer = null;
let exploreMapRef = null;
let adminSubTab = 'zones'; // 'zones' | 'cities' | 'alerts'
let editingZoneId = null;
let draftZoneLatLng = { lat: 12.2756, lng: 76.6712 };
let draftZoneRadius = 250;
let alarmMuted = false;
let controlRoomMobilePreview = false;
let translateFrom = 'en';
let translateTo = 'kn';
let lastTranslationResult = '';
let selectedPhraseLang = 'kn';
let deferredInstallPrompt = null;
let geoWatchId = null;
let lastInsideRiskIds = new Set();
let lastInsideSafeIds = new Set();
let demoStep = 0; // 0 idle, 1 walking, 2 risk_zone, 3 offline, 4 sos, 5 reconnected
let demoInterval = null;
let demoTrekId = null;
let batteryLevel = null;

/* ==================== INITIALIZATION ==================== */
document.addEventListener('DOMContentLoaded', async () => {
  registerServiceWorker();
  setupInstallPrompt();
  setupBattery();
  bindGlobalEvents();

  await initFirebase();
  const s = getState();

  // Check network status listeners
  window.addEventListener('online', handleNetworkChange);
  window.addEventListener('offline', handleNetworkChange);

  // Brief splash screen with YatraGuard logo + tagline
  setTimeout(() => {
    const splash = document.getElementById('splashScreen');
    if (splash) splash.classList.add('fade-out');
  }, 1100);

  updateAuthModeNotice();

  if (s.currentUser) {
    enterApp();
  } else {
    showAuthScreen();
  }

  // Periodic overdue trek checker (works even when tourist phone went offline)
  setInterval(() => {
    const newlyOverdue = evaluateOverdueTreks();
    if (newlyOverdue.length) {
      if (!alarmMuted) playControlRoomAlarm();
      toast(`OVERDUE ALERT: ${newlyOverdue[0].userName} passed expected return time!`, 'error');
      if (activeTab === 'control' || activeTab === 'trek') renderMain();
    }
  }, 15000);

  // Keep state changes reflected subtly in header & badge
  subscribe(() => {
    updateHeaderAndNavBadges();
  });
});

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function setupInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = document.getElementById('btnInstallPwa');
    if (btn) btn.classList.remove('hidden');
  });
}

async function setupBattery() {
  try {
    if (navigator.getBattery) {
      const b = await navigator.getBattery();
      batteryLevel = Math.round(b.level * 100);
      b.addEventListener('levelchange', () => {
        batteryLevel = Math.round(b.level * 100);
      });
    }
  } catch {}
}

async function handleNetworkChange() {
  updateHeaderAndNavBadges();
  renderBanners();
  if (isEffectivelyOnline()) {
    const res = await flushOfflineQueue();
    if (res.flushed > 0) {
      toast(`Back online! Synced ${res.flushed} queued item(s) — now Delivered.`);
      if (getState().sosAlerts.some((a) => a.status === 'New') && !alarmMuted) {
        playControlRoomAlarm();
      }
      renderMain();
    }
  }
}

/* ==================== GLOBAL HELPERS ==================== */
function toast(message, kind = 'info') {
  const host = document.getElementById('toastContainer');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast ${kind === 'error' ? 'error' : kind === 'warn' ? 'warn' : ''}`;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function openModal(html) {
  const host = document.getElementById('modalHost');
  host.innerHTML = `<div class="modal-backdrop" id="activeModalBackdrop"><div class="modal-card">${html}</div></div>`;
  host.querySelector('#activeModalBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'activeModalBackdrop') closeModal();
  });
}

function closeModal() {
  const host = document.getElementById('modalHost');
  if (host) host.innerHTML = '';
}

function getCityPlaces(cityId = null) {
  const s = getState();
  const cid = cityId || s.activeCityId || 'mysuru';
  return s.places.filter((p) => (p.cityId || 'mysuru') === cid);
}

function getActiveCity() {
  const s = getState();
  return s.cities.find((c) => c.id === s.activeCityId) || s.cities[0];
}

function getHelpCentres() {
  return extractHelpCentres(getState().places);
}

function getCurrentNearestHelp() {
  const loc = getState().lastKnownLocation;
  return findNearestHelp(loc.lat, loc.lng, getHelpCentres());
}

/* ==================== LIVE GPS & OFFLINE GEO-FENCING ==================== */
function startGpsWatch() {
  if (!('geolocation' in navigator) || geoWatchId !== null) return;
  try {
    geoWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (getState().demoMode) return; // Don't fight demo simulation coordinates
        const { latitude, longitude, accuracy } = pos.coords;
        handleLocationUpdate(latitude, longitude, Math.round(accuracy || 15), true, false);
      },
      () => {
        // Keep Mysuru pilot fallback coordinates silently
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 12000 }
    );
  } catch {}
}

function handleLocationUpdate(lat, lng, accuracy = 20, isRealGps = true, isDemo = false) {
  const s = getState();
  setLastLocation(lat, lng, accuracy, isRealGps);

  // Record point if user has an active trek
  const myActiveTrek = s.treks.find(
    (t) => t.userId === s.profile.uid && (t.status === 'Active' || t.status === 'Overdue')
  );
  if (myActiveTrek) {
    addTrekPoint(myActiveTrek.id, lat, lng);
  }

  // Offline geo-fence check (works with zero internet)
  const { insideRisk, insideSafe } = checkZones(lat, lng, s.zones);
  const currentRiskIds = new Set(insideRisk.map((z) => z.id));
  const currentSafeIds = new Set(insideSafe.map((z) => z.id));

  for (const z of insideRisk) {
    if (!lastInsideRiskIds.has(z.id)) {
      playGeoFenceWarning();
      toast(`RISK ZONE: Entered ${z.name} (${z.riskLevel.toUpperCase()})`, 'error');
      logZoneEvent({
        zoneId: z.id,
        zoneName: z.name,
        eventType: 'entered_risk',
        riskLevel: z.riskLevel,
        lat,
        lng,
        isDemo
      });
    }
  }

  for (const prevSafeId of lastInsideSafeIds) {
    if (!currentSafeIds.has(prevSafeId)) {
      const z = s.zones.find((x) => x.id === prevSafeId);
      if (z) {
        playGeoFenceWarning();
        toast(`LEFT SAFE ZONE: ${z.name}`, 'warn');
        logZoneEvent({
          zoneId: z.id,
          zoneName: z.name,
          eventType: 'exited_safe',
          riskLevel: 'caution',
          lat,
          lng,
          isDemo
        });
      }
    }
  }

  lastInsideRiskIds = currentRiskIds;
  lastInsideSafeIds = currentSafeIds;
  renderBanners();
}

/* ==================== AUTH & SHELL SWITCHING ==================== */
function bindGlobalEvents() {
  // Auth mode tabs
  document.getElementById('authTabLogin').addEventListener('click', () => {
    authMode = 'login';
    document.getElementById('authTabLogin').classList.add('active');
    document.getElementById('authTabSignup').classList.remove('active');
    document.getElementById('authNameField').classList.add('hidden');
    document.getElementById('authPhoneField').classList.add('hidden');
    document.getElementById('authSubmitBtn').textContent = 'Sign In to YatraGuard';
  });

  document.getElementById('authTabSignup').addEventListener('click', () => {
    authMode = 'signup';
    document.getElementById('authTabSignup').classList.add('active');
    document.getElementById('authTabLogin').classList.remove('active');
    document.getElementById('authNameField').classList.remove('hidden');
    document.getElementById('authPhoneField').classList.remove('hidden');
    document.getElementById('authSubmitBtn').textContent = 'Create YatraGuard Account';
  });

  // Role chips
  document.querySelectorAll('.role-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.role-chip').forEach((c) => c.classList.remove('selected'));
      chip.classList.add('selected');
      authRole = chip.dataset.role;
    });
  });

  // Auth submit
  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;
    const name = document.getElementById('authName').value.trim() || email.split('@')[0] || 'YatraGuard User';
    const phone = document.getElementById('authPhone').value.trim();

    if (!email || password.length < 6) {
      toast('Enter a valid email and password (min 6 characters).', 'warn');
      return;
    }

    const fb = getFirebaseState();
    try {
      let uid = 'local-' + authRole + '-' + email.replace(/[^a-z0-9]/gi, '').slice(0, 10);
      if (fb.mode === 'firebase') {
        const user = authMode === 'signup'
          ? await fbSignUp(email, password)
          : await fbSignIn(email, password);
        uid = user.uid;
      }
      const s = getState();
      s.currentUser = { uid, email, name, role: authRole };
      await saveProfile({ uid, email, name, phone: phone || s.profile.phone, role: authRole });
      enterApp();
      toast(`Welcome to YatraGuard, ${name}!`);
    } catch (err) {
      toast(err.message || 'Authentication failed.', 'error');
    }
  });

  // Quick Start Buttons
  document.getElementById('quickDemoTouristBtn').addEventListener('click', async () => {
    const s = getState();
    s.currentUser = { uid: 'tourist-demo', email: 'tourist@yatraguard.in', name: 'Pilot Tourist', role: 'tourist' };
    await saveProfile({
      uid: 'tourist-demo',
      name: s.profile.name || 'Pilot Tourist',
      email: 'tourist@yatraguard.in',
      phone: s.profile.phone || '+91 98450 00001',
      role: 'tourist'
    });
    activeTab = 'home';
    enterApp();
  });

  document.getElementById('quickDemoRescuerBtn').addEventListener('click', async () => {
    const s = getState();
    s.currentUser = { uid: 'rescuer-demo', email: 'control@yatraguard.in', name: 'Mysuru Control Room Host', role: 'rescuer' };
    await saveProfile({
      uid: 'rescuer-demo',
      name: 'Mysuru Control Room Host',
      email: 'control@yatraguard.in',
      phone: '+91 821 000 0000',
      role: 'rescuer'
    });
    activeTab = 'control';
    enterApp();
  });

  document.getElementById('quickKioskBtn').addEventListener('click', () => {
    openHelpKiosk();
  });

  // Header buttons
  document.getElementById('btnOpenSettings').addEventListener('click', openSettingsModal);
  document.getElementById('btnInstallPwa').addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    document.getElementById('btnInstallPwa').classList.add('hidden');
  });
}

function updateAuthModeNotice() {
  const notice = document.getElementById('authModeNotice');
  if (!notice) return;
  const fb = getFirebaseState();
  if (fb.mode === 'firebase') {
    notice.className = 'badge badge-green mb-2';
    notice.textContent = '☁️ Firebase Auth & Firestore Connected';
  } else {
    notice.className = 'badge badge-amber mb-2';
    notice.textContent = '💾 Local Offline Pilot Mode (Add Firebase keys in Settings anytime)';
  }
}

function showAuthScreen() {
  destroyAllMaps();
  document.getElementById('authScreen').classList.remove('hidden');
  document.getElementById('appShell').classList.add('hidden');
  updateAuthModeNotice();
}

async function enterApp() {
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');

  const role = getState().profile.role || 'tourist';
  if (role === 'rescuer' && activeTab === 'home') activeTab = 'control';
  if (role === 'admin' && activeTab === 'home') activeTab = 'admin';
  activeSubView = null;

  startGpsWatch();
  await syncFromCloud();
  renderBottomNav();
  renderBanners();
  updateHeaderAndNavBadges();
  renderMain();
}

function updateHeaderAndNavBadges() {
  const s = getState();
  const pill = document.getElementById('connStatusPill');
  if (pill) {
    if (s.demoMode) {
      pill.textContent = s.simulatedOffline ? 'DEMO • Offline' : 'DEMO MODE';
      pill.className = 'status-pill demo';
    } else if (!isEffectivelyOnline()) {
      pill.textContent = `Offline (${s.offlineQueue.length})`;
      pill.className = 'status-pill offline';
    } else {
      pill.textContent = getFirebaseState().mode === 'firebase' ? 'Cloud Live' : 'Local Ready';
      pill.className = 'status-pill';
    }
  }

  const city = getActiveCity();
  const sub = document.getElementById('headerCitySub');
  if (sub && city) {
    sub.textContent = `${city.displayName} ${city.status === 'pilot' ? 'Pilot' : ''} • ${APP_META.tagline}`;
  }

  // Update SOS badge on Control Room tab
  const openSos = s.sosAlerts.filter((a) => a.status !== 'Resolved').length +
    s.treks.filter((t) => t.status === 'Overdue').length;
  const badge = document.querySelector('[data-nav-badge="control"]');
  if (badge) {
    if (openSos > 0) {
      badge.textContent = openSos;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }
}

function renderBanners() {
  const host = document.getElementById('topBanners');
  if (!host) return;
  const s = getState();
  const html = [];

  if (s.demoMode) {
    html.push(`<div class="banner banner-demo">
      <span>🧪 <strong>SIMULATED DATA — DEMO MODE</strong> (not real emergency traffic)</span>
      <button class="btn btn-sm btn-outline" id="btnBannerExitDemo" style="min-height:30px;padding:2px 10px;">Exit</button>
    </div>`);
  }

  if (!isEffectivelyOnline()) {
    html.push(`<div class="banner banner-offline">
      <span>📡 ${s.simulatedOffline ? 'Simulated Offline Signal Lost' : 'You are offline'} — ${s.offlineQueue.length} item(s) waiting to send. Geo-fencing &amp; place cards still work.</span>
      <button class="btn btn-sm btn-outline" id="btnBannerSync" style="min-height:30px;padding:2px 10px;">Retry</button>
    </div>`);
  }

  const loc = s.lastKnownLocation;
  const { insideRisk } = checkZones(loc.lat, loc.lng, s.zones);
  if (insideRisk.length > 0) {
    const z = insideRisk[0];
    html.push(`<div class="banner banner-danger">
      <span>⚠️ Inside Risk Zone: <strong>${escapeHtml(z.name)}</strong> (${z.riskLevel.toUpperCase()})</span>
      <a class="btn btn-sm btn-outline" href="tel:112" style="min-height:30px;padding:2px 10px;color:#B91C1C;">Call 112</a>
    </div>`);
  }

  const activeWeather = s.weatherAlerts.filter((a) => a.active && (a.cityId === s.activeCityId || !a.cityId));
  if (activeWeather.length > 0 && activeTab === 'home' && !activeSubView) {
    html.push(`<div class="banner banner-weather">
      <span>🌦️ <strong>${escapeHtml(activeWeather[0].title)}</strong> — ${escapeHtml(activeWeather[0].zoneName)}</span>
      <button class="btn btn-sm btn-outline" id="btnBannerAlerts" style="min-height:30px;padding:2px 10px;">View</button>
    </div>`);
  }

  host.innerHTML = html.join('');

  host.querySelector('#btnBannerExitDemo')?.addEventListener('click', () => {
    stopDemoSimulation(true);
    renderBanners();
    renderMain();
  });
  host.querySelector('#btnBannerSync')?.addEventListener('click', async () => {
    const res = await flushOfflineQueue();
    toast(isEffectivelyOnline() ? `Synced ${res.flushed} item(s).` : 'Still offline — queued safely.', isEffectivelyOnline() ? 'info' : 'warn');
    renderBanners();
    renderMain();
  });
  host.querySelector('#btnBannerAlerts')?.addEventListener('click', () => {
    activeSubView = 'alerts';
    renderMain();
  });
}

function getNavItemsForRole(role) {
  if (role === 'rescuer') {
    return [
      { id: 'control', label: 'Control Room', ico: '🚨', hasBadge: true },
      { id: 'explore', label: 'Mysuru', ico: '🏛️' },
      { id: 'map', label: 'Live Map', ico: '🗺️' },
      { id: 'more', label: 'Tools', ico: '☰' }
    ];
  }
  if (role === 'admin') {
    return [
      { id: 'admin', label: 'Admin', ico: '🛡️' },
      { id: 'control', label: 'Control', ico: '🚨', hasBadge: true },
      { id: 'explore', label: 'Mysuru', ico: '🏛️' },
      { id: 'map', label: 'Live Map', ico: '🗺️' },
      { id: 'more', label: 'Tools', ico: '☰' }
    ];
  }
  return [
    { id: 'home', label: 'SOS Home', ico: '🆘' },
    { id: 'explore', label: 'Mysuru', ico: '🏛️' },
    { id: 'map', label: 'Live Map', ico: '🗺️' },
    { id: 'trek', label: 'Trek', ico: '🥾' },
    { id: 'more', label: 'More', ico: '☰' }
  ];
}

function renderBottomNav() {
  const nav = document.getElementById('bottomNav');
  if (!nav) return;
  const role = getState().profile.role || 'tourist';
  const items = getNavItemsForRole(role);

  nav.innerHTML = items.map((it) => `
    <button type="button" class="nav-item ${activeTab === it.id && !activeSubView ? 'active' : ''}" data-tab="${it.id}">
      <span class="nav-ico">${it.ico}</span>
      <span>${it.label}</span>
      ${it.hasBadge ? `<span class="nav-badge hidden" data-nav-badge="${it.id}">0</span>` : ''}
    </button>
  `).join('');

  nav.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      activeSubView = null;
      renderBottomNav();
      renderBanners();
      renderMain();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });

  updateHeaderAndNavBadges();
}

function renderMain() {
  destroyAllMaps();
  exploreMapRef = null;
  activeRouteLayer = null;
  const main = document.getElementById('appMain');
  if (!main) return;

  if (activeSubView) {
    switch (activeSubView) {
      case 'profile': return renderProfileView(main);
      case 'buddies': return renderBuddiesView(main);
      case 'passport': return renderPassportView(main);
      case 'translate': return renderTranslateView(main);
      case 'alerts': return renderWeatherAlertsView(main);
      case 'demo': return renderDemoView(main);
    }
  }

  switch (activeTab) {
    case 'home': return renderTouristHome(main);
    case 'explore': return renderExploreMysuru(main);
    case 'map': return renderLiveMap(main);
    case 'trek': return renderTrekView(main);
    case 'control': return renderControlRoom(main);
    case 'admin': return renderAdminView(main);
    case 'more': return renderMoreHub(main);
    default: return renderTouristHome(main);
  }
}

/* ==================== 1. TOURIST HOME & SOS ==================== */
function renderTouristHome(main) {
  const s = getState();
  const loc = s.lastKnownLocation;
  const nearest = getCurrentNearestHelp();
  const mySos = s.sosAlerts.filter((a) => a.userId === s.profile.uid || a.isDemo);
  const latestSos = mySos[0] || null;
  const activeTrek = s.treks.find((t) => t.userId === s.profile.uid && (t.status === 'Active' || t.status === 'Overdue'));

  const sosTypes = [
    { id: 'Lost', ico: '🧭' },
    { id: 'Injured', ico: '🩹' },
    { id: 'Animal', ico: '🐒' },
    { id: 'Flood', ico: '🌊' },
    { id: 'Other', ico: '⚠️' }
  ];

  main.innerHTML = `
    <div class="card card-green" style="padding:12px 14px;">
      <div class="row-wrap" style="justify-content:space-between;">
        <div>
          <div class="bold text-green">Hello, ${escapeHtml(s.profile.name || 'Traveller')}</div>
          <div class="small muted">Pilot: ${escapeHtml(getActiveCity().displayName)} • GPS: ${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)} ${loc.isRealGps ? '' : '(pilot default)'}</div>
        </div>
        <button id="btnRefreshGpsHome" class="btn btn-sm btn-outline" type="button">📍 Update GPS</button>
      </div>
    </div>

    ${activeTrek ? `
      <div class="card ${activeTrek.status === 'Overdue' ? 'card-danger' : 'card-amber'}">
        <div class="row-wrap" style="justify-content:space-between;">
          <div>
            <span class="badge ${activeTrek.status === 'Overdue' ? 'badge-solid-red' : 'badge-amber'}">${activeTrek.status} Trek</span>
            <div class="bold mt-1">${escapeHtml(activeTrek.trailName)}</div>
            <div class="small">Expected return: ${new Date(activeTrek.expectedReturnAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • ${activeTrek.points.length} pts</div>
          </div>
          <button id="btnGoTrekHome" class="btn btn-sm btn-primary" type="button">Open Trek</button>
        </div>
      </div>
    ` : ''}

    <section class="card">
      <div class="card-header">
        <h2 class="card-title">YatraGuard Emergency SOS</h2>
        <span class="badge badge-red">Hold 3s</span>
      </div>

      <p class="small muted mb-2">
        Select emergency type, then <strong>press &amp; hold for 3 seconds</strong> to prevent false alarms.
      </p>

      <div class="sos-type-grid" id="sosTypeGrid">
        ${sosTypes.map((t) => `
          <button type="button" class="sos-type-btn ${selectedSosType === t.id ? 'selected' : ''}" data-type="${t.id}">
            <span style="font-size:1.3rem;">${t.ico}</span>
            <span>${t.id}</span>
          </button>
        `).join('')}
      </div>

      <div class="sos-stage">
        <div class="sos-ring-wrap">
          <svg class="sos-progress-svg" viewBox="0 0 196 196" aria-hidden="true">
            <circle class="sos-progress-track" cx="98" cy="98" r="90"></circle>
            <circle id="sosProgressBar" class="sos-progress-bar" cx="98" cy="98" r="90"></circle>
          </svg>
          <button id="sosHoldBtn" type="button" class="sos-button" aria-label="Hold 3 seconds to send YatraGuard SOS">
            <span class="sos-brand">YatraGuard</span>
            <span class="sos-main">SOS</span>
            <span id="sosHoldLabel" class="sos-sub">HOLD 3 SEC</span>
          </button>
        </div>
      </div>

      <div class="card card-amber mt-1 mb-2" style="padding:10px 12px;margin-bottom:10px;">
        <div class="small bold">⚠️ Important: App SOS does NOT automatically notify police or hospitals.</div>
        <div class="small">It logs your alert in the YatraGuard Control Room and prepares your nearest help centres. Always tap <strong>Call 112</strong> in a real emergency.</div>
      </div>

      <div class="grid-2">
        <a href="tel:112" class="btn btn-emergency btn-lg">📞 Call 112</a>
        <a id="btnQuickSms" href="${buildQuickSosSmsHref()}" class="btn btn-emergency-outline btn-lg">💬 Send by SMS</a>
      </div>
    </section>

    <!-- Nearest Help Centres based on ACTUAL current location -->
    <section class="card">
      <div class="card-header">
        <h3 class="card-title">Nearest Verified Help (Your Actual GPS)</h3>
        <span class="badge badge-green">Offline Ready</span>
      </div>
      ${renderNearestHelpPairHtml(nearest)}
    </section>

    ${latestSos ? `
      <section class="card ${latestSos.deliveryStatus === 'Delivered' ? 'card-green' : 'card-amber'}">
        <div class="card-header">
          <h3 class="card-title">Latest SOS Status</h3>
          <span class="badge ${latestSos.deliveryStatus === 'Delivered' ? 'badge-green' : 'badge-amber'}">
            ${latestSos.deliveryStatus === 'Delivered' ? '✓ Delivered' : '⏳ Waiting to send'}
          </span>
        </div>
        <div class="small">
          <strong>${escapeHtml(latestSos.type)}</strong> • ${new Date(latestSos.createdAt).toLocaleString()}
          ${latestSos.isDemo ? '<span class="badge badge-demo">SIMULATED</span>' : ''}
        </div>
        <div class="small muted mt-1">
          GPS: ${latestSos.lat.toFixed(5)}, ${latestSos.lng.toFixed(5)} (±${latestSos.accuracy ?? '?'} m) • Battery: ${latestSos.battery != null ? latestSos.battery + '%' : 'N/A'} • Control Room: <strong>${escapeHtml(latestSos.status)}</strong>
        </div>
        <div class="small mt-1">
          Nearest Police: <strong>${escapeHtml(latestSos.nearestPolice?.name || 'Not yet verified — Call 112')}</strong><br/>
          Nearest Hospital: <strong>${escapeHtml(latestSos.nearestHospital?.name || 'Call 112')}</strong>
        </div>
        <div class="row-wrap mt-2">
          <a href="${buildSosSmsHref(formatSosSmsMessage(latestSos), s.profile.trustedContacts?.[0]?.phone || '')}" class="btn btn-sm btn-emergency-outline">💬 SMS Alert</a>
          <a href="tel:112" class="btn btn-sm btn-emergency">📞 Call 112</a>
        </div>
      </section>
    ` : ''}

    <h3 class="section-heading">Quick Safety Tools</h3>
    <div class="quick-grid">
      <button type="button" class="quick-tile" data-jump-tab="explore">
        <span class="qt-ico">🏛️</span>
        <span><span class="qt-title">Explore Mysuru</span><span class="qt-sub">6 places, routes &amp; help</span></span>
      </button>
      <button type="button" class="quick-tile" data-jump-sub="passport">
        <span class="qt-ico">🪪</span>
        <span><span class="qt-title">Safety Passport</span><span class="qt-sub">Offline medical QR</span></span>
      </button>
      <button type="button" class="quick-tile" data-jump-sub="buddies">
        <span class="qt-ico">👥</span>
        <span><span class="qt-title">Yatra Buddies</span><span class="qt-sub">Group location code</span></span>
      </button>
      <button type="button" class="quick-tile" data-jump-sub="translate">
        <span class="qt-ico">🗣️</span>
        <span><span class="qt-title">Translate</span><span class="qt-sub">5 langs + offline cards</span></span>
      </button>
      <button type="button" class="quick-tile" data-jump-sub="demo">
        <span class="qt-ico">🧪</span>
        <span><span class="qt-title">Demo Mode</span><span class="qt-sub">Simulate SOS flow</span></span>
      </button>
      <button type="button" class="quick-tile" id="btnHomeOpenKiosk">
        <span class="qt-ico">🖥️</span>
        <span><span class="qt-title">Help Kiosk</span><span class="qt-sub">Large-button mode</span></span>
      </button>
    </div>
  `;

  // Bind type buttons
  main.querySelectorAll('#sosTypeGrid .sos-type-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedSosType = btn.dataset.type;
      main.querySelectorAll('#sosTypeGrid .sos-type-btn').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      const smsEl = main.querySelector('#btnQuickSms');
      if (smsEl) smsEl.href = buildQuickSosSmsHref();
    });
  });

  // 3-second Hold SOS logic
  setupSosHoldButton(main);

  main.querySelector('#btnRefreshGpsHome')?.addEventListener('click', requestOneShotGps);
  main.querySelector('#btnGoTrekHome')?.addEventListener('click', () => {
    activeTab = 'trek';
    renderBottomNav();
    renderMain();
  });
  main.querySelectorAll('[data-jump-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      activeTab = b.dataset.jumpTab;
      activeSubView = null;
      renderBottomNav();
      renderMain();
    });
  });
  main.querySelectorAll('[data-jump-sub]').forEach((b) => {
    b.addEventListener('click', () => {
      activeSubView = b.dataset.jumpSub;
      renderMain();
    });
  });
  main.querySelector('#btnHomeOpenKiosk')?.addEventListener('click', openHelpKiosk);
}

function renderNearestHelpPairHtml(nearest) {
  const pol = nearest.nearestPolice;
  const hosp = nearest.nearestHospital;
  return `
    <div class="place-help-box">
      <div class="row-wrap" style="justify-content:space-between;">
        <div>
          <div class="small bold text-green">🚓 Closest Police Station</div>
          <div class="bold">${escapeHtml(pol ? pol.name : 'Not yet verified — Call 112')}</div>
          <div class="small muted">${pol ? `${formatDistance(pol.distanceM)} ${pol.bearing.cardinal} • ${pol.phoneVerified ? escapeHtml(pol.phone) : 'Phone not yet verified'}` : 'Use national emergency 112'}</div>
        </div>
        <a href="${cleanTelHref(pol?.phoneVerified ? pol.phone : null)}" class="btn btn-sm ${pol?.phoneVerified ? 'btn-primary' : 'btn-emergency'}">
          📞 ${pol?.phoneVerified ? 'Call Police' : 'Call 112'}
        </a>
      </div>
    </div>
    <div class="place-help-box">
      <div class="row-wrap" style="justify-content:space-between;">
        <div>
          <div class="small bold text-green">🏥 Closest Hospital</div>
          <div class="bold">${escapeHtml(hosp ? hosp.name : 'Call 108 / 112')}</div>
          <div class="small muted">${hosp ? `${formatDistance(hosp.distanceM)} ${hosp.bearing.cardinal} • ${hosp.phoneVerified ? escapeHtml(hosp.phone) : 'Phone not yet verified'}` : 'National Ambulance 108'}</div>
        </div>
        <a href="${cleanTelHref(hosp?.phoneVerified ? hosp.phone : null)}" class="btn btn-sm ${hosp?.phoneVerified ? 'btn-primary' : 'btn-emergency'}">
          📞 ${hosp?.phoneVerified ? 'Call Hospital' : 'Call 112'}
        </a>
      </div>
    </div>
  `;
}

function formatSosSmsMessage(alert) {
  const mapUrl = osmLink(alert.lat, alert.lng);
  const gUrl = googleMapsDirUrl(alert.lat, alert.lng, 'driving');
  const pol = alert.nearestPolice ? `${alert.nearestPolice.name} (${alert.nearestPolice.phoneVerified ? alert.nearestPolice.phone : '112'})` : '112';
  const hosp = alert.nearestHospital ? `${alert.nearestHospital.name} (${alert.nearestHospital.phoneVerified ? alert.nearestHospital.phone : '108/112'})` : '108/112';
  return `YatraGuard SOS — ${alert.type}\nName: ${alert.userName}\nGPS: ${alert.lat.toFixed(5)}, ${alert.lng.toFixed(5)}\nAccuracy: ±${alert.accuracy ?? '?'}m | Battery: ${alert.battery != null ? alert.battery + '%' : 'N/A'}\nNearest Police: ${pol}\nNearest Hospital: ${hosp}\nMap: ${mapUrl}\nDirections: ${gUrl}`;
}

function buildQuickSosSmsHref() {
  const s = getState();
  const loc = s.lastKnownLocation;
  const nearest = getCurrentNearestHelp();
  const msg = formatSosSmsMessage({
    type: selectedSosType,
    userName: s.profile.name || 'YatraGuard Tourist',
    lat: loc.lat,
    lng: loc.lng,
    accuracy: loc.accuracy,
    battery: batteryLevel,
    nearestPolice: nearest.nearestPolice,
    nearestHospital: nearest.nearestHospital
  });
  return buildSosSmsHref(msg, s.profile.trustedContacts?.[0]?.phone || '');
}

function setupSosHoldButton(container) {
  const btn = container.querySelector('#sosHoldBtn');
  const bar = container.querySelector('#sosProgressBar');
  const lbl = container.querySelector('#sosHoldLabel');
  if (!btn || !bar || !lbl) return;

  const CIRC = 565.48;
  const HOLD_MS = 3000;
  let rafId = null;
  let startTs = 0;
  let triggered = false;

  const cancel = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    btn.classList.remove('holding');
    bar.style.strokeDashoffset = CIRC;
    if (!triggered) lbl.textContent = 'HOLD 3 SEC';
  };

  const tick = (now) => {
    const elapsed = now - startTs;
    const pct = Math.min(1, elapsed / HOLD_MS);
    bar.style.strokeDashoffset = CIRC * (1 - pct);
    const rem = Math.max(0, (HOLD_MS - elapsed) / 1000).toFixed(1);
    lbl.textContent = `HOLD ${rem}s`;
    if (pct >= 1) {
      triggered = true;
      btn.classList.remove('holding');
      triggerSosFlow(false);
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  const start = (e) => {
    e.preventDefault();
    triggered = false;
    startTs = performance.now();
    btn.classList.add('holding');
    rafId = requestAnimationFrame(tick);
  };

  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', cancel);
  btn.addEventListener('pointerleave', cancel);
  btn.addEventListener('pointercancel', cancel);
}

async function triggerSosFlow(isDemo = false) {
  playSosConfirm();
  const s = getState();
  const loc = s.lastKnownLocation;
  const nearest = findNearestHelp(loc.lat, loc.lng, getHelpCentres());

  const alert = await createSosAlert({
    type: selectedSosType,
    lat: loc.lat,
    lng: loc.lng,
    accuracy: loc.accuracy,
    battery: batteryLevel,
    nearestPolice: nearest.nearestPolice,
    nearestHospital: nearest.nearestHospital,
    isDemo
  });

  const statusText = alert.deliveryStatus === 'Delivered'
    ? 'SOS Delivered to YatraGuard Control Room.'
    : 'No signal — SOS queued ("Waiting to send"). Will auto-sync when online.';
  toast(statusText, alert.deliveryStatus === 'Delivered' ? 'error' : 'warn');

  const smsHref = buildSosSmsHref(formatSosSmsMessage(alert), s.profile.trustedContacts?.[0]?.phone || '');

  openModal(`
    <h2 class="text-red" style="margin-top:0;">🚨 YatraGuard SOS Logged</h2>
    <div class="badge ${alert.deliveryStatus === 'Delivered' ? 'badge-green' : 'badge-amber'} mb-2">
      ${alert.deliveryStatus === 'Delivered' ? '✓ Delivered to Control Room' : '⏳ Waiting to send (Offline Queue)'}
    </div>
    <p class="small"><strong>Note:</strong> YatraGuard SOS does <u>not</u> contact police or hospitals automatically. Please call <strong>112</strong> now if you are in danger.</p>
    <div class="place-help-box mb-2">
      <div class="small"><strong>Type:</strong> ${escapeHtml(alert.type)}</div>
      <div class="small"><strong>Coordinates:</strong> ${alert.lat.toFixed(5)}, ${alert.lng.toFixed(5)} (±${alert.accuracy ?? '?'} m)</div>
      <div class="small"><strong>Battery:</strong> ${alert.battery != null ? alert.battery + '%' : 'Not available'}</div>
      <div class="small"><strong>Nearest Police (from your GPS):</strong> ${escapeHtml(alert.nearestPolice?.name || 'Not yet verified — Call 112')}</div>
      <div class="small"><strong>Nearest Hospital (from your GPS):</strong> ${escapeHtml(alert.nearestHospital?.name || 'Call 108 / 112')}</div>
    </div>
    <div class="stack-sm">
      <a href="tel:112" class="btn btn-emergency btn-lg btn-block">📞 Call 112 Now</a>
      <a href="${smsHref}" class="btn btn-emergency-outline btn-block">💬 Send by SMS (Pre-filled)</a>
      <button id="btnCloseSosModal" type="button" class="btn btn-outline btn-block">Done</button>
    </div>
  `);

  document.getElementById('btnCloseSosModal')?.addEventListener('click', () => {
    closeModal();
    renderMain();
  });
}

function requestOneShotGps() {
  if (!('geolocation' in navigator)) {
    toast('GPS not supported in this browser.', 'warn');
    return;
  }
  toast('Updating live GPS location…');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      handleLocationUpdate(pos.coords.latitude, pos.coords.longitude, Math.round(pos.coords.accuracy || 15), true, false);
      toast(`GPS updated (±${Math.round(pos.coords.accuracy || 15)} m)`);
      renderMain();
    },
    () => toast('Could not get GPS fix — using Mysuru pilot default.', 'warn'),
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

/* ==================== 2. EXPLORE MYSURU + OSRM ROUTING ==================== */
function renderExploreMysuru(main) {
  const s = getState();
  const places = getCityPlaces(s.activeCityId);
  const loc = s.lastKnownLocation;
  const activeCity = getActiveCity();

  main.innerHTML = `
    <div class="section-heading">
      <span>🏛️ Explore ${escapeHtml(activeCity.name)}</span>
      <select id="citySwitcher" class="btn btn-sm btn-outline" style="min-height:36px;">
        ${s.cities.map((c) => `<option value="${c.id}" ${c.id === s.activeCityId ? 'selected' : ''}>${escapeHtml(c.displayName)} (${c.status})</option>`).join('')}
      </select>
    </div>

    <div class="map-wrap mb-2">
      <div id="exploreMap" class="leaflet-map-box"></div>
      <a href="tel:112" class="btn btn-sm btn-emergency map-overlay-sos">📞 Call 112</a>
    </div>

    <div class="card card-green" style="padding:12px;">
      <div class="row-wrap" style="justify-content:space-between;">
        <div class="row-wrap">
          <span class="small bold">Travel mode:</span>
          <button type="button" class="pill-tab ${exploreRouteMode === 'walking' ? 'active' : ''}" id="modeWalkBtn">🚶 Walking</button>
          <button type="button" class="pill-tab ${exploreRouteMode === 'driving' ? 'active' : ''}" id="modeDriveBtn">🚗 Driving</button>
        </div>
        <button type="button" class="btn btn-sm btn-outline" id="btnExploreGps">📍 My GPS</button>
      </div>
      <div id="exploreRouteBanner">${renderRouteSummaryHtml()}</div>
    </div>

    <p class="small muted mb-2">
      Cached offline (${places.length} verified place${places.length === 1 ? '' : 's'} in ${escapeHtml(activeCity.name)}).
      Live route drawing uses OpenStreetMap OSRM when online.
    </p>

    <div id="explorePlaceList">
      ${places.length === 0 ? `
        <div class="card text-center">
          <div style="font-size:2rem;">🗺️</div>
          <div class="bold mt-1">No verified places added for ${escapeHtml(activeCity.displayName)} yet.</div>
          <p class="small muted">Mysuru is the active pilot city. Admins can add verified places &amp; zones for new cities in the Admin tab.</p>
        </div>
      ` : places.map((p) => renderPlaceCardHtml(p, loc)).join('')}
    </div>
  `;

  // Initialize Leaflet Map
  const center = places.length ? [places[0].lat, places[0].lng] : [activeCity.center.lat, activeCity.center.lng];
  const map = createMap('exploreMap', center, 12);
  exploreMapRef = map;

  if (map && window.L) {
    renderZonesOnMap(map, s.zones.filter((z) => (z.cityId || 'mysuru') === s.activeCityId));
    window.L.marker([loc.lat, loc.lng], { icon: makeUserIcon() }).addTo(map)
      .bindPopup(`<strong>Your Location</strong><br>${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`);

    for (const p of places) {
      window.L.marker([p.lat, p.lng], { icon: makeEmojiIcon('🏛️', '#1B4332') }).addTo(map)
        .bindPopup(`<strong>${escapeHtml(p.name)}</strong><br>${escapeHtml(p.category)}<br><small>${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}</small>`);
    }

    if (activeRouteResult) {
      activeRouteLayer = drawRoutePolyline(map, activeRouteResult, activeRouteLayer);
    }
  }

  // City switcher
  main.querySelector('#citySwitcher')?.addEventListener('change', (e) => {
    s.activeCityId = e.target.value;
    activeRouteResult = null;
    saveState();
    renderMain();
  });

  main.querySelector('#modeWalkBtn')?.addEventListener('click', () => {
    exploreRouteMode = 'walking';
    renderMain();
  });
  main.querySelector('#modeDriveBtn')?.addEventListener('click', () => {
    exploreRouteMode = 'driving';
    renderMain();
  });
  main.querySelector('#btnExploreGps')?.addEventListener('click', requestOneShotGps);

  // Place card actions
  main.querySelectorAll('[data-route-place]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = places.find((x) => x.id === btn.dataset.routePlace);
      if (!p) return;
      selectedPlaceId = p.id;
      await runExploreRoute(p.lat, p.lng, p.name);
    });
  });

  main.querySelectorAll('[data-route-police]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = places.find((x) => x.id === btn.dataset.routePolice);
      if (!p?.police?.lat) return;
      await runExploreRoute(p.police.lat, p.police.lng, p.police.name);
    });
  });

  main.querySelectorAll('[data-route-hosp]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = places.find((x) => x.id === btn.dataset.routeHosp);
      if (!p?.hospital?.lat) return;
      await runExploreRoute(p.hospital.lat, p.hospital.lng, p.hospital.name);
    });
  });
}

function renderPlaceCardHtml(p, loc) {
  const distM = distanceMeters(loc.lat, loc.lng, p.lat, p.lng);
  const bearing = compassBearing(loc.lat, loc.lng, p.lat, p.lng);
  const pol = p.police || {};
  const hosp = p.hospital || {};
  const gUrl = googleMapsDirUrl(p.lat, p.lng, exploreRouteMode, loc.lat, loc.lng);

  return `
    <article class="place-card ${selectedPlaceId === p.id ? 'selected' : ''}">
      <div class="row-wrap" style="justify-content:space-between;align-items:flex-start;">
        <div>
          <span class="badge badge-green">${escapeHtml(p.category || 'Place')}</span>
          <h3 style="margin:6px 0 2px;font-size:1.12rem;color:#1B4332;">${escapeHtml(p.name)}</h3>
          <div class="small muted mono">${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}</div>
        </div>
        <div class="text-center" style="min-width:74px;">
          <div class="bold text-green">${formatDistance(distM)}</div>
          <div class="small muted">${bearing.cardinal} (${bearing.deg}°)</div>
        </div>
      </div>

      <p class="small mt-1 mb-1">${escapeHtml(p.description || '')}</p>

      ${p.safetyTips?.length ? `
        <div class="small mt-1">
          <strong>Safety tips:</strong>
          <ul style="margin:4px 0 6px 18px;padding:0;">
            ${p.safetyTips.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}
          </ul>
        </div>
      ` : ''}

      <div class="place-help-box">
        <div class="row-wrap" style="justify-content:space-between;">
          <div>
            <div class="small bold">🚓 Police: ${escapeHtml(pol.name || 'Not yet verified — Call 112')}</div>
            <div class="small muted">
              ${pol.verified && pol.lat != null ? `${formatDistance(distanceMeters(loc.lat, loc.lng, pol.lat, pol.lng))} away • ` : ''}
              ${pol.phoneVerified ? escapeHtml(pol.phone) : 'Phone not yet verified — use Call 112'}
            </div>
          </div>
          <div class="row-wrap">
            ${pol.verified && pol.lat != null ? `<button type="button" class="btn btn-sm btn-outline" data-route-police="${p.id}">Route to police</button>` : ''}
            <a href="${cleanTelHref(pol.phoneVerified ? pol.phone : null)}" class="btn btn-sm ${pol.phoneVerified ? 'btn-primary' : 'btn-emergency'}">
              📞 ${pol.phoneVerified ? 'Call' : 'Call 112'}
            </a>
          </div>
        </div>
      </div>

      <div class="place-help-box">
        <div class="row-wrap" style="justify-content:space-between;">
          <div>
            <div class="small bold">🏥 Hospital: ${escapeHtml(hosp.name || 'Not yet verified — Call 112')}</div>
            <div class="small muted">
              ${hosp.verified && hosp.lat != null ? `${formatDistance(distanceMeters(loc.lat, loc.lng, hosp.lat, hosp.lng))} away • ` : ''}
              ${hosp.phoneVerified ? escapeHtml(hosp.phone) : 'Phone not yet verified — use Call 112'}
            </div>
          </div>
          <div class="row-wrap">
            ${hosp.verified && hosp.lat != null ? `<button type="button" class="btn btn-sm btn-outline" data-route-hosp="${p.id}">Route to hospital</button>` : ''}
            <a href="${cleanTelHref(hosp.phoneVerified ? hosp.phone : null)}" class="btn btn-sm ${hosp.phoneVerified ? 'btn-primary' : 'btn-emergency'}">
              📞 ${hosp.phoneVerified ? 'Call' : 'Call 112'}
            </a>
          </div>
        </div>
      </div>

      <div class="grid-2 mt-2">
        <button type="button" class="btn btn-primary" data-route-place="${p.id}">🧭 Take me there</button>
        <a href="${gUrl}" target="_blank" rel="noopener" class="btn btn-outline">↗ Open in Google Maps</a>
      </div>
    </article>
  `;
}

async function runExploreRoute(destLat, destLng, label) {
  const s = getState();
  const loc = s.lastKnownLocation;
  activeRouteTargetLabel = label;
  toast(`Calculating ${exploreRouteMode} route to ${label}…`);

  const res = await fetchOsrmRoute(loc.lat, loc.lng, destLat, destLng, exploreRouteMode, !isEffectivelyOnline());
  activeRouteResult = res;

  const banner = document.getElementById('exploreRouteBanner');
  if (banner) banner.innerHTML = renderRouteSummaryHtml();
  if (exploreMapRef) {
    activeRouteLayer = drawRoutePolyline(exploreMapRef, res, activeRouteLayer);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function renderRouteSummaryHtml() {
  if (!activeRouteResult) return '';
  const r = activeRouteResult;
  const gUrl = googleMapsDirUrl(r.dest.lat, r.dest.lng, r.mode);
  if (r.offline) {
    return `
      <div class="route-summary offline-fallback">
        <div class="bold">⚠️ Live routing needs internet.</div>
        <div class="small">To <strong>${escapeHtml(activeRouteTargetLabel)}</strong>: ${formatDistance(r.distanceM)} straight line • Direction <strong>${r.bearing.cardinal} (${r.bearing.deg}°)</strong></div>
        <div class="small mono">Coords: ${r.dest.lat.toFixed(5)}, ${r.dest.lng.toFixed(5)}</div>
      </div>
    `;
  }
  return `
    <div class="route-summary">
      <div class="row-wrap" style="justify-content:space-between;">
        <div>
          <div class="bold">Route (${r.mode === 'driving' ? 'Driving' : 'Walking'}): ${escapeHtml(activeRouteTargetLabel)}</div>
          <div class="small">${formatDistance(r.distanceM)} • Est. <strong>${formatDuration(r.durationS)}</strong></div>
        </div>
        <a href="${gUrl}" target="_blank" rel="noopener" class="btn btn-sm btn-secondary">Google Maps</a>
      </div>
    </div>
  `;
}

/* ==================== 3. LIVE MAP TAB ==================== */
function renderLiveMap(main) {
  const s = getState();
  const loc = s.lastKnownLocation;
  const nearest = getCurrentNearestHelp();

  main.innerHTML = `
    <div class="section-heading">
      <span>🗺️ Live Safety Map</span>
      <button id="btnLiveMapGps" class="btn btn-sm btn-outline" type="button">📍 Re-center GPS</button>
    </div>

    <div class="map-wrap mb-2">
      <div id="liveSafetyMap" class="leaflet-map-box tall"></div>
      <a href="tel:112" class="btn btn-emergency map-overlay-sos">📞 Call 112</a>
      <div class="map-overlay-bottom">
        <button id="btnReportLocationPin" type="button" class="btn btn-primary">📌 Report my location</button>
      </div>
    </div>

    <div class="map-legend mb-2">
      <span><span class="legend-dot" style="background:#1D4ED8;"></span>You</span>
      <span><span class="legend-dot" style="background:#2D6A4F;"></span>Safe Zone (Sample)</span>
      <span><span class="legend-dot" style="background:#D97706;"></span>Moderate Risk</span>
      <span><span class="legend-dot" style="background:#D62828;"></span>High Risk / SOS</span>
      <span><span class="legend-dot" style="background:#1B4332;"></span>Police / Hospital</span>
    </div>

    <div class="card card-green">
      <div class="row-wrap" style="justify-content:space-between;">
        <div>
          <div class="small bold text-green">Your Live Coordinates</div>
          <div class="mono bold">${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)} (±${loc.accuracy ?? '?'} m)</div>
        </div>
        <span class="badge badge-green">Offline Geo-Fence Active</span>
      </div>
      <p class="small muted mt-1 mb-1">
        “Report my location” drops a pin straight to the YatraGuard Control Room with your phone number so rescuers can call back.
      </p>
    </div>

    <h3 class="section-heading">Nearest Real Help Centres</h3>
    ${nearest.allSorted.map((c) => `
      <div class="card" style="padding:12px;">
        <div class="row-wrap" style="justify-content:space-between;">
          <div>
            <span class="badge ${c.type === 'police' ? 'badge-green' : 'badge-amber'}">${c.type === 'police' ? '🚓 Police' : '🏥 Hospital'}</span>
            <div class="bold mt-1">${escapeHtml(c.name)}</div>
            <div class="small muted">${formatDistance(c.distanceM)} ${c.bearing.cardinal} • ${c.phoneVerified ? escapeHtml(c.phone) : 'Phone not yet verified — Call 112'}</div>
          </div>
          <div class="row-wrap">
            <a href="${googleMapsDirUrl(c.lat, c.lng, 'driving', loc.lat, loc.lng)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline">Route</a>
            <a href="${cleanTelHref(c.phoneVerified ? c.phone : null)}" class="btn btn-sm ${c.phoneVerified ? 'btn-primary' : 'btn-emergency'}">
              📞 ${c.phoneVerified ? 'Call' : '112'}
            </a>
          </div>
        </div>
      </div>
    `).join('')}
  `;

  const map = createMap('liveSafetyMap', [loc.lat, loc.lng], 13);
  if (map && window.L) {
    renderZonesOnMap(map, s.zones);
    window.L.circle([loc.lat, loc.lng], { radius: Math.max(25, loc.accuracy || 25), color: '#1D4ED8', fillOpacity: 0.12, weight: 1 }).addTo(map);
    window.L.marker([loc.lat, loc.lng], { icon: makeUserIcon() }).addTo(map)
      .bindPopup(`<strong>You are here</strong><br>${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`);

    for (const c of nearest.allSorted) {
      window.L.marker([c.lat, c.lng], { icon: makeEmojiIcon(c.type === 'police' ? '🚓' : '🏥', c.type === 'police' ? '#1B4332' : '#0369A1') })
        .addTo(map)
        .bindPopup(`<strong>${escapeHtml(c.name)}</strong><br>${formatDistance(c.distanceM)} away<br>${c.phoneVerified ? escapeHtml(c.phone) : 'Phone not verified — Call 112'}`);
    }

    for (const a of s.sosAlerts.filter((x) => x.status !== 'Resolved')) {
      window.L.marker([a.lat, a.lng], { icon: makeSosIcon() }).addTo(map)
        .bindPopup(`<strong>SOS: ${escapeHtml(a.type)}</strong><br>${escapeHtml(a.userName)}`);
    }
  }

  main.querySelector('#btnLiveMapGps')?.addEventListener('click', requestOneShotGps);
  main.querySelector('#btnReportLocationPin')?.addEventListener('click', async () => {
    const rec = await createLocationReport({
      lat: loc.lat,
      lng: loc.lng,
      accuracy: loc.accuracy,
      note: 'Tourist check-in pin reported from Live Map'
    });
    toast(rec.deliveryStatus === 'Delivered'
      ? 'Location pin sent to YatraGuard Control Room!'
      : 'Offline — location pin queued ("Waiting to send").', rec.deliveryStatus === 'Delivered' ? 'info' : 'warn');
  });
}

/* ==================== 4. START TREK & ROUTE TRACKER ==================== */
function renderTrekView(main) {
  const s = getState();
  const activeTrek = s.treks.find((t) => t.userId === s.profile.uid && (t.status === 'Active' || t.status === 'Overdue'));
  const cityTrails = s.trails.filter((t) => (t.cityId || 'mysuru') === s.activeCityId);
  const loc = s.lastKnownLocation;

  const defaultReturn = new Date(Date.now() + 2 * 3600 * 1000);
  const hh = String(defaultReturn.getHours()).padStart(2, '0');
  const mm = String(defaultReturn.getMinutes()).padStart(2, '0');

  main.innerHTML = `
    <div class="section-heading">
      <span>🥾 Start Trek / Route Tracking</span>
      <span class="badge ${s.offlineQueue.length ? 'badge-amber' : 'badge-green'}">Queue: ${s.offlineQueue.length}</span>
    </div>

    ${activeTrek ? `
      <div class="card ${activeTrek.status === 'Overdue' ? 'card-danger' : 'card-green'}">
        <div class="card-header">
          <h3 class="card-title">${escapeHtml(activeTrek.trailName)}</h3>
          <span class="badge ${activeTrek.status === 'Overdue' ? 'badge-solid-red' : 'badge-green'}">${activeTrek.status}</span>
        </div>
        <div class="small mb-2">
          Started: ${new Date(activeTrek.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} •
          Expected return: <strong>${new Date(activeTrek.expectedReturnAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong> •
          Points recorded: <strong>${activeTrek.points.length}</strong>
        </div>
        <div class="map-wrap mb-2">
          <div id="trekMap" class="leaflet-map-box"></div>
        </div>
        <div class="grid-2">
          <button id="btnRecordPointNow" type="button" class="btn btn-secondary">📍 Log Point Now</button>
          <button id="btnEndTrek" type="button" class="btn btn-primary">✓ End Trek Safely</button>
        </div>
      </div>
    ` : `
      <div class="card">
        <h3 class="card-title mb-1">Choose a Mysuru Trail / Route</h3>
        <form id="startTrekForm">
          <div class="field">
            <label for="trekTrailSelect">Trail / Walking Route</label>
            <select id="trekTrailSelect">
              ${(cityTrails.length ? cityTrails : s.trails).map((t) =>
                `<option value="${t.id}">${escapeHtml(t.name)} (${t.distanceKm} km • ${t.difficulty})</option>`
              ).join('')}
              <option value="custom">Custom Mysuru Route</option>
            </select>
          </div>
          <div class="field">
            <label for="trekReturnTime">Expected Return Time</label>
            <input id="trekReturnTime" type="time" value="${hh}:${mm}" required />
            <div class="help-text">If overdue past this time, YatraGuard raises an alert in the Control Room even if your phone is offline.</div>
          </div>
          <button type="submit" class="btn btn-primary btn-block btn-lg">▶ Start Trek &amp; Record Path</button>
        </form>
      </div>

      <div class="map-wrap mb-2">
        <div id="trekMap" class="leaflet-map-box compact"></div>
      </div>
    `}

    <h3 class="section-heading">Available Routes (${escapeHtml(getActiveCity().name)})</h3>
    ${(cityTrails.length ? cityTrails : s.trails).map((t) => `
      <div class="card" style="padding:12px;">
        <div class="row-wrap" style="justify-content:space-between;">
          <div>
            <div class="bold text-green">${escapeHtml(t.name)}</div>
            <div class="small muted">${t.distanceKm} km • ${t.difficulty} • ~${t.estMinutes} min</div>
            <div class="small mt-1">${escapeHtml(t.notes)}</div>
          </div>
        </div>
      </div>
    `).join('')}
  `;

  const mapCenter = activeTrek?.points?.length
    ? [activeTrek.points[activeTrek.points.length - 1].lat, activeTrek.points[activeTrek.points.length - 1].lng]
    : [loc.lat, loc.lng];
  const map = createMap('trekMap', mapCenter, 13);
  if (map && window.L) {
    renderZonesOnMap(map, s.zones);
    if (activeTrek && activeTrek.points.length > 0) {
      const latlngs = activeTrek.points.map((pt) => [pt.lat, pt.lng]);
      const line = window.L.polyline(latlngs, { color: '#1B4332', weight: 5 }).addTo(map);
      window.L.marker(latlngs[0], { icon: makeEmojiIcon('🚩', '#2D6A4F') }).addTo(map).bindPopup('Start');
      window.L.marker(latlngs[latlngs.length - 1], { icon: makeUserIcon() }).addTo(map).bindPopup('Current');
      if (latlngs.length > 1) map.fitBounds(line.getBounds(), { padding: [30, 30] });
    } else {
      window.L.marker([loc.lat, loc.lng], { icon: makeUserIcon() }).addTo(map).bindPopup('Your position');
    }
  }

  main.querySelector('#startTrekForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const trailId = document.getElementById('trekTrailSelect').value;
    const tObj = s.trails.find((x) => x.id === trailId);
    const timeVal = document.getElementById('trekReturnTime').value;
    const [h, m] = timeVal.split(':').map(Number);
    const exp = new Date();
    exp.setHours(h, m, 0, 0);
    if (exp.getTime() <= Date.now()) exp.setDate(exp.getDate() + 1);

    await startTrek({
      trailId,
      trailName: tObj ? tObj.name : 'Custom Mysuru Route',
      expectedReturnAt: exp.getTime(),
      lat: tObj ? tObj.start.lat : loc.lat,
      lng: tObj ? tObj.start.lng : loc.lng
    });
    toast('Trek started! Recording path & monitoring geo-fences.');
    renderMain();
  });

  main.querySelector('#btnRecordPointNow')?.addEventListener('click', async () => {
    if (!activeTrek) return;
    await addTrekPoint(activeTrek.id, loc.lat, loc.lng);
    toast('Location point recorded.');
    renderMain();
  });

  main.querySelector('#btnEndTrek')?.addEventListener('click', async () => {
    if (!activeTrek) return;
    await endTrek(activeTrek.id);
    toast('Trek completed safely!');
    renderMain();
  });
}

/* ==================== 5. MORE / TOOLS HUB ==================== */
function renderMoreHub(main) {
  const s = getState();
  main.innerHTML = `
    <div class="section-heading">
      <span>YatraGuard Tools</span>
      <span class="badge badge-green">${escapeHtml(s.profile.role.toUpperCase())}</span>
    </div>

    <div class="quick-grid mb-2">
      <button type="button" class="quick-tile" data-sub="profile">
        <span class="qt-ico">👤</span>
        <span><span class="qt-title">My Profile</span><span class="qt-sub">Blood group &amp; contacts</span></span>
      </button>
      <button type="button" class="quick-tile" data-sub="buddies">
        <span class="qt-ico">👥</span>
        <span><span class="qt-title">Yatra Buddies</span><span class="qt-sub">Group code &amp; times</span></span>
      </button>
      <button type="button" class="quick-tile" data-sub="passport">
        <span class="qt-ico">🪪</span>
        <span><span class="qt-title">Safety Passport</span><span class="qt-sub">Offline QR code</span></span>
      </button>
      <button type="button" class="quick-tile" data-sub="translate">
        <span class="qt-ico">🗣️</span>
        <span><span class="qt-title">Translate</span><span class="qt-sub">5 langs + Gemini</span></span>
      </button>
      <button type="button" class="quick-tile" data-sub="alerts">
        <span class="qt-ico">🌦️</span>
        <span><span class="qt-title">Weather Alerts</span><span class="qt-sub">${s.weatherAlerts.filter((a) => a.active).length} active</span></span>
      </button>
      <button type="button" class="quick-tile" data-sub="demo">
        <span class="qt-ico">🧪</span>
        <span><span class="qt-title">Demo Mode</span><span class="qt-sub">Simulated SOS walk</span></span>
      </button>
      <button type="button" class="quick-tile" id="btnMoreKiosk">
        <span class="qt-ico">🖥️</span>
        <span><span class="qt-title">Help Kiosk</span><span class="qt-sub">Trailhead tablet mode</span></span>
      </button>
      <button type="button" class="quick-tile" id="btnMoreControl">
        <span class="qt-ico">🚨</span>
        <span><span class="qt-title">Control Room</span><span class="qt-sub">Rescuer dashboard</span></span>
      </button>
    </div>

    <div class="card">
      <h3 class="card-title mb-1">Switch Role / Account</h3>
      <div class="role-grid">
        <button type="button" class="role-chip ${s.profile.role === 'tourist' ? 'selected' : ''}" data-switch-role="tourist">
          <span class="role-ico">🧳</span><span>Tourist</span>
        </button>
        <button type="button" class="role-chip ${s.profile.role === 'rescuer' ? 'selected' : ''}" data-switch-role="rescuer">
          <span class="role-ico">🚨</span><span>Rescuer</span>
        </button>
        <button type="button" class="role-chip ${s.profile.role === 'admin' ? 'selected' : ''}" data-switch-role="admin">
          <span class="role-ico">🛡️</span><span>Admin</span>
        </button>
      </div>
      <div class="grid-2 mt-1">
        <button id="btnMoreSettings" type="button" class="btn btn-outline">⚙ Settings &amp; Keys</button>
        <button id="btnSignOut" type="button" class="btn btn-outline">Sign Out</button>
      </div>
    </div>
  `;

  main.querySelectorAll('[data-sub]').forEach((b) => {
    b.addEventListener('click', () => {
      activeSubView = b.dataset.sub;
      renderMain();
    });
  });
  main.querySelector('#btnMoreKiosk')?.addEventListener('click', openHelpKiosk);
  main.querySelector('#btnMoreControl')?.addEventListener('click', () => {
    activeTab = 'control';
    activeSubView = null;
    renderBottomNav();
    renderMain();
  });
  main.querySelectorAll('[data-switch-role]').forEach((b) => {
    b.addEventListener('click', async () => {
      const r = b.dataset.switchRole;
      await saveProfile({ role: r });
      activeTab = r === 'admin' ? 'admin' : r === 'rescuer' ? 'control' : 'home';
      activeSubView = null;
      renderBottomNav();
      renderMain();
      toast(`Switched to ${r} role`);
    });
  });
  main.querySelector('#btnMoreSettings')?.addEventListener('click', openSettingsModal);
  main.querySelector('#btnSignOut')?.addEventListener('click', async () => {
    await fbSignOut();
    getState().currentUser = null;
    saveState();
    showAuthScreen();
  });
}

function subViewHeader(title) {
  return `<div class="section-heading">
    <button type="button" class="btn btn-sm btn-outline" id="btnSubBack">← Back</button>
    <span>${title}</span>
    <span></span>
  </div>`;
}

function bindSubBack(main) {
  main.querySelector('#btnSubBack')?.addEventListener('click', () => {
    activeSubView = null;
    renderMain();
  });
}

/* ==================== SUBVIEW: PROFILE ==================== */
function renderProfileView(main) {
  const p = getState().profile;
  const contacts = [0, 1, 2].map((i) => p.trustedContacts?.[i] || { name: '', phone: '', relation: '' });

  main.innerHTML = `
    ${subViewHeader('My Safety Profile')}
    <form id="profileForm" class="card">
      <div class="field"><label>Full Name</label><input id="profName" value="${escapeHtml(p.name)}" required /></div>
      <div class="field"><label>Phone Number</label><input id="profPhone" type="tel" value="${escapeHtml(p.phone)}" placeholder="+91 98765 43210" /></div>
      <div class="field">
        <label>Blood Group</label>
        <select id="profBlood">
          ${['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => `<option ${p.bloodGroup === bg ? 'selected' : ''}>${bg}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>Medical Notes / Allergies</label><textarea id="profMed" placeholder="e.g. Asthma inhaler, penicillin allergy…">${escapeHtml(p.medicalNotes)}</textarea></div>

      <h3 class="card-title mt-2 mb-1">Trusted Contacts (Up to 3)</h3>
      <p class="small muted mb-2">Only you, these trusted contacts, and authorised YatraGuard rescuers can see your location.</p>
      ${contacts.map((c, idx) => `
        <div class="place-help-box mb-1">
          <div class="small bold mb-1">Contact ${idx + 1}</div>
          <div class="grid-2">
            <input class="field-c-name" data-idx="${idx}" placeholder="Name" value="${escapeHtml(c.name)}" style="padding:8px;border:1px solid var(--border);border-radius:8px;" />
            <input class="field-c-phone" data-idx="${idx}" type="tel" placeholder="+91..." value="${escapeHtml(c.phone)}" style="padding:8px;border:1px solid var(--border);border-radius:8px;" />
          </div>
        </div>
      `).join('')}

      <button type="submit" class="btn btn-primary btn-block btn-lg mt-2">Save Profile</button>
    </form>
  `;
  bindSubBack(main);

  main.querySelector('#profileForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const trustedContacts = [0, 1, 2].map((idx) => ({
      name: main.querySelector(`.field-c-name[data-idx="${idx}"]`).value.trim(),
      phone: main.querySelector(`.field-c-phone[data-idx="${idx}"]`).value.trim(),
      relation: contacts[idx].relation || 'Trusted Contact'
    }));
    await saveProfile({
      name: document.getElementById('profName').value.trim(),
      phone: document.getElementById('profPhone').value.trim(),
      bloodGroup: document.getElementById('profBlood').value,
      medicalNotes: document.getElementById('profMed').value.trim(),
      trustedContacts
    });
    toast('Profile saved offline & synced!');
  });
}

/* ==================== SUBVIEW: YATRA BUDDIES ==================== */
function renderBuddiesView(main) {
  const s = getState();
  const loc = s.lastKnownLocation;

  main.innerHTML = `
    ${subViewHeader('👥 Yatra Buddies')}
    <div class="card">
      <h3 class="card-title mb-1">Create or Join a Group by Code</h3>
      <form id="buddyJoinForm" class="stack-sm">
        <input id="buddyCodeInput" type="text" placeholder="Enter code (e.g. MYS-4821)" style="min-height:44px;padding:10px;border:2px solid var(--border);border-radius:10px;text-transform:uppercase;" required />
        <input id="buddyNameInput" type="text" placeholder="Optional group name (for new group)" style="min-height:44px;padding:10px;border:2px solid var(--border);border-radius:10px;" />
        <div class="grid-2">
          <button type="submit" class="btn btn-primary">Join / Create</button>
          <button type="button" id="btnShareBuddyLoc" class="btn btn-secondary">📍 Update My Pin</button>
        </div>
      </form>
    </div>

    ${s.buddies.map((g) => `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${escapeHtml(g.name)}</h3>
          <span class="badge badge-green mono">${escapeHtml(g.code)}</span>
        </div>
        ${g.isSample ? '<div class="badge badge-demo mb-1">SAMPLE GROUP DATA</div>' : ''}
        ${Object.values(g.members || {}).map((m) => `
          <div class="place-help-box">
            <div class="row-wrap" style="justify-content:space-between;">
              <div>
                <div class="bold">${escapeHtml(m.name)}</div>
                <div class="small muted">${escapeHtml(m.status)} • ${timeAgo(m.updatedAt)}</div>
                <div class="small mono">${m.lat?.toFixed(4)}, ${m.lng?.toFixed(4)} (${formatDistance(distanceMeters(loc.lat, loc.lng, m.lat, m.lng))} from you)</div>
              </div>
              <a href="${osmLink(m.lat, m.lng)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline">View</a>
            </div>
          </div>
        `).join('')}
      </div>
    `).join('')}
  `;
  bindSubBack(main);

  main.querySelector('#buddyJoinForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('buddyCodeInput').value.trim();
    const name = document.getElementById('buddyNameInput').value.trim() || null;
    await createOrJoinBuddyGroup(code, name);
    toast(`Joined Yatra Buddies group ${code.toUpperCase()}`);
    renderMain();
  });

  main.querySelector('#btnShareBuddyLoc')?.addEventListener('click', async () => {
    await updateMyBuddyLocation('Checked in');
    toast('Updated your last known location in your Buddy groups!');
    renderMain();
  });
}

/* ==================== SUBVIEW: SAFETY PASSPORT (OFFLINE QR) ==================== */
function renderPassportView(main) {
  const p = getState().profile;
  const ec = p.trustedContacts?.find((c) => c.phone) || { name: 'Not set', phone: '112' };
  const payload = [
    `YatraGuard Safety Passport`,
    `Name: ${p.name || 'Tourist'}`,
    `Blood: ${p.bloodGroup || 'Unknown'}`,
    `Phone: ${p.phone || 'N/A'}`,
    `Medical: ${p.medicalNotes || 'None'}`,
    `Emergency Contact: ${ec.name || 'Contact'} (${ec.phone || '112'})`
  ].join('\n');

  main.innerHTML = `
    ${subViewHeader('🪪 YatraGuard Safety Passport')}
    <div class="card card-green">
      <div class="toggle-row">
        <div>
          <div class="bold">Consent to Display Medical QR</div>
          <div class="small muted">Shown only with your explicit consent. Works 100% without internet.</div>
        </div>
        <input type="checkbox" id="passportConsentToggle" ${p.passportConsent ? 'checked' : ''} style="width:24px;height:24px;accent-color:#1B4332;" />
      </div>
    </div>

    ${p.passportConsent ? `
      <div class="passport-qr-box">
        <div class="bold text-green mb-1">YatraGuard Safety Passport</div>
        <canvas id="passportQrCanvas"></canvas>
        <div class="small muted mt-2">Readable offline by any phone camera / QR scanner.</div>
        <div class="place-help-box mt-2" style="width:100%;text-align:left;">
          <div class="kv-row"><span class="muted">Name</span><strong>${escapeHtml(p.name || 'Tourist')}</strong></div>
          <div class="kv-row"><span class="muted">Blood Group</span><strong class="text-red">${escapeHtml(p.bloodGroup || 'Unknown')}</strong></div>
          <div class="kv-row"><span class="muted">Medical Notes</span><strong>${escapeHtml(p.medicalNotes || 'None')}</strong></div>
          <div class="kv-row"><span class="muted">Emergency Contact</span><strong>${escapeHtml(ec.name)} • ${escapeHtml(ec.phone)}</strong></div>
        </div>
        <div class="grid-2 mt-2 no-print" style="width:100%;">
          <button type="button" class="btn btn-primary" onclick="window.print()">🖨 Print</button>
          <button type="button" class="btn btn-outline" id="btnEditPassportProfile">Edit Details</button>
        </div>
      </div>
    ` : `
      <div class="card text-center">
        <div style="font-size:2.6rem;">🔒</div>
        <div class="bold mt-1">Safety Passport Hidden</div>
        <p class="small muted">Enable the consent toggle above to reveal your offline QR code containing your name, blood group, medical notes, and emergency contact.</p>
      </div>
    `}
  `;
  bindSubBack(main);

  if (p.passportConsent) {
    const canvas = document.getElementById('passportQrCanvas');
    if (canvas) {
      renderQrToCanvas(canvas, payload, { size: 256, quietZone: 4 });
    }
    main.querySelector('#btnEditPassportProfile')?.addEventListener('click', () => {
      activeSubView = 'profile';
      renderMain();
    });
  }

  main.querySelector('#passportConsentToggle')?.addEventListener('change', async (e) => {
    await saveProfile({ passportConsent: e.target.checked });
    renderMain();
  });
}

/* ==================== SUBVIEW: YATRAGUARD TRANSLATE ==================== */
function renderTranslateView(main) {
  const apiKey = getGeminiApiKey();

  main.innerHTML = `
    ${subViewHeader('🗣️ YatraGuard Translate')}

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Live Translation (Gemini)</h3>
        <span class="badge ${apiKey ? 'badge-green' : 'badge-amber'}">${apiKey ? 'API Key Ready' : 'Key Optional'}</span>
      </div>
      <div class="grid-2 mb-1">
        <div class="field" style="margin:0;">
          <label>From</label>
          <select id="trFrom">
            ${SUPPORTED_LANGUAGES.map((l) => `<option value="${l.code}" ${translateFrom === l.code ? 'selected' : ''}>${l.label} (${l.native})</option>`).join('')}
          </select>
        </div>
        <div class="field" style="margin:0;">
          <label>To</label>
          <select id="trTo">
            ${SUPPORTED_LANGUAGES.map((l) => `<option value="${l.code}" ${translateTo === l.code ? 'selected' : ''}>${l.label} (${l.native})</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="field mt-1">
        <label for="trInput">Text to translate</label>
        <textarea id="trInput" placeholder="e.g. Where is the nearest hospital near Chamundi Hill?"></textarea>
      </div>
      <div class="grid-2">
        <button id="btnRunTranslate" type="button" class="btn btn-primary">✨ Translate</button>
        <button id="btnSpeakTranslated" type="button" class="btn btn-secondary">🔊 Speak Output</button>
      </div>
      <div id="trOutputBox" class="place-help-box mt-2 ${lastTranslationResult ? '' : 'hidden'}">
        <div class="small bold text-green">Translation Result:</div>
        <div id="trOutputText" class="phrase-primary">${escapeHtml(lastTranslationResult)}</div>
      </div>
      ${!apiKey ? '<div class="help-text mt-1">Add a Gemini API key in ⚙ Settings for live AI translation. Offline emergency phrase cards below always work without internet or API key.</div>' : ''}
    </div>

    <div class="card">
      <h3 class="card-title mb-1">Offline Emergency Phrase Cards</h3>
      <div class="pill-tabs">
        ${SUPPORTED_LANGUAGES.filter((l) => l.code !== 'en').map((l) => `
          <button type="button" class="pill-tab ${selectedPhraseLang === l.code ? 'active' : ''}" data-phrase-lang="${l.code}">
            ${l.label} • ${l.native}
          </button>
        `).join('')}
      </div>
      ${EMERGENCY_PHRASES.map((ph) => `
        <div class="phrase-card">
          <div class="row-wrap" style="justify-content:space-between;align-items:flex-start;">
            <div style="flex:1;min-width:200px;">
              <div class="small bold muted">${ph.icon} ${escapeHtml(ph.en)}</div>
              <div class="phrase-primary">${escapeHtml(ph[selectedPhraseLang])}</div>
              <div class="small muted">${escapeHtml(ph.pron[selectedPhraseLang] || '')}</div>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" data-speak-text="${escapeHtml(ph[selectedPhraseLang])}" data-speak-lang="${selectedPhraseLang}">
              🔊 Speak
            </button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
  bindSubBack(main);

  main.querySelector('#trFrom')?.addEventListener('change', (e) => { translateFrom = e.target.value; });
  main.querySelector('#trTo')?.addEventListener('change', (e) => { translateTo = e.target.value; });

  main.querySelector('#btnRunTranslate')?.addEventListener('click', async () => {
    const text = document.getElementById('trInput').value.trim();
    if (!text) return toast('Enter text to translate.', 'warn');
    const key = getGeminiApiKey();
    if (!key) {
      toast('Add a Gemini API key in Settings for live translation — use offline phrase cards below.', 'warn');
      return;
    }
    if (!isEffectivelyOnline()) {
      toast('Offline — live Gemini translation needs internet. Use offline phrase cards below.', 'warn');
      return;
    }
    const fromName = SUPPORTED_LANGUAGES.find((l) => l.code === translateFrom)?.label || 'English';
    const toName = SUPPORTED_LANGUAGES.find((l) => l.code === translateTo)?.label || 'Kannada';
    toast('Translating with Gemini…');
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [{ text: `Translate the following text accurately from ${fromName} to ${toName}. Return ONLY the translated text.\n\n${text}` }]
            }]
          })
        }
      );
      const data = await resp.json();
      const out = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!out) throw new Error(data?.error?.message || 'Empty response');
      lastTranslationResult = out;
      main.querySelector('#trOutputBox')?.classList.remove('hidden');
      main.querySelector('#trOutputText').textContent = out;
    } catch (err) {
      toast(`Translation error: ${err.message}`, 'error');
    }
  });

  main.querySelector('#btnSpeakTranslated')?.addEventListener('click', () => {
    if (!lastTranslationResult) return toast('Translate some text first.', 'warn');
    const res = speakText(lastTranslationResult, translateTo);
    if (!res.ok) toast(res.reason, 'warn');
  });

  main.querySelectorAll('[data-phrase-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedPhraseLang = btn.dataset.phraseLang;
      renderMain();
    });
  });

  main.querySelectorAll('[data-speak-text]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = speakText(btn.dataset.speakText, btn.dataset.speakLang);
      if (!res.ok) toast(res.reason, 'warn');
    });
  });
}

/* ==================== SUBVIEW: WEATHER & DISASTER ALERTS ==================== */
function renderWeatherAlertsView(main) {
  const s = getState();
  const alerts = s.weatherAlerts;
  main.innerHTML = `
    ${subViewHeader('🌦️ Disaster & Weather Alerts')}
    ${alerts.length === 0 ? '<div class="card text-center muted">No active weather or disaster alerts.</div>' : ''}
    ${alerts.map((a) => `
      <div class="card ${a.severity === 'critical' ? 'card-danger' : 'card-amber'}">
        <div class="row-wrap" style="justify-content:space-between;">
          <span class="badge ${a.severity === 'critical' ? 'badge-solid-red' : 'badge-amber'}">${escapeHtml(a.severity.toUpperCase())}</span>
          <span class="small muted">${a.isSample ? 'SAMPLE • ' : ''}${timeAgo(a.createdAt)}</span>
        </div>
        <h3 style="margin:6px 0 4px;">${escapeHtml(a.title)}</h3>
        <div class="small bold">Affected Zone: ${escapeHtml(a.zoneName)} (${escapeHtml(a.cityId || 'all')})</div>
        <p class="small mt-1 mb-0">${escapeHtml(a.message)}</p>
      </div>
    `).join('')}
  `;
  bindSubBack(main);
}

/* ==================== 6. YATRAGUARD CONTROL ROOM ==================== */
function renderControlRoom(main) {
  const s = getState();
  const activeSos = s.sosAlerts.filter((a) => a.status !== 'Resolved');
  const overdueTreks = s.treks.filter((t) => t.status === 'Overdue');
  const activeTreks = s.treks.filter((t) => t.status === 'Active');

  main.innerHTML = `
    <div class="section-heading">
      <span>🚨 YatraGuard Control Room</span>
      <div class="row-wrap">
        <button id="btnToggleAlarmMute" type="button" class="btn btn-sm ${alarmMuted ? 'btn-outline' : 'btn-secondary'}">${alarmMuted ? '🔇 Alarm Muted' : '🔔 Alarm On'}</button>
        <button id="btnTestAlarm" type="button" class="btn btn-sm btn-outline">Test Alarm</button>
        <button id="btnToggleMobilePreview" type="button" class="btn btn-sm btn-primary">📱 Mobile App Section</button>
      </div>
    </div>

    <div class="grid-3 mb-2">
      <div class="stat-box"><div class="stat-val red">${activeSos.length}</div><div class="stat-lbl">Open SOS Alerts</div></div>
      <div class="stat-box"><div class="stat-val amber">${overdueTreks.length}</div><div class="stat-lbl">Overdue Trekkers</div></div>
      <div class="stat-box"><div class="stat-val">${activeTreks.length + s.locationReports.length}</div><div class="stat-lbl">Live Tracks &amp; Pins</div></div>
    </div>

    <div class="map-wrap mb-2">
      <div id="controlMap" class="leaflet-map-box tall"></div>
    </div>

    ${controlRoomMobilePreview ? `
      <div class="card card-green">
        <div class="card-header">
          <h3 class="card-title">📱 Mobile App Section (Tourist Quick View)</h3>
          <button id="btnLaunchFullTourist" type="button" class="btn btn-sm btn-primary">Open Full View</button>
        </div>
        <div class="mobile-preview-frame">
          <div class="mobile-preview-notch">YatraGuard Mobile • Mysuru Pilot</div>
          <div style="padding:12px;">
            <div class="bold text-green">Safe on every trail</div>
            <div class="small muted mb-2">GPS: ${s.lastKnownLocation.lat.toFixed(4)}, ${s.lastKnownLocation.lng.toFixed(4)}</div>
            <a href="tel:112" class="btn btn-emergency btn-block mb-1">📞 Call 112</a>
            <div class="grid-2">
              <button type="button" class="btn btn-sm btn-secondary" data-preview-nav="explore">Explore Mysuru</button>
              <button type="button" class="btn btn-sm btn-outline" data-preview-nav="demo">Demo Mode</button>
            </div>
          </div>
        </div>
      </div>
    ` : ''}

    <h3 class="section-heading">SOS Alerts (${s.sosAlerts.length})</h3>
    ${s.sosAlerts.length === 0 ? '<div class="card muted text-center">No SOS alerts yet. Try <strong>Demo Mode</strong> to simulate an SOS workflow.</div>' : ''}
    ${s.sosAlerts.map((a) => `
      <div class="card ${a.status === 'Resolved' ? 'card-green' : 'card-danger'}">
        <div class="row-wrap" style="justify-content:space-between;">
          <div>
            <span class="badge ${a.status === 'Resolved' ? 'badge-green' : a.status === 'Responding' ? 'badge-amber' : 'badge-solid-red'}">${escapeHtml(a.status)}</span>
            <span class="badge ${a.deliveryStatus === 'Delivered' ? 'badge-green' : 'badge-amber'}">${escapeHtml(a.deliveryStatus)}</span>
            ${a.isDemo ? '<span class="badge badge-demo">SIMULATED</span>' : ''}
          </div>
          <span class="small muted">${timeAgo(a.createdAt)}</span>
        </div>
        <div class="bold mt-1">${escapeHtml(a.type)} — ${escapeHtml(a.userName)} ${a.bloodGroup ? `(${escapeHtml(a.bloodGroup)})` : ''}</div>
        <div class="small mono">GPS: ${a.lat.toFixed(5)}, ${a.lng.toFixed(5)} (±${a.accuracy ?? '?'} m) • Battery: ${a.battery != null ? a.battery + '%' : 'N/A'}</div>
        <div class="small mt-1">
          <strong>Nearest Police (tourist's GPS):</strong> ${escapeHtml(a.nearestPolice?.name || 'Not yet verified — Call 112')}<br/>
          <strong>Nearest Hospital (tourist's GPS):</strong> ${escapeHtml(a.nearestHospital?.name || 'Call 108 / 112')}<br/>
          <em class="muted">Note: App SOS does not automatically notify police or hospitals.</em>
        </div>
        <div class="row-wrap mt-2">
          ${a.userPhone ? `<a href="${cleanTelHref(a.userPhone)}" class="btn btn-sm btn-primary">📞 Call Back</a>` : ''}
          <a href="${googleMapsDirUrl(a.lat, a.lng, 'driving')}" target="_blank" rel="noopener" class="btn btn-sm btn-outline">Directions</a>
          <button type="button" class="btn btn-sm ${a.status === 'New' ? 'btn-amber' : 'btn-outline'}" data-sos-status="New" data-sos-id="${a.id}">New</button>
          <button type="button" class="btn btn-sm ${a.status === 'Responding' ? 'btn-amber' : 'btn-outline'}" data-sos-status="Responding" data-sos-id="${a.id}">Responding</button>
          <button type="button" class="btn btn-sm ${a.status === 'Resolved' ? 'btn-primary' : 'btn-outline'}" data-sos-status="Resolved" data-sos-id="${a.id}">Resolved</button>
        </div>
      </div>
    `).join('')}

    ${overdueTreks.length ? `
      <h3 class="section-heading text-red">Overdue Trekkers (${overdueTreks.length})</h3>
      ${overdueTreks.map((t) => `
        <div class="card card-amber">
          <div class="bold">${escapeHtml(t.userName)} — ${escapeHtml(t.trailName)}</div>
          <div class="small">Expected return passed at ${new Date(t.expectedReturnAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Last known point: ${t.points[t.points.length - 1]?.lat.toFixed(4)}, ${t.points[t.points.length - 1]?.lng.toFixed(4)}</div>
        </div>
      `).join('')}
    ` : ''}

    <h3 class="section-heading">Reported Location Pins (${s.locationReports.length})</h3>
    ${s.locationReports.length === 0 ? '<div class="card muted small">No location check-in pins yet. Tourists can send one from the Live Map.</div>' : ''}
    ${s.locationReports.slice(0, 8).map((r) => `
      <div class="card" style="padding:12px;">
        <div class="row-wrap" style="justify-content:space-between;">
          <div>
            <div class="bold">📌 ${escapeHtml(r.userName)} ${r.isDemo ? '<span class="badge badge-demo">SIMULATED</span>' : ''}</div>
            <div class="small muted">${escapeHtml(r.note)} • ${timeAgo(r.createdAt)}</div>
            <div class="small mono">${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}</div>
          </div>
          <div class="row-wrap">
            ${r.userPhone ? `<a href="${cleanTelHref(r.userPhone)}" class="btn btn-sm btn-primary">📞 Call Back</a>` : ''}
            <a href="${osmLink(r.lat, r.lng)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline">Open Map</a>
          </div>
        </div>
      </div>
    `).join('')}

    <h3 class="section-heading">Geo-Fence Event Log (${s.zoneEvents.length})</h3>
    ${s.zoneEvents.length === 0 ? '<div class="card muted small">No geo-fence crossings logged yet.</div>' : `
      <div class="card" style="padding:10px 12px;">
        ${s.zoneEvents.slice(0, 12).map((ze) => `
          <div class="toggle-row">
            <div class="small">
              <strong>${ze.eventType === 'entered_risk' ? '⚠️ Entered Risk' : '↪ Left Safe'}:</strong> ${escapeHtml(ze.zoneName)}
              ${ze.isDemo ? '<span class="badge badge-demo">SIMULATED</span>' : ''}
              <div class="muted">${escapeHtml(ze.userName)} • ${timeAgo(ze.createdAt)} • ${escapeHtml(ze.deliveryStatus)}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `}
  `;

  // Map rendering
  const mapCenter = activeSos.length ? [activeSos[0].lat, activeSos[0].lng] : [12.3052, 76.6552];
  const map = createMap('controlMap', mapCenter, 12);
  if (map && window.L) {
    renderZonesOnMap(map, s.zones);
    for (const a of s.sosAlerts.filter((x) => x.status !== 'Resolved')) {
      window.L.marker([a.lat, a.lng], { icon: makeSosIcon() }).addTo(map)
        .bindPopup(`<strong>SOS: ${escapeHtml(a.type)}</strong><br>${escapeHtml(a.userName)}<br>Status: ${a.status}`);
    }
    for (const t of s.treks.filter((x) => x.status !== 'Completed' && x.points.length)) {
      const pts = t.points.map((pt) => [pt.lat, pt.lng]);
      window.L.polyline(pts, { color: t.status === 'Overdue' ? '#D97706' : '#1B4332', weight: 4 }).addTo(map);
      window.L.marker(pts[pts.length - 1], { icon: makeEmojiIcon('🥾', t.status === 'Overdue' ? '#D97706' : '#1B4332') }).addTo(map)
        .bindPopup(`<strong>${escapeHtml(t.userName)}</strong><br>${escapeHtml(t.trailName)} (${t.status})`);
    }
    for (const r of s.locationReports.slice(0, 10)) {
      window.L.marker([r.lat, r.lng], { icon: makeEmojiIcon('📌', '#0369A1') }).addTo(map)
        .bindPopup(`<strong>Pin: ${escapeHtml(r.userName)}</strong><br>${escapeHtml(r.note)}`);
    }
  }

  main.querySelector('#btnToggleAlarmMute')?.addEventListener('click', () => { alarmMuted = !alarmMuted; renderMain(); });
  main.querySelector('#btnTestAlarm')?.addEventListener('click', () => { playControlRoomAlarm(); toast('Control Room alarm played.'); });
  main.querySelector('#btnToggleMobilePreview')?.addEventListener('click', () => { controlRoomMobilePreview = !controlRoomMobilePreview; renderMain(); });
  main.querySelector('#btnLaunchFullTourist')?.addEventListener('click', () => { activeTab = 'home'; activeSubView = null; renderBottomNav(); renderMain(); });
  main.querySelectorAll('[data-preview-nav]').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.previewNav === 'demo') activeSubView = 'demo';
      else activeTab = b.dataset.previewNav;
      renderBottomNav();
      renderMain();
    });
  });
  main.querySelectorAll('[data-sos-status]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await updateSosStatus(btn.dataset.sosId, btn.dataset.sosStatus);
      toast(`SOS marked as ${btn.dataset.sosStatus}`);
      renderMain();
    });
  });
}

/* ==================== 7. ADMIN PANEL (GEO-FENCE, CITIES, ALERTS) ==================== */
function renderAdminView(main) {
  const s = getState();
  main.innerHTML = `
    <div class="section-heading">
      <span>🛡️ YatraGuard Admin</span>
      <span class="badge badge-green">Multi-City Ready</span>
    </div>
    <div class="pill-tabs">
      <button type="button" class="pill-tab ${adminSubTab === 'zones' ? 'active' : ''}" data-adtab="zones">Geo-Fence Zones (${s.zones.length})</button>
      <button type="button" class="pill-tab ${adminSubTab === 'cities' ? 'active' : ''}" data-adtab="cities">Cities &amp; Places (${s.cities.length})</button>
      <button type="button" class="pill-tab ${adminSubTab === 'alerts' ? 'active' : ''}" data-adtab="alerts">Weather Alerts (${s.weatherAlerts.length})</button>
    </div>
    <div id="adminBody"></div>
  `;

  main.querySelectorAll('[data-adtab]').forEach((b) => {
    b.addEventListener('click', () => { adminSubTab = b.dataset.adtab; renderMain(); });
  });

  const body = main.querySelector('#adminBody');
  if (adminSubTab === 'zones') renderAdminZones(body);
  else if (adminSubTab === 'cities') renderAdminCities(body);
  else renderAdminAlerts(body);
}

function renderAdminZones(body) {
  const s = getState();
  const editing = editingZoneId ? s.zones.find((z) => z.id === editingZoneId) : null;

  body.innerHTML = `
    <div class="map-wrap mb-2">
      <div id="adminZoneMap" class="leaflet-map-box"></div>
    </div>
    <p class="small muted mb-2">Tap anywhere on the map or use <strong>"Use my location"</strong> to pin a ground-surveyed zone boundary.</p>

    <form id="zoneForm" class="card">
      <h3 class="card-title mb-1">${editing ? 'Edit Zone' : 'Add Safe / Risk Zone'}</h3>
      <div class="field"><label>Zone Name</label><input id="zName" value="${escapeHtml(editing?.name || '')}" placeholder="e.g. Chamundi West Cliff Edge" required /></div>
      <div class="grid-2">
        <div class="field">
          <label>Type</label>
          <select id="zType">
            <option value="risk" ${editing?.type !== 'safe' ? 'selected' : ''}>Risk Zone</option>
            <option value="safe" ${editing?.type === 'safe' ? 'selected' : ''}>Safe Zone</option>
          </select>
        </div>
        <div class="field">
          <label>Risk Level</label>
          <select id="zRisk">
            ${['safe', 'low', 'moderate', 'high', 'critical'].map((lvl) => `<option value="${lvl}" ${editing?.riskLevel === lvl ? 'selected' : ''}>${lvl}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label>Category</label>
          <select id="zCat">
            ${['Cliff / Steep Slope', 'Water / Dam', 'Dense Forest', 'Waterbody / Soft Bank', 'Heritage Safe Zone', 'Crowd / Traffic'].map((c) =>
              `<option ${editing?.category === c ? 'selected' : ''}>${c}</option>`
            ).join('')}
          </select>
        </div>
        <div class="field">
          <label>Radius (meters): <strong id="zRadLabel">${editing?.radiusM || draftZoneRadius}</strong> m</label>
          <input id="zRadius" type="range" min="80" max="1500" step="20" value="${editing?.radiusM || draftZoneRadius}" />
        </div>
      </div>
      <div class="grid-2">
        <div class="field"><label>Latitude</label><input id="zLat" type="number" step="0.0001" value="${(editing?.lat ?? draftZoneLatLng.lat).toFixed(4)}" required /></div>
        <div class="field"><label>Longitude</label><input id="zLng" type="number" step="0.0001" value="${(editing?.lng ?? draftZoneLatLng.lng).toFixed(4)}" required /></div>
      </div>
      <div class="field"><label>Notes</label><input id="zNotes" value="${escapeHtml(editing?.notes || '')}" placeholder="Survey status or safety guidance" /></div>
      <div class="grid-2">
        <button type="button" id="btnUseMyLocZone" class="btn btn-secondary">📍 Use my location</button>
        <button type="submit" class="btn btn-primary">${editing ? 'Save Changes' : 'Save Zone'}</button>
      </div>
      ${editing ? '<button type="button" id="btnCancelEditZone" class="btn btn-outline btn-block mt-1">Cancel Edit</button>' : ''}
    </form>

    ${s.zones.map((z) => `
      <div class="card" style="padding:12px;">
        <div class="row-wrap" style="justify-content:space-between;">
          <div>
            <span class="badge ${z.type === 'safe' ? 'badge-green' : z.riskLevel === 'high' || z.riskLevel === 'critical' ? 'badge-red' : 'badge-amber'}">${z.type === 'safe' ? 'SAFE' : z.riskLevel.toUpperCase()}</span>
            ${z.isSample ? '<span class="badge badge-demo">SAMPLE</span>' : ''}
            <div class="bold mt-1">${escapeHtml(z.name)}</div>
            <div class="small muted">${escapeHtml(z.category)} • ${z.radiusM} m • ${z.lat.toFixed(4)}, ${z.lng.toFixed(4)}</div>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn btn-sm btn-outline" data-edit-zone="${z.id}">Edit</button>
            <button type="button" class="btn btn-sm btn-emergency-outline" data-del-zone="${z.id}">Delete</button>
          </div>
        </div>
      </div>
    `).join('')}
  `;

  const map = createMap('adminZoneMap', [draftZoneLatLng.lat, draftZoneLatLng.lng], 12);
  let draftMarker = null;
  if (map && window.L) {
    renderZonesOnMap(map, s.zones);
    draftMarker = window.L.marker([draftZoneLatLng.lat, draftZoneLatLng.lng]).addTo(map).bindPopup('Selected Zone Center');
    map.on('click', (e) => {
      draftZoneLatLng = { lat: e.latlng.lat, lng: e.latlng.lng };
      document.getElementById('zLat').value = e.latlng.lat.toFixed(4);
      document.getElementById('zLng').value = e.latlng.lng.toFixed(4);
      draftMarker.setLatLng(e.latlng);
    });
  }

  body.querySelector('#zRadius')?.addEventListener('input', (e) => {
    draftZoneRadius = Number(e.target.value);
    body.querySelector('#zRadLabel').textContent = e.target.value;
  });

  body.querySelector('#btnUseMyLocZone')?.addEventListener('click', () => {
    const loc = s.lastKnownLocation;
    draftZoneLatLng = { lat: loc.lat, lng: loc.lng };
    document.getElementById('zLat').value = loc.lat.toFixed(4);
    document.getElementById('zLng').value = loc.lng.toFixed(4);
    if (draftMarker && map) { draftMarker.setLatLng([loc.lat, loc.lng]); map.setView([loc.lat, loc.lng], 15); }
    toast('Pinned zone to your current GPS position.');
  });

  body.querySelector('#btnCancelEditZone')?.addEventListener('click', () => { editingZoneId = null; renderMain(); });

  body.querySelector('#zoneForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await upsertZone({
      id: editingZoneId || undefined,
      cityId: s.activeCityId,
      name: document.getElementById('zName').value.trim(),
      type: document.getElementById('zType').value,
      riskLevel: document.getElementById('zRisk').value,
      category: document.getElementById('zCat').value,
      lat: Number(document.getElementById('zLat').value),
      lng: Number(document.getElementById('zLng').value),
      radiusM: Number(document.getElementById('zRadius').value),
      notes: document.getElementById('zNotes').value.trim(),
      isSample: false
    });
    editingZoneId = null;
    toast('Geo-fence zone saved & synced for offline checks.');
    renderMain();
  });

  body.querySelectorAll('[data-edit-zone]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const z = s.zones.find((x) => x.id === btn.dataset.editZone);
      if (z) { editingZoneId = z.id; draftZoneLatLng = { lat: z.lat, lng: z.lng }; draftZoneRadius = z.radiusM; renderMain(); }
    });
  });

  body.querySelectorAll('[data-del-zone]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await deleteZone(btn.dataset.delZone);
      toast('Zone deleted.');
      renderMain();
    });
  });
}

function renderAdminCities(body) {
  const s = getState();
  body.innerHTML = `
    <div class="card">
      <h3 class="card-title mb-1">Add New City (Firestore Multi-City Schema)</h3>
      <form id="addCityForm" class="stack-sm">
        <div class="grid-2">
          <input id="cName" placeholder="City name (e.g. Hampi)" required style="padding:10px;border:2px solid var(--border);border-radius:10px;" />
          <input id="cState" placeholder="State (e.g. Karnataka)" required style="padding:10px;border:2px solid var(--border);border-radius:10px;" />
        </div>
        <div class="grid-2">
          <input id="cLat" type="number" step="0.0001" placeholder="Center Lat" required style="padding:10px;border:2px solid var(--border);border-radius:10px;" />
          <input id="cLng" type="number" step="0.0001" placeholder="Center Lng" required style="padding:10px;border:2px solid var(--border);border-radius:10px;" />
        </div>
        <button type="submit" class="btn btn-primary">Add City</button>
      </form>
    </div>

    <div class="card">
      <h3 class="card-title mb-1">Add Verified Place to City</h3>
      <form id="addPlaceForm" class="stack-sm">
        <select id="pCity" style="padding:10px;border:2px solid var(--border);border-radius:10px;">
          ${s.cities.map((c) => `<option value="${c.id}" ${c.id === s.activeCityId ? 'selected' : ''}>${escapeHtml(c.displayName)}</option>`).join('')}
        </select>
        <input id="pName" placeholder="Place name" required style="padding:10px;border:2px solid var(--border);border-radius:10px;" />
        <div class="grid-2">
          <input id="pLat" type="number" step="0.0001" placeholder="Latitude" required style="padding:10px;border:2px solid var(--border);border-radius:10px;" />
          <input id="pLng" type="number" step="0.0001" placeholder="Longitude" required style="padding:10px;border:2px solid var(--border);border-radius:10px;" />
        </div>
        <input id="pDesc" placeholder="Short description" style="padding:10px;border:2px solid var(--border);border-radius:10px;" />
        <button type="submit" class="btn btn-secondary">Save Place</button>
      </form>
    </div>

    ${s.cities.map((c) => `
      <div class="card" style="padding:12px;">
        <div class="row-wrap" style="justify-content:space-between;">
          <div>
            <div class="bold">${escapeHtml(c.displayName)}, ${escapeHtml(c.state)}</div>
            <div class="small muted">${s.places.filter((p) => p.cityId === c.id).length} verified place(s) • Firestore: <span class="mono">cities/${c.id}</span></div>
          </div>
          <span class="badge ${c.status === 'pilot' ? 'badge-green' : 'badge-gray'}">${c.status}</span>
        </div>
      </div>
    `).join('')}
  `;

  body.querySelector('#addCityForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('cName').value.trim();
    await upsertCity({
      name,
      displayName: name,
      state: document.getElementById('cState').value.trim(),
      country: 'India',
      center: { lat: Number(document.getElementById('cLat').value), lng: Number(document.getElementById('cLng').value) },
      defaultZoom: 12,
      status: 'active'
    });
    toast(`Added city ${name}`);
    renderMain();
  });

  body.querySelector('#addPlaceForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await upsertPlace({
      cityId: document.getElementById('pCity').value,
      name: document.getElementById('pName').value.trim(),
      shortName: document.getElementById('pName').value.trim(),
      lat: Number(document.getElementById('pLat').value),
      lng: Number(document.getElementById('pLng').value),
      category: 'Tourist Spot',
      description: document.getElementById('pDesc').value.trim() || 'Verified YatraGuard destination.',
      safetyTips: ['Stay on marked paths and keep emergency numbers handy.'],
      police: { name: 'Not yet verified — Call 112', lat: null, lng: null, phone: null, verified: false, phoneVerified: false },
      hospital: { name: 'Not yet verified — Call 112', lat: null, lng: null, phone: null, verified: false, phoneVerified: false }
    });
    toast('Place added and cached offline!');
    renderMain();
  });
}

function renderAdminAlerts(body) {
  const s = getState();
  body.innerHTML = `
    <form id="alertForm" class="card">
      <h3 class="card-title mb-1">Post Disaster / Weather Alert</h3>
      <div class="field"><label>Title</label><input id="alTitle" placeholder="e.g. Heavy Rain Warning — Chamundi Hill" required /></div>
      <div class="grid-2">
        <div class="field">
          <label>Severity</label>
          <select id="alSev"><option value="moderate">Moderate</option><option value="high">High</option><option value="critical">Critical</option></select>
        </div>
        <div class="field">
          <label>Affected Zone</label>
          <input id="alZone" placeholder="e.g. Chamundi Hill / All Mysuru" required />
        </div>
      </div>
      <div class="field"><label>Message</label><textarea id="alMsg" placeholder="Safety instructions for tourists…" required></textarea></div>
      <button type="submit" class="btn btn-primary btn-block">Broadcast Alert</button>
    </form>

    ${s.weatherAlerts.map((a) => `
      <div class="card" style="padding:12px;">
        <div class="row-wrap" style="justify-content:space-between;">
          <div>
            <span class="badge ${a.active ? 'badge-amber' : 'badge-gray'}">${a.active ? 'ACTIVE' : 'PAUSED'}</span>
            <strong>${escapeHtml(a.title)}</strong>
            <div class="small muted">${escapeHtml(a.zoneName)}</div>
          </div>
          <button type="button" class="btn btn-sm btn-outline" data-toggle-alert="${a.id}">${a.active ? 'Pause' : 'Activate'}</button>
        </div>
      </div>
    `).join('')}
  `;

  body.querySelector('#alertForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await createWeatherAlert({
      title: document.getElementById('alTitle').value.trim(),
      severity: document.getElementById('alSev').value,
      zoneName: document.getElementById('alZone').value.trim(),
      message: document.getElementById('alMsg').value.trim(),
      cityId: s.activeCityId
    });
    toast('Weather alert published to affected tourists.');
    renderMain();
  });

  body.querySelectorAll('[data-toggle-alert]').forEach((b) => {
    b.addEventListener('click', async () => {
      await toggleWeatherAlert(b.dataset.toggleAlert);
      renderMain();
    });
  });
}

/* ==================== 8. YATRAGUARD DEMO MODE ==================== */
function renderDemoView(main) {
  const s = getState();
  const steps = [
    { n: 1, title: 'Start Trek' },
    { n: 2, title: 'Risk Zone' },
    { n: 3, title: 'Signal Lost' },
    { n: 4, title: 'SOS Queued' },
    { n: 5, title: 'Reconnect & Sync' }
  ];

  main.innerHTML = `
    ${subViewHeader('🧪 YatraGuard Demo Mode')}
    <div class="card" style="background:#EEF2FF;border-color:#818CF8;">
      <span class="badge badge-demo mb-1">SIMULATED DATA — CLEARLY LABELLED</span>
      <h3 class="card-title" style="color:#312E81;">Interactive End-to-End Safety Walkthrough</h3>
      <p class="small">Simulates a tourist walking on <strong>Chamundi Hill (Mysuru)</strong>: entering a sample risk zone, losing cellular signal, pressing SOS (queued as <em>"Waiting to send"</em>), then reconnecting so it delivers to the Control Room with alarm sound &amp; nearest police/hospital.</p>
      <div class="demo-stepper mt-2">
        ${steps.map((st) => `
          <span class="demo-step-pill ${demoStep === st.n ? 'active' : demoStep > st.n ? 'done' : ''}">${st.n}. ${st.title}</span>
        `).join('')}
      </div>
      <div class="grid-2 mt-2">
        <button id="btnStartAutoDemo" type="button" class="btn btn-primary">▶ Run Auto Simulation</button>
        <button id="btnNextDemoStep" type="button" class="btn btn-secondary">Step Forward →</button>
      </div>
      <button id="btnResetDemo" type="button" class="btn btn-outline btn-block mt-1">↺ Exit &amp; Clear Simulated Data</button>
    </div>

    <div class="map-wrap mb-2">
      <div id="demoMap" class="leaflet-map-box"></div>
    </div>

    <div class="grid-2">
      <button id="btnDemoToControl" type="button" class="btn btn-primary">🚨 View in Control Room</button>
      <button id="btnDemoToHome" type="button" class="btn btn-outline">View SOS Status</button>
    </div>
  `;
  bindSubBack(main);

  const loc = s.lastKnownLocation;
  const map = createMap('demoMap', [12.2758, 76.6708], 15);
  if (map && window.L) {
    renderZonesOnMap(map, s.zones.filter((z) => z.cityId === 'mysuru'));
    window.L.marker([loc.lat, loc.lng], { icon: makeUserIcon() }).addTo(map)
      .bindPopup(`<strong>SIMULATED Tourist</strong><br>${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`).openPopup();
    const dTrek = s.treks.find((t) => t.id === demoTrekId);
    if (dTrek?.points?.length > 1) {
      window.L.polyline(dTrek.points.map((pt) => [pt.lat, pt.lng]), { color: '#4338CA', weight: 5 }).addTo(map);
    }
  }

  main.querySelector('#btnStartAutoDemo')?.addEventListener('click', () => {
    stopDemoSimulation(false);
    demoStep = 0;
    advanceDemoStep();
    demoInterval = setInterval(() => {
      if (demoStep >= 5) {
        clearInterval(demoInterval);
        demoInterval = null;
        return;
      }
      advanceDemoStep();
    }, 3200);
  });

  main.querySelector('#btnNextDemoStep')?.addEventListener('click', () => advanceDemoStep());
  main.querySelector('#btnResetDemo')?.addEventListener('click', () => {
    stopDemoSimulation(true);
    toast('Demo Mode exited & simulated data cleared.');
    renderBanners();
    renderMain();
  });
  main.querySelector('#btnDemoToControl')?.addEventListener('click', () => {
    activeSubView = null;
    activeTab = 'control';
    renderBottomNav();
    renderMain();
  });
  main.querySelector('#btnDemoToHome')?.addEventListener('click', () => {
    activeSubView = null;
    activeTab = 'home';
    renderBottomNav();
    renderMain();
  });
}

async function advanceDemoStep() {
  const s = getState();
  s.demoMode = true;
  demoStep = Math.min(5, demoStep + 1);

  if (demoStep === 1) {
    const t = await startTrek({
      trailId: 'chamundi-steps',
      trailName: 'Chamundi Hill Steps (SIMULATED)',
      expectedReturnAt: Date.now() + 3600000,
      lat: 12.2782,
      lng: 76.6700,
      isDemo: true
    });
    demoTrekId = t.id;
    handleLocationUpdate(12.2782, 76.6700, 15, false, true);
    toast('Demo Step 1: Started simulated trek on Chamundi Hill.');
  } else if (demoStep === 2) {
    // Walk into Chamundi Hill Steep Slope (SAMPLE) risk zone
    handleLocationUpdate(12.2756, 76.6712, 12, false, true);
    toast('Demo Step 2: Walked into risk zone! Warning sound & vibration triggered.', 'error');
  } else if (demoStep === 3) {
    s.simulatedOffline = true;
    saveState();
    toast('Demo Step 3: Cellular signal LOST — app switched to Offline Queue.', 'warn');
  } else if (demoStep === 4) {
    const nearest = findNearestHelp(12.2756, 76.6712, getHelpCentres());
    await createSosAlert({
      type: 'Injured',
      lat: 12.2756,
      lng: 76.6712,
      accuracy: 14,
      battery: 42,
      nearestPolice: nearest.nearestPolice,
      nearestHospital: nearest.nearestHospital,
      isDemo: true
    });
    playSosConfirm();
    toast('Demo Step 4: SOS pressed offline — status is "Waiting to send".', 'warn');
  } else if (demoStep === 5) {
    s.simulatedOffline = false;
    saveState();
    await flushOfflineQueue();
    playControlRoomAlarm();
    toast('Demo Step 5: Reconnected! SOS delivered to Control Room with alarm.', 'error');
  }

  renderBanners();
  updateHeaderAndNavBadges();
  if (activeSubView === 'demo') renderMain();
}

function stopDemoSimulation(clearRecords = false) {
  if (demoInterval) { clearInterval(demoInterval); demoInterval = null; }
  demoStep = 0;
  demoTrekId = null;
  if (clearRecords) clearDemoRecords();
}

/* ==================== 9. HELP KIOSK MODE ==================== */
function openHelpKiosk() {
  const host = document.getElementById('kioskOverlay');
  host.classList.remove('hidden');
  host.innerHTML = `
    <div class="kiosk-header">
      <div class="row-wrap">
        <img src="./icons/logo.svg" alt="YatraGuard logo" width="44" height="44" />
        <div>
          <div style="font-size:1.35rem;font-weight:900;">YatraGuard Help Kiosk</div>
          <div style="font-size:0.85rem;color:#D8F3DC;">Safe on every trail • Mysuru Pilot Trailhead Mode</div>
        </div>
      </div>
      <button id="btnExitKiosk" type="button" class="btn btn-outline btn-sm" style="color:#fff;border-color:rgba(255,255,255,0.5);background:transparent;">✕ Exit Kiosk</button>
    </div>

    <div class="grid-2 mb-2">
      <a href="tel:112" class="btn btn-emergency kiosk-big-btn">📞 Call 112<br><small style="font-weight:600;font-size:0.82rem;">National Emergency</small></a>
      <a href="tel:108" class="btn btn-emergency kiosk-big-btn" style="background:#B91C1C;">🚑 Call 108<br><small style="font-weight:600;font-size:0.82rem;">Ambulance</small></a>
      <a href="tel:100" class="btn btn-primary kiosk-big-btn">🚓 Call 100<br><small style="font-weight:600;font-size:0.82rem;">Police</small></a>
      <a href="tel:1363" class="btn btn-primary kiosk-big-btn" style="background:#2D6A4F;">🧭 Call 1363<br><small style="font-weight:600;font-size:0.82rem;">Tourist Helpline</small></a>
    </div>

    <div class="card mb-2">
      <button id="btnKioskSos" type="button" class="btn btn-emergency btn-block btn-lg" style="min-height:70px;font-size:1.25rem;">
        🚨 Trigger YatraGuard SOS Alert
      </button>
      <div class="small muted text-center mt-1">App SOS notifies Control Room only — always call 112 in immediate danger.</div>
    </div>

    <div class="card mb-2">
      <h3 class="card-title mb-1">All India Emergency Helplines</h3>
      ${NATIONAL_HELPLINES.map((h) => `
        <div class="toggle-row">
          <div>
            <div class="bold">${escapeHtml(h.name)}</div>
            <div class="small muted">${escapeHtml(h.desc)}</div>
          </div>
          <a href="tel:${escapeHtml(h.number)}" class="btn btn-sm ${h.number === '112' || h.number === '108' ? 'btn-emergency' : 'btn-primary'}">📞 ${escapeHtml(h.number)}</a>
        </div>
      `).join('')}
    </div>

    <div class="card">
      <h3 class="card-title mb-1">Emergency Phrase Cards (Tap Speak)</h3>
      <div class="grid-2">
        ${EMERGENCY_PHRASES.slice(0, 4).map((ph) => `
          <div class="phrase-card">
            <div class="bold">${ph.icon} ${escapeHtml(ph.en)}</div>
            <div class="phrase-primary">${escapeHtml(ph.kn)}</div>
            <div class="small muted mb-1">${escapeHtml(ph.hi)}</div>
            <button type="button" class="btn btn-sm btn-secondary btn-block" data-kiosk-speak="${escapeHtml(ph.kn)}">🔊 Speak Kannada</button>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  host.querySelector('#btnExitKiosk').addEventListener('click', () => host.classList.add('hidden'));
  host.querySelector('#btnKioskSos').addEventListener('click', () => triggerSosFlow(false));
  host.querySelectorAll('[data-kiosk-speak]').forEach((b) => {
    b.addEventListener('click', () => speakText(b.dataset.kioskSpeak, 'kn'));
  });
}

/* ==================== 10. SETTINGS MODAL (FIREBASE + GEMINI + SYNC) ==================== */
function openSettingsModal() {
  const fb = getSavedFirebaseConfig() || {};
  const gKey = getGeminiApiKey();
  const s = getState();

  openModal(`
    <h2 style="margin-top:0;color:#1B4332;">⚙ YatraGuard Settings</h2>
    <p class="small muted">Connect your own Firebase project (Auth + Firestore) and Gemini API key for live AI translation. Stored locally in your browser.</p>

    <div class="field">
      <label>Gemini API Key (for YatraGuard Translate)</label>
      <input id="setGeminiKey" type="password" value="${escapeHtml(gKey)}" placeholder="AIza..." />
    </div>

    <div class="divider"></div>
    <h3 class="card-title mb-1">Firebase Config (Optional Cloud Sync)</h3>
    <div class="field"><label>apiKey</label><input id="fbApiKey" value="${escapeHtml(fb.apiKey || '')}" placeholder="AIza..." /></div>
    <div class="field"><label>authDomain</label><input id="fbAuthDomain" value="${escapeHtml(fb.authDomain || '')}" placeholder="your-app.firebaseapp.com" /></div>
    <div class="field"><label>projectId</label><input id="fbProjectId" value="${escapeHtml(fb.projectId || '')}" placeholder="your-app-id" /></div>
    <div class="field"><label>appId</label><input id="fbAppId" value="${escapeHtml(fb.appId || '')}" placeholder="1:123:web:abc" /></div>

    <div class="divider"></div>
    <div class="toggle-row">
      <div>
        <div class="bold">Simulate Offline Mode</div>
        <div class="small muted">Test offline SOS queue ("Waiting to send")</div>
      </div>
      <input id="setSimOffline" type="checkbox" ${s.simulatedOffline ? 'checked' : ''} style="width:22px;height:22px;accent-color:#1B4332;" />
    </div>

    <div class="grid-2 mt-2">
      <button id="btnSaveSettings" type="button" class="btn btn-primary">Save Settings</button>
      <button id="btnCloseSettings" type="button" class="btn btn-outline">Close</button>
    </div>
  `);

  document.getElementById('btnCloseSettings').addEventListener('click', closeModal);
  document.getElementById('btnSaveSettings').addEventListener('click', async () => {
    saveGeminiApiKey(document.getElementById('setGeminiKey').value);
    const apiKey = document.getElementById('fbApiKey').value.trim();
    const projectId = document.getElementById('fbProjectId').value.trim();
    if (apiKey && projectId) {
      saveFirebaseConfig({
        apiKey,
        authDomain: document.getElementById('fbAuthDomain').value.trim() || `${projectId}.firebaseapp.com`,
        projectId,
        appId: document.getElementById('fbAppId').value.trim()
      });
    } else {
      saveFirebaseConfig(null);
    }

    const simOff = document.getElementById('setSimOffline').checked;
    getState().simulatedOffline = simOff;
    saveState();

    await initFirebase();
    if (isEffectivelyOnline()) await flushOfflineQueue();
    updateAuthModeNotice();
    updateHeaderAndNavBadges();
    renderBanners();
    closeModal();
    toast('Settings saved!');
  });
}

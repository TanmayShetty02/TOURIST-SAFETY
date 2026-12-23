/**
 * YatraGuard — Central Configuration
 * Tagline: "Safe on every trail"
 *
 * To connect a real Firebase project:
 * Paste your Firebase web app config below OR save it in Settings inside the app.
 * Without keys, YatraGuard runs in seamless Local-First Offline Mode using the
 * exact same Firestore-shaped collections persisted in localStorage.
 */

export const APP_META = {
  name: 'YatraGuard',
  tagline: 'Safe on every trail',
  pilotCityId: 'mysuru',
  pilotCityName: 'Mysuru (Mysore), Karnataka',
  version: '2.0.0-mysuru'
};

export const NATIONAL_HELPLINES = [
  { name: 'National Emergency (Police / Fire / Ambulance)', number: '112', desc: '24x7 pan-India emergency response' },
  { name: 'Ambulance / Medical Emergency', number: '108', desc: 'Emergency medical services' },
  { name: 'Police Control Room', number: '100', desc: 'Immediate police assistance' },
  { name: 'Fire & Rescue', number: '101', desc: 'Fire & rescue dispatch' },
  { name: 'Tourist Helpline (India)', number: '1363', desc: '24x7 multilingual tourist support' },
  { name: 'Women Helpline', number: '1091', desc: 'Safety assistance for women' }
];

export const DEFAULT_FIREBASE_CONFIG = {
  // Replace with your Firebase project values, or configure via Settings screen:
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: ''
};

export function getSavedFirebaseConfig() {
  try {
    const raw = localStorage.getItem('yg_firebase_config');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.apiKey && parsed.projectId) return parsed;
    }
  } catch {}
  if (DEFAULT_FIREBASE_CONFIG.apiKey && DEFAULT_FIREBASE_CONFIG.projectId) {
    return DEFAULT_FIREBASE_CONFIG;
  }
  return null;
}

export function saveFirebaseConfig(cfg) {
  if (!cfg || !cfg.apiKey || !cfg.projectId) {
    localStorage.removeItem('yg_firebase_config');
    return;
  }
  localStorage.setItem('yg_firebase_config', JSON.stringify(cfg));
}

export function getGeminiApiKey() {
  try {
    return localStorage.getItem('yg_gemini_api_key') || '';
  } catch {
    return '';
  }
}

export function saveGeminiApiKey(key) {
  if (!key) {
    localStorage.removeItem('yg_gemini_api_key');
  } else {
    localStorage.setItem('yg_gemini_api_key', key.trim());
  }
}

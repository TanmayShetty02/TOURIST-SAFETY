/**
 * YatraGuard — Firebase Auth & Firestore Connector (Modular v10 CDN)
 *
 * Gracefully activates when valid Firebase web config exists in js/config.js
 * or localStorage (`yg_firebase_config`). Otherwise reports `mode: 'local'`
 * so the full app works offline & out-of-the-box for pilots and demos.
 */

import { getSavedFirebaseConfig } from './config.js';

let fbState = {
  ready: false,
  mode: 'local', // 'firebase' | 'local'
  app: null,
  auth: null,
  db: null,
  authMod: null,
  fsMod: null,
  error: null
};

export async function initFirebase() {
  const cfg = getSavedFirebaseConfig();
  if (!cfg) {
    fbState.mode = 'local';
    fbState.ready = true;
    return fbState;
  }

  try {
    const [appMod, authMod, fsMod] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js')
    ]);

    const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(cfg);
    const auth = authMod.getAuth(app);
    const db = fsMod.getFirestore(app);

    try {
      if (fsMod.enableIndexedDbPersistence) {
        fsMod.enableIndexedDbPersistence(db).catch(() => {});
      }
    } catch {}

    fbState = { ready: true, mode: 'firebase', app, auth, db, authMod, fsMod, error: null };
    return fbState;
  } catch (err) {
    fbState = {
      ready: true,
      mode: 'local',
      app: null,
      auth: null,
      db: null,
      authMod: null,
      fsMod: null,
      error: err.message || 'Firebase failed to initialize — using local offline mode.'
    };
    return fbState;
  }
}

export function getFirebaseState() {
  return fbState;
}

export async function fbSignUp(email, password) {
  if (fbState.mode !== 'firebase') throw new Error('Firebase not configured');
  const cred = await fbState.authMod.createUserWithEmailAndPassword(fbState.auth, email, password);
  return cred.user;
}

export async function fbSignIn(email, password) {
  if (fbState.mode !== 'firebase') throw new Error('Firebase not configured');
  const cred = await fbState.authMod.signInWithEmailAndPassword(fbState.auth, email, password);
  return cred.user;
}

export async function fbSignOut() {
  if (fbState.mode === 'firebase' && fbState.auth) {
    await fbState.authMod.signOut(fbState.auth);
  }
}

/** Generic Firestore upsert helpers */
export async function fbSetDoc(pathSegments, data, merge = true) {
  if (fbState.mode !== 'firebase' || !fbState.db) return false;
  const ref = fbState.fsMod.doc(fbState.db, ...pathSegments);
  await fbState.fsMod.setDoc(ref, data, { merge });
  return true;
}

export async function fbDeleteDoc(pathSegments) {
  if (fbState.mode !== 'firebase' || !fbState.db) return false;
  const ref = fbState.fsMod.doc(fbState.db, ...pathSegments);
  await fbState.fsMod.deleteDoc(ref);
  return true;
}

export async function fbGetCollection(pathSegments) {
  if (fbState.mode !== 'firebase' || !fbState.db) return null;
  const ref = fbState.fsMod.collection(fbState.db, ...pathSegments);
  const snap = await fbState.fsMod.getDocs(ref);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function fbGetDoc(pathSegments) {
  if (fbState.mode !== 'firebase' || !fbState.db) return null;
  const ref = fbState.fsMod.doc(fbState.db, ...pathSegments);
  const snap = await fbState.fsMod.getDoc(ref);
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/** Seed multi-city Mysuru data into Firestore if collection is empty */
export async function fbSeedCitiesIfEmpty(cities, places) {
  if (fbState.mode !== 'firebase' || !fbState.db) return;
  try {
    const existing = await fbGetCollection(['cities']);
    if (!existing || existing.length === 0) {
      for (const c of cities) {
        await fbSetDoc(['cities', c.id], c, true);
      }
      for (const p of places) {
        await fbSetDoc(['cities', p.cityId || 'mysuru', 'places', p.id], p, true);
      }
    }
  } catch {}
}

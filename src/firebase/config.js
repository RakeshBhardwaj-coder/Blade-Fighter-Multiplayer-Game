import { getApps, initializeApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, logEvent } from 'firebase/analytics';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyBjnXF7rv1kaMUCMSl4wnk8EiqiXwrSeLs',
  authDomain: 'playbladefight.firebaseapp.com',
  projectId: 'playbladefight',
  storageBucket: 'playbladefight.firebasestorage.app',
  messagingSenderId: '181727324504',
  appId: '1:181727324504:web:313263e1019d4efa625d2d',
  measurementId: 'G-X4X88HGY4S',
};

export const firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let analyticsInstance = null;
let analyticsInitPromise = null;

export function initFirebaseAnalytics() {
  if (analyticsInitPromise) return analyticsInitPromise;
  if (typeof window === 'undefined') return Promise.resolve(null);
  analyticsInitPromise = isAnalyticsSupported()
    .then((supported) => {
      if (!supported) return null;
      analyticsInstance = getAnalytics(firebaseApp);
      return analyticsInstance;
    })
    .catch(() => null);
  return analyticsInitPromise;
}

initFirebaseAnalytics();

export async function trackGameEvent(eventName, params = {}) {
  try {
    const analytics = analyticsInstance || (await initFirebaseAnalytics());
    if (analytics) {
      logEvent(analytics, eventName, params);
    }
  } catch {
    // Ignore analytics errors if blocked by browser extensions
  }
}

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function buildFirestoreErrorInfo(error, operationType, path) {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId || null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(error, operationType, path) {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  const json = JSON.stringify(errInfo);
  console.error('Firestore Error: ', json);
  throw new Error(json);
}

export function isPermissionDeniedError(err) {
  const msg = String(err?.code || err?.message || '').toLowerCase();
  return msg.includes('permission-denied') || msg.includes('missing or insufficient permissions');
}

export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return { ok: false, offline: true, error: msg };
    }
    return { ok: false, offline: false, error: msg };
  }
}

testConnection();

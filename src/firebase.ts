import { getApp, getApps, initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBjorRFbVKytXO3Ef52_emWpfUU5wuR52s',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'an-lao-hospital.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'an-lao-hospital',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'an-lao-hospital.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '394089795042',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:394089795042:web:0803bd42a4e3f1e3223dbb',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-86QNVLX52N',
};

const configuredDatabaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID;
const configuredFunctionsRegion = import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'asia-southeast1';

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Explicitly persist Firebase Auth session in local storage/IndexedDB across page reloads (F5)
const authPersistencePromise = setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Firebase Auth persistence fallback warning:', err);
});

export async function ensureAuthPersistence(): Promise<void> {
  await authPersistencePromise;
}

export const db =
  configuredDatabaseId && configuredDatabaseId !== '(default)'
    ? getFirestore(app, configuredDatabaseId)
    : getFirestore(app);
export const functions = getFunctions(app, configuredFunctionsRegion);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = configuredDatabaseId || '(default)';

export async function testFirestoreConnection(): Promise<{
  ok: boolean;
  offline: boolean;
  latencyMs?: number;
}> {
  const start = performance.now();
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true, offline: false, latencyMs: Math.round(performance.now() - start) };
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      return { ok: false, offline: true };
    }
    // Permission denied from Firestore server confirms live online connectivity
    return { ok: true, offline: false, latencyMs: Math.round(performance.now() - start) };
  }
}

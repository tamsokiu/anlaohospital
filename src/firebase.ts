import { getApp, getApps, initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import firebaseConfig from '../firebase-applet-config.json';

const configuredDatabaseId = firebaseConfig.firestoreDatabaseId;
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
      console.error('Please check your Firebase configuration.');
      return { ok: false, offline: true };
    }
    // Permission denied from Firestore server confirms live online connectivity
    return { ok: true, offline: false, latencyMs: Math.round(performance.now() - start) };
  }
}

void testFirestoreConnection();

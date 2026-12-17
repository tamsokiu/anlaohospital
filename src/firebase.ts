import { deleteApp, getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  signOut,
  updateProfile,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import firebaseConfig from '../firebase-applet-config.json';

const configuredDatabaseId = firebaseConfig.firestoreDatabaseId;
const configuredFunctionsRegion = import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'asia-southeast1';

export const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

/**
 * Per-tab isolated Firebase Auth initialization.
 *
 * CRITICAL: We intentionally use `initializeAuth` with ONLY `browserSessionPersistence`
 * (backed strictly by the current tab's `window.sessionStorage`), NEVER `indexedDBLocalPersistence`
 * or `browserLocalPersistence`.
 *
 * Guarantees:
 * - Each browser tab has an independent login session (3 tabs can sign in as 3 different accounts).
 * - Signing in or signing out in one tab NEVER affects other tabs.
 * - Zero cross-tab synchronization via localStorage, IndexedDB, BroadcastChannel, or `storage` events.
 * - Refreshing (F5) a tab preserves ONLY that tab's own session.
 */
function createPerTabAuth(firebaseApp: FirebaseApp): Auth {
  try {
    return initializeAuth(firebaseApp, {
      persistence: browserSessionPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    // Module re-evaluation fallback when Auth was already initialized on this app instance
    return getAuth(firebaseApp);
  }
}

/**
 * Per-tab isolated Firestore client using memory-only local cache so cached documents
 * from one tab's authenticated role are never shared via IndexedDB with another tab.
 */
function createPerTabFirestore(firebaseApp: FirebaseApp): Firestore {
  const dbId =
    configuredDatabaseId && configuredDatabaseId !== '(default)'
      ? configuredDatabaseId
      : undefined;
  try {
    return dbId
      ? initializeFirestore(firebaseApp, { localCache: memoryLocalCache() }, dbId)
      : initializeFirestore(firebaseApp, { localCache: memoryLocalCache() });
  } catch {
    return dbId ? getFirestore(firebaseApp, dbId) : getFirestore(firebaseApp);
  }
}

export const auth: Auth = createPerTabAuth(app);
export const db: Firestore = createPerTabFirestore(app);
export const functions = getFunctions(app, configuredFunctionsRegion);

/**
 * Wait until this tab's isolated `browserSessionPersistence` Auth state has finished hydrating.
 */
export async function ensureAuthPersistence(): Promise<void> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
}

/**
 * Provisions a new Firebase Auth Email/Password user via a pure in-memory secondary App
 * so the currently signed-in Admin session (in this tab or any other tab) is never touched.
 */
export async function createStaffAuthAccount(
  email: string,
  password: string,
  displayName?: string
): Promise<{ uid: string; email: string }> {
  const appName = `staff_provisioner_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const secondaryApp = initializeApp(firebaseConfig, appName);
  const secondaryAuth = initializeAuth(secondaryApp, {
    persistence: inMemoryPersistence,
  });
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    if (displayName?.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim() }).catch(() => {});
    }
    return {
      uid: cred.user.uid,
      email: (cred.user.email || email).trim().toLowerCase(),
    };
  } finally {
    await signOut(secondaryAuth).catch(() => {});
    await deleteApp(secondaryApp).catch(() => {});
  }
}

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

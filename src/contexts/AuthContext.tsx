import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, ensureAuthPersistence, FIREBASE_PROJECT_ID } from '../firebase';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  fetchUserProfile,
  normalizeUserDoc,
  ServerSessionError,
  signOutHospital,
  syncOwnVerifiedEmail,
  verifyTabSessionWithServer,
} from '../services/authService';
import {
  backfillDoctorDirectoryAsAdmin,
  syncSelfDoctorDirectory,
} from '../services/doctorDirectoryService';
import { syncExistingPrescriptionsToLookupIndex } from '../services/patientLookupIndexSync';
import {
  getNormalizedAccountStatus,
  type HospitalUser,
  type StaffRole,
} from '../types';

export type AuthAccountState =
  | 'loading'
  | 'unauthenticated'
  | 'profile_missing'
  | 'pending_approval'
  | 'blocked'
  | 'active'
  | 'error';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: HospitalUser | null;
  accountState: AuthAccountState;
  effectiveRole: StaffRole | null;
  serverVerified: boolean;
  authReady: boolean;
  loading: boolean;
  firebaseOffline: boolean;
  authError: string | null;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function resolveAccountState(userProfile: HospitalUser | null): AuthAccountState {
  if (!userProfile) return 'profile_missing';
  const normalized = getNormalizedAccountStatus(userProfile);
  if (normalized === 'blocked') return 'blocked';
  if (normalized === 'pending' || userProfile.role === 'pending') return 'pending_approval';
  return 'active';
}

function formatUserProfileError(err: unknown, user: FirebaseUser): string {
  if (err instanceof ServerSessionError) {
    if (err.code === 'PERMISSION_DENIED_USER_DOC') {
      return `Firestore Security Rules trên dự án ${FIREBASE_PROJECT_ID} đang từ chối đọc users/${user.uid}. Vui lòng kiểm tra quyền truy cập hoặc triển khai lại file firestore.rules lên Firebase.`;
    }
    return err.message;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg === 'PERMISSION_DENIED_USER_DOC' ||
    msg.includes('permission-denied') ||
    msg.includes('Missing or insufficient permissions')
  ) {
    return `Firestore Security Rules trên dự án ${FIREBASE_PROJECT_ID} đang từ chối đọc users/${user.uid}. Vui lòng kiểm tra quyền truy cập hoặc triển khai lại file firestore.rules lên Firebase.`;
  }
  return extractFriendlyFirebaseError(err);
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<HospitalUser | null>(null);
  const [accountState, setAccountState] = useState<AuthAccountState>('loading');
  const [serverVerified, setServerVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [firebaseOffline, setFirebaseOffline] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const profileUnsubRef = useRef<(() => void) | null>(null);
  const authSeqRef = useRef(0);
  const lastServerVerifyAtRef = useRef(0);

  const clearProfileListener = useCallback(() => {
    if (profileUnsubRef.current) {
      profileUnsubRef.current();
      profileUnsubRef.current = null;
    }
  }, []);

  const attachLiveProfileListener = useCallback(
    (user: FirebaseUser, seqId: number) => {
      clearProfileListener();
      profileUnsubRef.current = onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (authSeqRef.current !== seqId) return;
          if (!snap.exists()) {
            setProfile(null);
            setAccountState('profile_missing');
            return;
          }
          const normalized = normalizeUserDoc(snap.data() as Partial<HospitalUser>, user.uid);
          setProfile(normalized);
          setAccountState(resolveAccountState(normalized));
        },
        (err) => {
          if (authSeqRef.current !== seqId) return;
          if (err.message?.includes('offline')) {
            setFirebaseOffline(true);
          }
          setAuthError(formatUserProfileError(err, user));
          setAccountState('error');
        }
      );
    },
    [clearProfileListener]
  );

  const verifyAndLoadUser = useCallback(
    async (user: FirebaseUser, seqId: number, forceRefreshToken = false) => {
      // Step 1: Verify this tab's Firebase ID token & RBAC document on the backend server
      const serverResult = await verifyTabSessionWithServer(user, forceRefreshToken);
      if (authSeqRef.current !== seqId) return;

      let loadedProfile: HospitalUser | null = null;
      let nextState: AuthAccountState = 'profile_missing';

      if (serverResult.verified) {
        loadedProfile = serverResult.profile;
        nextState = serverResult.accountState;
        lastServerVerifyAtRef.current = Date.now();
        setServerVerified(true);
      } else if (serverResult.fallbackToFirestoreRules) {
        // Static hosting fallback: Firestore Security Rules still enforce server-side JWT + RBAC
        loadedProfile = await fetchUserProfile(user.uid);
        if (authSeqRef.current !== seqId) return;
        nextState = resolveAccountState(loadedProfile);
        lastServerVerifyAtRef.current = Date.now();
        setServerVerified(true);
      } else {
        throw new ServerSessionError(
          'Phiên đăng nhập không vượt qua xác thực phía máy chủ.',
          'INVALID_SESSION',
          401
        );
      }

      setProfile(loadedProfile);
      setAccountState(nextState);
      setFirebaseOffline(false);
      setAuthReady(true);
      setLoading(false);

      // Step 2: Attach live Firestore listener strictly scoped to this tab's verified user
      attachLiveProfileListener(user, seqId);
    },
    [attachLiveProfileListener]
  );

  useEffect(() => {
    let active = true;
    let authUnsub: (() => void) | null = null;

    // Wait for this tab's isolated `browserSessionPersistence` to hydrate before attaching listeners
    ensureAuthPersistence().then(() => {
      if (!active) return;

      authUnsub = onAuthStateChanged(auth, async (user) => {
        const currentSeq = ++authSeqRef.current;
        clearProfileListener();

        setFirebaseUser(user);
        setAuthError(null);

        if (!user) {
          setProfile(null);
          setServerVerified(false);
          setAccountState('unauthenticated');
          setAuthReady(true);
          setLoading(false);
          return;
        }

        setLoading(true);
        setServerVerified(false);
        setAccountState('loading');

        try {
          await verifyAndLoadUser(user, currentSeq, false);
        } catch (err) {
          if (authSeqRef.current !== currentSeq) return;

          // If the server explicitly rejected the token (401), terminate ONLY this tab's session
          if (err instanceof ServerSessionError && err.status === 401) {
            await signOutHospital().catch(() => {});
            if (authSeqRef.current !== currentSeq) return;
            setFirebaseUser(null);
            setProfile(null);
            setServerVerified(false);
            setAccountState('unauthenticated');
            setAuthError(err.message);
            setAuthReady(true);
            setLoading(false);
            return;
          }

          if (err instanceof Error && err.message.includes('offline')) {
            setFirebaseOffline(true);
          }
          setAuthError(formatUserProfileError(err, user));
          setProfile(null);
          setServerVerified(false);
          setAccountState('error');
          setAuthReady(true);
          setLoading(false);
        }
      });
    });

    return () => {
      active = false;
      if (authUnsub) authUnsub();
      clearProfileListener();
    };
  }, [clearProfileListener, verifyAndLoadUser]);

  // Periodically re-verify ONLY this tab's own session with the server when returning to an idle tab
  useEffect(() => {
    const REVERIFY_INTERVAL_MS = 5 * 60 * 1000;
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const current = auth.currentUser;
      if (!current) return;
      if (Date.now() - lastServerVerifyAtRef.current < REVERIFY_INTERVAL_MS) return;

      const expectedUid = current.uid;
      void verifyTabSessionWithServer(current, false)
        .then((res) => {
          if (auth.currentUser?.uid !== expectedUid) return;
          if (res.verified) {
            lastServerVerifyAtRef.current = Date.now();
            setProfile(res.profile);
            setAccountState(res.accountState);
            setServerVerified(true);
          }
        })
        .catch(async (err) => {
          if (auth.currentUser?.uid !== expectedUid) return;
          if (err instanceof ServerSessionError && err.status === 401) {
            authSeqRef.current++;
            clearProfileListener();
            await signOutHospital().catch(() => {});
            setFirebaseUser(null);
            setProfile(null);
            setServerVerified(false);
            setAccountState('unauthenticated');
            setAuthError(err.message);
          }
        });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [clearProfileListener]);

  const refreshProfile = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    const currentSeq = ++authSeqRef.current;
    setLoading(true);
    setAuthError(null);
    try {
      await current.reload().catch(() => {});
      await verifyAndLoadUser(current, currentSeq, true);
    } catch (err) {
      if (authSeqRef.current !== currentSeq) return;
      if (err instanceof ServerSessionError && err.status === 401) {
        await signOutHospital().catch(() => {});
        setFirebaseUser(null);
        setProfile(null);
        setServerVerified(false);
        setAccountState('unauthenticated');
        setAuthError(err.message);
        setLoading(false);
        return;
      }
      setAuthError(formatUserProfileError(err, current));
      setServerVerified(false);
      setAccountState('error');
      setLoading(false);
    }
  }, [verifyAndLoadUser]);

  const logout = useCallback(async () => {
    authSeqRef.current++;
    clearProfileListener();
    setAuthError(null);
    // Signs out strictly THIS tab's `browserSessionPersistence` session; other tabs stay untouched
    await signOutHospital();
    setFirebaseUser(null);
    setProfile(null);
    setServerVerified(false);
    setAccountState('unauthenticated');
    setAuthReady(true);
    setLoading(false);
  }, [clearProfileListener]);

  const activeStaffRole: StaffRole | null =
    serverVerified && profile && accountState === 'active' && profile.role !== 'pending'
      ? (profile.role as StaffRole)
      : null;

  const effectiveRole: StaffRole | null = activeStaffRole;

  useEffect(() => {
    if (
      activeStaffRole &&
      profile?.uid &&
      (activeStaffRole === 'admin' ||
        activeStaffRole === 'doctor' ||
        activeStaffRole === 'pharmacist')
    ) {
      void syncExistingPrescriptionsToLookupIndex(activeStaffRole, profile.uid);
    }
  }, [activeStaffRole, profile?.uid]);

  useEffect(() => {
    if (!activeStaffRole || !profile?.uid) return;
    if (activeStaffRole === 'doctor') {
      void syncSelfDoctorDirectory(profile);
    } else if (activeStaffRole === 'admin') {
      void backfillDoctorDirectoryAsAdmin();
    }
  }, [activeStaffRole, profile]);

  useEffect(() => {
    if (!firebaseUser?.emailVerified || !firebaseUser.email || !profile?.uid) return;
    const authEmail = firebaseUser.email.trim().toLowerCase();
    const docEmail = (profile.email || '').trim().toLowerCase();
    if (authEmail && authEmail !== docEmail) {
      void syncOwnVerifiedEmail(firebaseUser.uid, authEmail).catch(() => {});
    }
  }, [firebaseUser?.uid, firebaseUser?.email, firebaseUser?.emailVerified, profile?.uid, profile?.email]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        accountState,
        effectiveRole,
        serverVerified,
        authReady,
        loading,
        firebaseOffline,
        authError,
        refreshProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

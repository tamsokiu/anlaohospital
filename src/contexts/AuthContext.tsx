import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, ensureAuthPersistence, FIREBASE_PROJECT_ID } from '../firebase';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  fetchUserProfile,
  normalizeUserDoc,
  signOutHospital,
  syncOwnVerifiedEmail,
} from '../services/authService';
import { syncExistingPrescriptionsToLookupIndex } from '../services/patientLookupIndexSync';
import {
  getNormalizedAccountStatus,
  type HospitalUser,
  type StaffRole,
  type UserRole,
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
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [firebaseOffline, setFirebaseOffline] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const profileUnsubRef = useRef<(() => void) | null>(null);
  const authSeqRef = useRef(0);

  const clearProfileListener = useCallback(() => {
    if (profileUnsubRef.current) {
      profileUnsubRef.current();
      profileUnsubRef.current = null;
    }
  }, []);

  const loadUserDocument = useCallback(
    async (user: FirebaseUser, seqId: number) => {
      const loaded = await fetchUserProfile(user.uid);
      if (authSeqRef.current !== seqId) return;

      setProfile(loaded);
      setAccountState(resolveAccountState(loaded));
      setFirebaseOffline(false);
      setAuthReady(true);
      setLoading(false);

      // Attach live listener ONLY after Firebase Auth state is verified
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

  useEffect(() => {
    let active = true;
    let authUnsub: (() => void) | null = null;

    // Wait for persistence setup before attaching onAuthStateChanged; NEVER query Firestore beforehand
    ensureAuthPersistence().then(() => {
      if (!active) return;

      authUnsub = onAuthStateChanged(auth, async (user) => {
        const currentSeq = ++authSeqRef.current;
        clearProfileListener();

        setFirebaseUser(user);
        setAuthError(null);

        if (!user) {
          setProfile(null);
          setAccountState('unauthenticated');
          setAuthReady(true);
          setLoading(false);
          return;
        }

        setLoading(true);
        setAccountState('loading');

        try {
          await loadUserDocument(user, currentSeq);
        } catch (err) {
          if (authSeqRef.current !== currentSeq) return;
          if (err instanceof Error && err.message.includes('offline')) {
            setFirebaseOffline(true);
          }
          setAuthError(formatUserProfileError(err, user));
          setProfile(null);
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
  }, [clearProfileListener, loadUserDocument]);

  const refreshProfile = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    const currentSeq = ++authSeqRef.current;
    setLoading(true);
    setAuthError(null);
    try {
      await current.reload().catch(() => {});
      await loadUserDocument(current, currentSeq);
    } catch (err) {
      setAuthError(formatUserProfileError(err, current));
      setAccountState('error');
      setLoading(false);
    }
  }, [loadUserDocument]);

  const logout = useCallback(async () => {
    authSeqRef.current++;
    clearProfileListener();
    setAuthError(null);
    await signOutHospital();
    setFirebaseUser(null);
    setProfile(null);
    setAccountState('unauthenticated');
    setAuthReady(true);
    setLoading(false);
  }, [clearProfileListener]);

  const activeStaffRole: StaffRole | null =
    profile && accountState === 'active' && profile.role !== 'pending'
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

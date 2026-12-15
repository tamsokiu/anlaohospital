import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, ensureAuthPersistence } from '../firebase';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { fetchUserProfile, normalizeUserDoc, signOutHospital } from '../services/authService';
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
  previewRole: StaffRole | null;
  setPreviewRole: (role: StaffRole | null) => void;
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
    if (!user.emailVerified) {
      return `Không đủ quyền đọc hồ sơ users/${user.uid} từ Firestore. Tài khoản Email/Mật khẩu hiện chưa xác minh email hoặc Firestore Rules trên dự án an-lao-hospital chưa được cập nhật (chạy: firebase deploy --only firestore:rules).`;
    }
    return `Firestore Security Rules trên dự án an-lao-hospital đang từ chối đọc users/${user.uid}. Vui lòng triển khai file firestore.rules mới lên Firebase.`;
  }
  return extractFriendlyFirebaseError(err);
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<HospitalUser | null>(null);
  const [accountState, setAccountState] = useState<AuthAccountState>('loading');
  const [previewRole, setPreviewRole] = useState<StaffRole | null>(null);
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
        setPreviewRole(null);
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
    setPreviewRole(null);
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

  const effectiveRole: StaffRole | null =
    activeStaffRole === 'admin' && previewRole ? previewRole : activeStaffRole;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        accountState,
        effectiveRole,
        previewRole,
        setPreviewRole: (r) => {
          if (activeStaffRole === 'admin') {
            setPreviewRole(r);
          }
        },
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

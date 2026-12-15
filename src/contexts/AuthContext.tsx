import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, testFirestoreConnection } from '../firebase/config';
import { extractFriendlyFirebaseError, handleFirestoreError, OperationType } from '../firebase/errors';
import { ensureUserProfile, signOutHospital } from '../services/authService';
import type { HospitalUser, UserRole } from '../types';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: HospitalUser | null;
  effectiveRole: UserRole | null;
  previewRole: UserRole | null;
  setPreviewRole: (role: UserRole | null) => void;
  authReady: boolean;
  loading: boolean;
  firebaseOffline: boolean;
  authError: string | null;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<HospitalUser | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [firebaseOffline, setFirebaseOffline] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    testFirestoreConnection().then((res) => {
      if (active && res.offline) {
        setFirebaseOffline(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let profileUnsub: (() => void) | null = null;

    const authUnsub = onAuthStateChanged(auth, async (user) => {
      if (profileUnsub) {
        profileUnsub();
        profileUnsub = null;
      }

      setFirebaseUser(user);
      setPreviewRole(null);
      setAuthError(null);

      if (!user) {
        setProfile(null);
        setAuthReady(true);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const ensured = await ensureUserProfile(user);
        setProfile(ensured);
        setAuthReady(true);
        setLoading(false);

        const userPath = `users/${user.uid}`;
        profileUnsub = onSnapshot(
          doc(db, 'users', user.uid),
          (snap) => {
            if (snap.exists()) {
              setProfile(snap.data() as HospitalUser);
            }
          },
          (err) => {
            try {
              handleFirestoreError(err, OperationType.GET, userPath);
            } catch (wrapped) {
              setAuthError(extractFriendlyFirebaseError(wrapped));
            }
          }
        );
      } catch (err) {
        setAuthError(extractFriendlyFirebaseError(err));
        setProfile(null);
        setAuthReady(true);
        setLoading(false);
      }
    });

    return () => {
      authUnsub();
      if (profileUnsub) profileUnsub();
    };
  }, []);

  const logout = async () => {
    setPreviewRole(null);
    await signOutHospital();
  };

  const effectiveRole: UserRole | null =
    profile?.role === 'admin' && previewRole ? previewRole : profile?.role ?? null;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        effectiveRole,
        previewRole,
        setPreviewRole: (r) => {
          if (profile?.role === 'admin') {
            setPreviewRole(r);
          }
        },
        authReady,
        loading,
        firebaseOffline,
        authError,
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

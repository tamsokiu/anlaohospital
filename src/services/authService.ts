import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, ensureAuthPersistence, googleProvider } from '../firebase';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import {
  getNormalizedAccountStatus,
  type HospitalUser,
  type UserInvite,
  type UserRole,
} from '../types';
import { emailToInviteId } from '../utils/format';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';
import { createAuditLog } from './auditLogService';

export async function signInWithGoogle(): Promise<FirebaseUser> {
  await ensureAuthPersistence();
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithEmailPassword(email: string, password: string): Promise<FirebaseUser> {
  await ensureAuthPersistence();
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function registerWithEmailPassword(email: string, password: string): Promise<FirebaseUser> {
  await ensureAuthPersistence();
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await createPendingUserProfile(result.user);
  sendEmailVerification(result.user).catch(() => {});
  return result.user;
}

export async function sendCurrentUserEmailVerification(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Không tìm thấy phiên đăng nhập.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function signOutHospital(): Promise<void> {
  await signOut(auth);
}

export function normalizeUserDoc(raw: Partial<HospitalUser>, fallbackUid: string): HospitalUser {
  const role: UserRole =
    raw.role === 'admin' ||
    raw.role === 'doctor' ||
    raw.role === 'pharmacist' ||
    raw.role === 'manager' ||
    raw.role === 'pending'
      ? raw.role
      : 'pending';

  const isBlocked = raw.isBlocked === true || raw.status === 'blocked';
  const status = getNormalizedAccountStatus({
    role,
    status: raw.status,
    isBlocked,
    isActive: typeof raw.isActive === 'boolean' ? raw.isActive : raw.status === 'active',
  });
  const isActive = status === 'active' && !isBlocked && role !== 'pending';

  return {
    uid: raw.uid || fallbackUid,
    email: raw.email || '',
    displayName: raw.displayName || 'Nhân viên',
    role,
    status,
    isBlocked,
    staffCode: raw.staffCode || '',
    department: raw.department || 'Chưa phân khoa',
    phone: raw.phone || '',
    avatarUrl: raw.avatarUrl || '',
    isActive,
    isDemo: Boolean(raw.isDemo),
    notificationsEnabled: raw.notificationsEnabled ?? true,
    createdAt: raw.createdAt as HospitalUser['createdAt'],
    updatedAt: raw.updatedAt as HospitalUser['updatedAt'],
  };
}

/**
 * Reads users/{uid} from Firestore without side effects (never auto-creates or overwrites on F5).
 */
export async function fetchUserProfile(uid: string): Promise<HospitalUser | null> {
  const userPath = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) {
      return null;
    }
    return normalizeUserDoc(snap.data() as Partial<HospitalUser>, uid);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : '';
    if (
      code.includes('permission-denied') ||
      msg.includes('permission-denied') ||
      msg.includes('Missing or insufficient permissions')
    ) {
      throw new Error('PERMISSION_DENIED_USER_DOC');
    }
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

/**
 * Explicitly creates a pending user profile (or activates an Admin-invited profile)
 * ONLY when requested by the user (registration or missing-profile request button) — NEVER on page reload.
 * Never grants Admin automatically.
 */
export async function createPendingUserProfile(firebaseUser: FirebaseUser): Promise<HospitalUser> {
  const userPath = `users/${firebaseUser.uid}`;
  try {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const existing = await getDoc(userRef);
    if (existing.exists()) {
      return normalizeUserDoc(existing.data() as Partial<HospitalUser>, firebaseUser.uid);
    }

    const email = (firebaseUser.email ?? '').trim().toLowerCase();
    let assignedRole: UserRole = 'pending';
    let assignedStatus: 'pending' | 'active' | 'blocked' = 'pending';
    let assignedActive = false;
    let assignedStaffCode = `NV-${firebaseUser.uid.slice(0, 6).toUpperCase()}`;
    let assignedDept = 'Chưa phân khoa';
    let assignedName = firebaseUser.displayName || email.split('@')[0] || 'Nhân viên mới';

    // Only accept pre-provisioned Admin invite if email is verified and invite is NOT auto-admin
    if (email && firebaseUser.emailVerified) {
      try {
        const inviteId = emailToInviteId(email);
        const inviteSnap = await getDoc(doc(db, 'userInvites', inviteId));
        if (inviteSnap.exists()) {
          const invite = inviteSnap.data() as UserInvite;
          if (invite.email.toLowerCase() === email && invite.role !== 'admin') {
            assignedRole = invite.role;
            assignedStaffCode = invite.staffCode || assignedStaffCode;
            assignedDept = invite.department || assignedDept;
            assignedName = invite.displayName || assignedName;
            assignedActive = Boolean(invite.isActive);
            assignedStatus = assignedActive ? 'active' : 'blocked';
          }
        }
      } catch {
        // Ignore invite lookup error if none exists
      }
    }

    const newProfilePayload = {
      uid: firebaseUser.uid,
      email: clampString(
        firebaseUser.email ?? `${firebaseUser.uid}@anlao.local`,
        BLUEPRINT_LIMITS.EMAIL_MAX
      ),
      displayName: clampString(assignedName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      role: assignedRole,
      status: assignedStatus,
      isBlocked: false,
      staffCode: clampString(assignedStaffCode, BLUEPRINT_LIMITS.STAFF_CODE_MAX),
      department: clampString(assignedDept, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      phone: '',
      avatarUrl: clampString(firebaseUser.photoURL ?? '', 500),
      isActive: assignedActive,
      isDemo: false,
      notificationsEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, newProfilePayload);
    const createdSnap = await getDoc(userRef);
    return normalizeUserDoc(createdSnap.data() as Partial<HospitalUser>, firebaseUser.uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function updateOwnProfile(
  user: HospitalUser,
  updates: {
    displayName: string;
    phone: string;
    department: string;
    notificationsEnabled: boolean;
  }
): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      displayName: clampString(updates.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      phone: clampString(updates.phone, BLUEPRINT_LIMITS.PHONE_MAX),
      department: clampString(updates.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      notificationsEnabled: Boolean(updates.notificationsEnabled),
      updatedAt: serverTimestamp(),
    });
    await createAuditLog({
      actorId: user.uid,
      actorName: updates.displayName,
      actorRole: user.role,
      action: 'UPDATE_PROFILE',
      targetType: 'user',
      targetId: user.uid,
      details: 'Cập nhật thông tin hồ sơ cá nhân',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function changeUserPassword(currentPassword: string, newPassword: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Không tìm thấy phiên đăng nhập.');
  }
  const hasPasswordProvider = currentUser.providerData.some((p) => p.providerId === 'password');
  if (!hasPasswordProvider) {
    throw new Error('Tài khoản đang sử dụng Đăng nhập Google. Vui lòng quản lý mật khẩu qua tài khoản Google.');
  }
  if (!currentUser.email) {
    throw new Error('Tài khoản không có email hợp lệ.');
  }
  const cred = EmailAuthProvider.credential(currentUser.email, currentPassword);
  await reauthenticateWithCredential(currentUser, cred);
  await updatePassword(currentUser, newPassword);
}

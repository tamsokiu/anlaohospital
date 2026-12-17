import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  verifyBeforeUpdateEmail,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, getDocFromServer, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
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

export interface ServerSessionVerificationResult {
  verified: boolean;
  uid: string;
  email: string;
  emailVerified: boolean;
  accountState: 'active' | 'pending_approval' | 'blocked' | 'profile_missing';
  role: UserRole | null;
  profile: HospitalUser | null;
  /** True when backend route is unavailable (e.g. static hosting without server.ts) */
  fallbackToFirestoreRules?: boolean;
}

export class ServerSessionError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'ServerSessionError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Verifies the current tab's Firebase Auth ID token and Firestore RBAC profile on the backend server.
 * Uses `X-Firebase-Auth-Token` (avoiding Cloud Run proxy interception of `Authorization: Bearer` JWTs)
 * with zero shared cookies or localStorage, so each browser tab verifies independently.
 */
export async function verifyTabSessionWithServer(
  firebaseUser: FirebaseUser,
  forceRefreshToken = false
): Promise<ServerSessionVerificationResult> {
  const idToken = await firebaseUser.getIdToken(forceRefreshToken);
  const fallbackResult: ServerSessionVerificationResult = {
    verified: false,
    uid: firebaseUser.uid,
    email: firebaseUser.email || '',
    emailVerified: firebaseUser.emailVerified,
    accountState: 'profile_missing',
    role: null,
    profile: null,
    fallbackToFirestoreRules: true,
  };

  let res: Response;
  try {
    res = await fetch('/api/auth/verify-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Firebase-Auth-Token': idToken,
      },
      cache: 'no-store',
    });
  } catch {
    // Express route unreachable — fall back to live server-side Firestore verification (getDocFromServer)
    return fallbackResult;
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    // Non-JSON response (e.g. static hosting SPA rewrite / 405 / proxy page) — verify live via Firestore servers
    return fallbackResult;
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    return fallbackResult;
  }

  // Only treat as authoritative Express API verdict if produced by our auth verifier endpoint
  if (body.source !== 'anlao-auth-verifier') {
    return fallbackResult;
  }

  if (res.status === 401) {
    throw new ServerSessionError(
      typeof body.error === 'string' && body.error
        ? body.error
        : 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
      typeof body.code === 'string' ? body.code : 'INVALID_SESSION',
      401
    );
  }

  if (res.status === 403) {
    const code = typeof body.code === 'string' ? body.code : 'PERMISSION_DENIED_USER_DOC';
    throw new ServerSessionError(
      typeof body.error === 'string' && body.error
        ? body.error
        : 'Không đủ quyền đọc hồ sơ người dùng.',
      code,
      403
    );
  }

  if (!res.ok) {
    // Transient 5xx from Express upstream lookup — fall back to direct live Firestore server verification
    return fallbackResult;
  }

  const rawProfile =
    body.profile && typeof body.profile === 'object'
      ? normalizeUserDoc(body.profile as Partial<HospitalUser>, firebaseUser.uid)
      : null;

  const accountState =
    body.accountState === 'active' ||
    body.accountState === 'pending_approval' ||
    body.accountState === 'blocked' ||
    body.accountState === 'profile_missing'
      ? body.accountState
      : 'profile_missing';

  return {
    verified: body.verified === true,
    uid: typeof body.uid === 'string' ? body.uid : firebaseUser.uid,
    email: typeof body.email === 'string' ? body.email : firebaseUser.email || '',
    emailVerified: Boolean(body.emailVerified),
    accountState,
    role: rawProfile?.role ?? null,
    profile: rawProfile,
  };
}

export function normalizeUserDoc(raw: Partial<HospitalUser>, fallbackUid: string): HospitalUser {
  const role: UserRole =
    raw.role === 'admin' ||
    raw.role === 'doctor' ||
    raw.role === 'pharmacist' ||
    raw.role === 'manager' ||
    raw.role === 'receptionist' ||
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
 * Reads users/{uid} directly from Cloud Firestore server (never stale cache), verifying this tab's
 * Firebase Auth JWT server-side via Firestore Security Rules without side effects.
 */
export async function fetchUserProfile(uid: string): Promise<HospitalUser | null> {
  const userPath = `users/${uid}`;
  try {
    const snap = await getDocFromServer(doc(db, 'users', uid));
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
    avatarUrl?: string;
  }
): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const payload: Record<string, unknown> = {
      displayName: clampString(updates.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      phone: clampString(updates.phone, BLUEPRINT_LIMITS.PHONE_MAX),
      department: clampString(updates.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      notificationsEnabled: Boolean(updates.notificationsEnabled),
      updatedAt: serverTimestamp(),
    };
    if (updates.avatarUrl !== undefined) {
      payload.avatarUrl = clampString(updates.avatarUrl, BLUEPRINT_LIMITS.AVATAR_URL_MAX);
    }
    await updateDoc(doc(db, 'users', user.uid), payload);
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

export async function updateOwnAvatar(user: HospitalUser, avatarUrl: string): Promise<void> {
  const path = `users/${user.uid}`;
  const cleanUrl = clampString(avatarUrl, BLUEPRINT_LIMITS.AVATAR_URL_MAX);
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      avatarUrl: cleanUrl,
      updatedAt: serverTimestamp(),
    });
    await createAuditLog({
      actorId: user.uid,
      actorName: user.displayName,
      actorRole: user.role,
      action: 'UPDATE_AVATAR',
      targetType: 'user',
      targetId: user.uid,
      details: cleanUrl ? 'Cập nhật ảnh đại diện cá nhân' : 'Khôi phục ảnh đại diện mặc định',
    }).catch(() => {});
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

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function requestOwnEmailChange(
  user: HospitalUser,
  currentPassword: string,
  newEmail: string
): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Không tìm thấy phiên đăng nhập.');
  }
  const hasPasswordProvider = currentUser.providerData.some((p) => p.providerId === 'password');
  if (!hasPasswordProvider) {
    throw new Error(
      'Tài khoản đang dùng Đăng nhập Google nên không thể đổi email trực tiếp tại đây. Hãy liên hệ Admin để chuyển phân quyền sang email Google mới.'
    );
  }
  if (!currentUser.email) {
    throw new Error('Tài khoản hiện tại chưa có email hợp lệ.');
  }

  const normalizedNew = newEmail.trim().toLowerCase();
  if (!BASIC_EMAIL_REGEX.test(normalizedNew) || normalizedNew.length > BLUEPRINT_LIMITS.EMAIL_MAX) {
    throw new Error('Địa chỉ email mới không hợp lệ.');
  }
  if (normalizedNew === currentUser.email.trim().toLowerCase()) {
    throw new Error('Email mới phải khác với email đăng nhập hiện tại.');
  }

  const cred = EmailAuthProvider.credential(currentUser.email, currentPassword);
  await reauthenticateWithCredential(currentUser, cred);
  await verifyBeforeUpdateEmail(currentUser, normalizedNew);

  await createAuditLog({
    actorId: user.uid,
    actorName: user.displayName,
    actorRole: user.role,
    action: 'REQUEST_SELF_EMAIL_CHANGE',
    targetType: 'user',
    targetId: user.uid,
    details: `Yêu cầu xác minh đổi email đăng nhập từ ${currentUser.email} sang ${normalizedNew}`,
  }).catch(() => {});

  return normalizedNew;
}

export async function syncOwnVerifiedEmail(uid: string, verifiedEmail: string): Promise<void> {
  const normalized = clampString(verifiedEmail.trim().toLowerCase(), BLUEPRINT_LIMITS.EMAIL_MAX);
  if (!normalized) return;
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      email: normalized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

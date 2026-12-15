import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, BOOTSTRAP_ADMIN_EMAIL, db, googleProvider } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { HospitalUser, UserInvite, UserRole } from '../types';
import { emailToInviteId } from '../utils/format';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';
import { createAuditLog } from './auditLogService';

export async function signInWithGoogle(): Promise<FirebaseUser> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithEmailPassword(email: string, password: string): Promise<FirebaseUser> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function registerWithEmailPassword(email: string, password: string): Promise<FirebaseUser> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function signOutHospital(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfile(firebaseUser: FirebaseUser): Promise<HospitalUser> {
  const userPath = `users/${firebaseUser.uid}`;
  try {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const snap = await getDoc(userRef);

    if (snap.exists()) {
      return snap.data() as HospitalUser;
    }

    const email = (firebaseUser.email ?? '').trim().toLowerCase();
    let assignedRole: UserRole = 'doctor';
    let assignedStaffCode = `NV-${firebaseUser.uid.slice(0, 6).toUpperCase()}`;
    let assignedDept = 'Khoa Khám bệnh';
    let assignedName = firebaseUser.displayName || email.split('@')[0] || 'Nhân viên mới';
    let assignedActive = true;

    if (email === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() && firebaseUser.emailVerified) {
      assignedRole = 'admin';
      assignedStaffCode = 'ADM-001';
      assignedDept = 'Phòng Công nghệ thông tin';
    } else if (email) {
      try {
        const inviteId = emailToInviteId(email);
        const inviteSnap = await getDoc(doc(db, 'userInvites', inviteId));
        if (inviteSnap.exists()) {
          const invite = inviteSnap.data() as UserInvite;
          if (invite.email.toLowerCase() === email) {
            assignedRole = invite.role;
            assignedStaffCode = invite.staffCode || assignedStaffCode;
            assignedDept = invite.department || assignedDept;
            assignedName = invite.displayName || assignedName;
            assignedActive = invite.isActive;
          }
        }
      } catch {
        // Ignore invite lookup error if none exists
      }
    }

    const newProfile: Omit<HospitalUser, 'createdAt' | 'updatedAt'> & {
      createdAt: ReturnType<typeof serverTimestamp>;
      updatedAt: ReturnType<typeof serverTimestamp>;
    } = {
      uid: firebaseUser.uid,
      email: clampString(firebaseUser.email ?? `${firebaseUser.uid}@anlao.local`, BLUEPRINT_LIMITS.EMAIL_MAX),
      displayName: clampString(assignedName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      role: assignedRole,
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

    await setDoc(userRef, newProfile);
    const createdSnap = await getDoc(userRef);
    const created = createdSnap.data() as HospitalUser;

    await createAuditLog({
      actorId: created.uid,
      actorName: created.displayName,
      actorRole: created.role,
      action: 'LOGIN',
      targetType: 'auth',
      targetId: created.uid,
      details: `Khởi tạo hồ sơ và đăng nhập hệ thống (${created.email})`,
    });

    return created;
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

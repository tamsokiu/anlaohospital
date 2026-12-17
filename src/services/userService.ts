import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { createStaffAuthAccount, db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { HospitalUser, UserInvite, UserRole } from '../types';
import { emailToInviteId } from '../utils/format';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';
import { createAuditLog } from './auditLogService';
import { normalizeUserDoc } from './authService';
import { syncDoctorDirectoryByAdmin } from './doctorDirectoryService';
import { syncUserClaimsServerSide } from './patientLookupService';

const ROLE_STAFF_CODE_PREFIX: Record<UserRole, string> = {
  doctor: 'BS',
  pharmacist: 'DS',
  receptionist: 'TN',
  manager: 'QL',
  admin: 'AD',
  pending: 'NV',
};

const STAFF_CODE_FORMAT_REGEX = /^[A-Z0-9][A-Z0-9._-]{1,31}$/;

export function normalizeStaffCode(raw: string): string {
  return (raw || '')
    .replace(/[\u200B-\u200D\uFEFF\s]+/g, '')
    .replace(/[–—−]/g, '-')
    .toUpperCase();
}

export function validateStaffCodeFormat(raw: string): string {
  const normalized = normalizeStaffCode(raw);
  if (!normalized) {
    return '';
  }
  if (normalized.length > BLUEPRINT_LIMITS.STAFF_CODE_MAX || !STAFF_CODE_FORMAT_REGEX.test(normalized)) {
    throw new Error(
      `Mã nhân viên không hợp lệ (2–${BLUEPRINT_LIMITS.STAFF_CODE_MAX} ký tự, chỉ gồm chữ cái không dấu, chữ số và dấu - . _).`
    );
  }
  return normalized;
}

export interface StaffCodeConflict {
  source: 'user' | 'invite';
  id: string;
  staffCode: string;
  displayName: string;
  email: string;
}

export function findStaffCodeConflictInList(
  rawCode: string,
  users: Pick<HospitalUser, 'uid' | 'staffCode' | 'displayName' | 'email'>[],
  invites: Pick<UserInvite, 'id' | 'staffCode' | 'displayName' | 'email'>[] = [],
  options?: { excludeUid?: string; excludeInviteId?: string }
): StaffCodeConflict | null {
  const targetKey = normalizeStaffCode(rawCode);
  if (!targetKey) return null;

  for (const u of users) {
    if (options?.excludeUid && u.uid === options.excludeUid) continue;
    if (normalizeStaffCode(u.staffCode || '') === targetKey) {
      return {
        source: 'user',
        id: u.uid,
        staffCode: u.staffCode || targetKey,
        displayName: u.displayName || 'Nhân sự',
        email: u.email || '',
      };
    }
  }

  for (const inv of invites) {
    if (options?.excludeInviteId && inv.id === options.excludeInviteId) continue;
    if (normalizeStaffCode(inv.staffCode || '') === targetKey) {
      return {
        source: 'invite',
        id: inv.id,
        staffCode: inv.staffCode || targetKey,
        displayName: inv.displayName || 'Hồ sơ chờ kích hoạt',
        email: inv.email || '',
      };
    }
  }

  return null;
}

export function generateUniqueStaffCode(
  role: UserRole,
  users: Pick<HospitalUser, 'staffCode'>[],
  invites: Pick<UserInvite, 'staffCode'>[] = []
): string {
  const prefix = ROLE_STAFF_CODE_PREFIX[role] || 'NV';
  const used = new Set<string>();
  let maxNum = 0;
  const prefixRegex = new RegExp(`^${prefix}-(\\d+)$`);

  const register = (raw?: string) => {
    const norm = normalizeStaffCode(raw || '');
    if (!norm) return;
    used.add(norm);
    const match = norm.match(prefixRegex);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  };

  for (const u of users) register(u.staffCode);
  for (const inv of invites) register(inv.staffCode);

  let nextNum = maxNum + 1;
  while (nextNum < 100000) {
    const candidate = `${prefix}-${String(nextNum).padStart(3, '0')}`;
    if (!used.has(candidate)) {
      return candidate;
    }
    nextNum += 1;
  }

  return `${prefix}-${Date.now().toString().slice(-5)}`;
}

async function fetchLiveStaffDirectoryForUniqueness(): Promise<{
  users: HospitalUser[];
  invites: UserInvite[];
}> {
  const [usersSnap, invitesSnap] = await Promise.all([
    getDocs(query(collection(db, 'users'), limit(500))),
    getDocs(query(collection(db, 'userInvites'), limit(200))),
  ]);

  const users = usersSnap.docs.map((d) => normalizeUserDoc(d.data() as Partial<HospitalUser>, d.id));
  const invites = invitesSnap.docs.map((d) => d.data() as UserInvite);
  return { users, invites };
}

function formatDuplicateStaffCodeError(code: string, conflict: StaffCodeConflict): string {
  const ownerLabel =
    conflict.source === 'invite'
      ? `hồ sơ chờ kích hoạt ${conflict.displayName}${conflict.email ? ` (${conflict.email})` : ''}`
      : `nhân sự ${conflict.displayName}${conflict.email ? ` (${conflict.email})` : ''}`;
  return `Mã nhân viên "${code}" đã được sử dụng bởi ${ownerLabel}. Vui lòng chọn mã nhân viên khác.`;
}

export function subscribeUsers(
  onData: (users: HospitalUser[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => normalizeUserDoc(d.data() as Partial<HospitalUser>, d.id)));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeUserInvites(
  onData: (invites: UserInvite[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'userInvites';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as UserInvite));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function createStaffAccountByAdmin(
  actor: HospitalUser,
  input: {
    email: string;
    password: string;
    displayName: string;
    role: UserRole;
    staffCode: string;
    department: string;
    phone?: string;
  },
  existingUsers: HospitalUser[] = []
): Promise<{ uid: string; email: string; staffCode: string }> {
  const normalizedEmail = validateStaffEmail(input.email);
  const displayName = input.displayName.trim();
  if (!displayName) {
    throw new Error('Vui lòng nhập họ và tên nhân sự.');
  }
  if (!input.password || input.password.length < 6) {
    throw new Error('Mật khẩu đăng nhập phải có ít nhất 6 ký tự.');
  }
  if (input.role === 'pending') {
    throw new Error('Vui lòng chọn một vai trò nhân sự hợp lệ.');
  }

  const rawRequestedCode = validateStaffCodeFormat(input.staffCode);

  // Authoritative live check against Firestore BEFORE creating a Firebase Auth account
  const { users: liveUsers, invites: liveInvites } = await fetchLiveStaffDirectoryForUniqueness();
  const mergedUsersMap = new Map<string, HospitalUser>();
  for (const u of existingUsers) mergedUsersMap.set(u.uid, u);
  for (const u of liveUsers) mergedUsersMap.set(u.uid, u);
  const allUsers = Array.from(mergedUsersMap.values());

  const duplicateUser = allUsers.find(
    (u) => u.email.trim().toLowerCase() === normalizedEmail
  );
  if (duplicateUser) {
    throw new Error(
      `Email ${normalizedEmail} đã tồn tại trên hệ thống (nhân sự: ${duplicateUser.displayName}).`
    );
  }

  let resolvedStaffCode = rawRequestedCode;
  if (resolvedStaffCode) {
    const codeConflict = findStaffCodeConflictInList(resolvedStaffCode, allUsers, liveInvites);
    if (codeConflict) {
      throw new Error(formatDuplicateStaffCodeError(resolvedStaffCode, codeConflict));
    }
  } else {
    resolvedStaffCode = generateUniqueStaffCode(input.role, allUsers, liveInvites);
  }

  const createdAuth = await createStaffAuthAccount(normalizedEmail, input.password, displayName);
  const path = `users/${createdAuth.uid}`;

  try {
    await setDoc(doc(db, 'users', createdAuth.uid), {
      uid: createdAuth.uid,
      email: clampString(createdAuth.email, BLUEPRINT_LIMITS.EMAIL_MAX),
      displayName: clampString(displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      role: input.role,
      status: 'active',
      isBlocked: false,
      staffCode: clampString(resolvedStaffCode, BLUEPRINT_LIMITS.STAFF_CODE_MAX),
      department: clampString(input.department.trim(), BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      phone: clampString((input.phone || '').trim(), BLUEPRINT_LIMITS.PHONE_MAX),
      avatarUrl: '',
      isActive: true,
      isDemo: false,
      notificationsEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await syncUserClaimsServerSide({
      uid: createdAuth.uid,
      role: input.role,
      isActive: true,
    });

    await syncDoctorDirectoryByAdmin({
      uid: createdAuth.uid,
      displayName,
      department: input.department.trim(),
      role: input.role,
      isActive: true,
    });

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'CREATE_USER',
      targetType: 'user',
      targetId: createdAuth.uid,
      details: `Cấp tài khoản Email/Mật khẩu cho ${displayName} (${createdAuth.email}) - Mã NV: ${resolvedStaffCode} - Vai trò: ${input.role}`,
    });

    return { ...createdAuth, staffCode: resolvedStaffCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createStaffInvite(
  actor: HospitalUser,
  input: {
    email: string;
    displayName: string;
    role: UserRole;
    staffCode: string;
    department: string;
    isActive: boolean;
  }
): Promise<string> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const id = emailToInviteId(normalizedEmail);
  const path = `userInvites/${id}`;
  let opType = OperationType.CREATE;
  try {
    const normalizedCode = validateStaffCodeFormat(input.staffCode);
    const { users: liveUsers, invites: liveInvites } = await fetchLiveStaffDirectoryForUniqueness();
    const resolvedStaffCode =
      normalizedCode || generateUniqueStaffCode(input.role, liveUsers, liveInvites);

    const codeConflict = findStaffCodeConflictInList(resolvedStaffCode, liveUsers, liveInvites, {
      excludeInviteId: id,
    });
    if (codeConflict) {
      throw new Error(formatDuplicateStaffCodeError(resolvedStaffCode, codeConflict));
    }

    const inviteRef = doc(db, 'userInvites', id);
    const existingSnap = await getDoc(inviteRef);

    if (existingSnap.exists()) {
      opType = OperationType.UPDATE;
      await updateDoc(inviteRef, {
        displayName: clampString(input.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        role: input.role,
        staffCode: clampString(resolvedStaffCode, BLUEPRINT_LIMITS.STAFF_CODE_MAX),
        department: clampString(input.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
        isActive: Boolean(input.isActive),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(inviteRef, {
        id,
        email: clampString(normalizedEmail, BLUEPRINT_LIMITS.EMAIL_MAX),
        displayName: clampString(input.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        role: input.role,
        staffCode: clampString(resolvedStaffCode, BLUEPRINT_LIMITS.STAFF_CODE_MAX),
        department: clampString(input.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
        isActive: Boolean(input.isActive),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: existingSnap.exists() ? 'UPDATE_USER_INVITE' : 'CREATE_USER',
      targetType: 'user',
      targetId: id,
      details: `${existingSnap.exists() ? 'Cập nhật' : 'Khởi tạo'} phân quyền nhân sự ${input.displayName} (${normalizedEmail}) - Mã NV: ${resolvedStaffCode} - Vai trò: ${input.role}`,
    });

    return id;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Mã nhân viên') || error.message.includes('đã được sử dụng'))
    ) {
      throw error;
    }
    handleFirestoreError(error, opType, path);
  }
}

export async function deleteStaffInvite(actor: HospitalUser, invite: UserInvite): Promise<void> {
  const path = `userInvites/${invite.id}`;
  try {
    await deleteDoc(doc(db, 'userInvites', invite.id));
    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'DELETE_USER_INVITE',
      targetType: 'user',
      targetId: invite.id,
      details: `Xóa hồ sơ chờ kích hoạt ${invite.email}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateUserByAdmin(
  actor: HospitalUser,
  targetUid: string,
  updates: {
    displayName: string;
    role: UserRole;
    staffCode: string;
    department: string;
    phone: string;
    isActive: boolean;
    avatarUrl?: string;
  }
): Promise<void> {
  const path = `users/${targetUid}`;
  const isPending = updates.role === 'pending';
  const nextActive = !isPending && Boolean(updates.isActive);
  const nextBlocked = !isPending && !updates.isActive;
  const nextStatus = nextBlocked ? 'blocked' : isPending ? 'pending' : 'active';

  const normalizedStaffCode = validateStaffCodeFormat(updates.staffCode);
  if (normalizedStaffCode) {
    const { users: liveUsers, invites: liveInvites } = await fetchLiveStaffDirectoryForUniqueness();
    const codeConflict = findStaffCodeConflictInList(
      normalizedStaffCode,
      liveUsers,
      liveInvites,
      { excludeUid: targetUid }
    );
    if (codeConflict) {
      throw new Error(formatDuplicateStaffCodeError(normalizedStaffCode, codeConflict));
    }
  }

  try {
    const payload: Record<string, unknown> = {
      displayName: clampString(updates.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      role: updates.role,
      status: nextStatus,
      isBlocked: nextBlocked,
      staffCode: clampString(normalizedStaffCode, BLUEPRINT_LIMITS.STAFF_CODE_MAX),
      department: clampString(updates.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      phone: clampString(updates.phone, BLUEPRINT_LIMITS.PHONE_MAX),
      isActive: nextActive,
      updatedAt: serverTimestamp(),
    };
    if (updates.avatarUrl !== undefined) {
      payload.avatarUrl = clampString(updates.avatarUrl, BLUEPRINT_LIMITS.AVATAR_URL_MAX);
    }
    await updateDoc(doc(db, 'users', targetUid), payload);

    if (updates.role !== 'pending') {
      await syncUserClaimsServerSide({
        uid: targetUid,
        role: updates.role,
        isActive: nextActive,
      });
    }

    await syncDoctorDirectoryByAdmin({
      uid: targetUid,
      displayName: updates.displayName,
      department: updates.department,
      role: updates.role,
      isActive: nextActive,
    });

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'UPDATE_USER',
      targetType: 'user',
      targetId: targetUid,
      details: `Cập nhật tài khoản ${updates.displayName}: mã NV=${normalizedStaffCode || '—'}, vai trò=${updates.role}, trạng thái=${nextStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleUserActiveStatus(
  actor: HospitalUser,
  targetUser: HospitalUser
): Promise<void> {
  const nextBlocked = targetUser.isBlocked === true ? false : targetUser.isActive;
  const nextActive = !nextBlocked && targetUser.role !== 'pending';
  const nextStatus = nextBlocked ? 'blocked' : targetUser.role === 'pending' ? 'pending' : 'active';
  const path = `users/${targetUser.uid}`;
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      isActive: nextActive,
      isBlocked: nextBlocked,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    if (targetUser.role !== 'pending') {
      await syncUserClaimsServerSide({
        uid: targetUser.uid,
        role: targetUser.role,
        isActive: nextActive,
      });
    }

    await syncDoctorDirectoryByAdmin({
      uid: targetUser.uid,
      displayName: targetUser.displayName,
      department: targetUser.department,
      role: targetUser.role,
      isActive: nextActive,
    });

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'TOGGLE_USER_STATUS',
      targetType: 'user',
      targetId: targetUser.uid,
      details: `${nextBlocked ? 'Khóa' : 'Mở khóa'} tài khoản ${targetUser.displayName} (${targetUser.email})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateStaffEmail(rawEmail: string): string {
  const normalized = rawEmail.trim().toLowerCase();
  if (!BASIC_EMAIL_REGEX.test(normalized) || normalized.length > BLUEPRINT_LIMITS.EMAIL_MAX) {
    throw new Error('Địa chỉ email không hợp lệ. Vui lòng kiểm tra lại định dạng email.');
  }
  return normalized;
}

export async function updateStaffInviteEmail(
  actor: HospitalUser,
  invite: UserInvite,
  newEmail: string,
  existingUsers: HospitalUser[] = []
): Promise<string> {
  const normalizedNew = validateStaffEmail(newEmail);
  const normalizedOld = invite.email.trim().toLowerCase();

  if (normalizedNew === normalizedOld) {
    throw new Error('Email mới phải khác với email hiện tại của hồ sơ chờ.');
  }

  const duplicateActiveUser = existingUsers.find(
    (u) => u.email.trim().toLowerCase() === normalizedNew && u.isActive && !u.isBlocked
  );
  if (duplicateActiveUser) {
    throw new Error(
      `Email ${normalizedNew} hiện đang thuộc tài khoản hoạt động của ${duplicateActiveUser.displayName}.`
    );
  }

  const newId = emailToInviteId(normalizedNew);
  const newPath = `userInvites/${newId}`;

  try {
    const newInviteRef = doc(db, 'userInvites', newId);
    const existingNew = await getDoc(newInviteRef);
    if (existingNew.exists()) {
      throw new Error(
        `Email ${normalizedNew} đã có trong danh sách hồ sơ chờ kích hoạt. Vui lòng chọn email khác hoặc xóa hồ sơ trùng trước.`
      );
    }

    await setDoc(newInviteRef, {
      id: newId,
      email: clampString(normalizedNew, BLUEPRINT_LIMITS.EMAIL_MAX),
      displayName: clampString(invite.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      role: invite.role,
      staffCode: clampString(invite.staffCode, BLUEPRINT_LIMITS.STAFF_CODE_MAX),
      department: clampString(invite.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      isActive: Boolean(invite.isActive),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await deleteDoc(doc(db, 'userInvites', invite.id));

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'CHANGE_INVITE_EMAIL',
      targetType: 'user',
      targetId: newId,
      details: `Đổi email hồ sơ chờ kích hoạt của ${invite.displayName}: ${normalizedOld} -> ${normalizedNew}`,
    });

    return newId;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Firestore Error') && !error.message.includes('permission-denied')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, newPath);
  }
}

export async function transferUserLoginEmailByAdmin(
  actor: HospitalUser,
  targetUser: HospitalUser,
  input: {
    newEmail: string;
    newPassword: string;
    role: UserRole;
    lockOldAccount: boolean;
  },
  existingUsers: HospitalUser[] = []
): Promise<{ uid: string; newEmail: string; oldAccountLocked: boolean }> {
  const normalizedNew = validateStaffEmail(input.newEmail);
  const normalizedOld = targetUser.email.trim().toLowerCase();

  if (normalizedNew === normalizedOld) {
    throw new Error('Email đăng nhập mới phải khác email hiện tại của thành viên.');
  }

  if (!input.newPassword || input.newPassword.length < 6) {
    throw new Error('Mật khẩu cho email đăng nhập mới phải có ít nhất 6 ký tự.');
  }

  if (input.role === 'pending') {
    throw new Error('Vui lòng chọn một vai trò nhân sự hợp lệ.');
  }

  if (targetUser.uid === actor.uid && input.lockOldAccount) {
    throw new Error(
      'Không thể tự khóa tài khoản Quản trị đang đăng nhập. Hãy bỏ chọn khóa tài khoản cũ hoặc dùng mục Đổi email trong Cài đặt.'
    );
  }

  const duplicateUser = existingUsers.find(
    (u) => u.uid !== targetUser.uid && u.email.trim().toLowerCase() === normalizedNew
  );
  if (duplicateUser) {
    throw new Error(
      `Email ${normalizedNew} đã tồn tại trên hệ thống (nhân sự: ${duplicateUser.displayName}).`
    );
  }

  const createdAuth = await createStaffAuthAccount(
    normalizedNew,
    input.newPassword,
    targetUser.displayName
  );
  const newUserPath = `users/${createdAuth.uid}`;

  try {
    await setDoc(doc(db, 'users', createdAuth.uid), {
      uid: createdAuth.uid,
      email: clampString(createdAuth.email, BLUEPRINT_LIMITS.EMAIL_MAX),
      displayName: clampString(targetUser.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      role: input.role,
      status: 'active',
      isBlocked: false,
      staffCode: clampString(targetUser.staffCode, BLUEPRINT_LIMITS.STAFF_CODE_MAX),
      department: clampString(targetUser.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      phone: clampString(targetUser.phone || '', BLUEPRINT_LIMITS.PHONE_MAX),
      avatarUrl: clampString(targetUser.avatarUrl || '', BLUEPRINT_LIMITS.AVATAR_URL_MAX),
      isActive: true,
      isDemo: false,
      notificationsEnabled: targetUser.notificationsEnabled ?? true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await syncUserClaimsServerSide({
      uid: createdAuth.uid,
      role: input.role,
      isActive: true,
    });

    await syncDoctorDirectoryByAdmin({
      uid: createdAuth.uid,
      displayName: targetUser.displayName,
      department: targetUser.department,
      role: input.role,
      isActive: true,
    });

    const shouldLockOld = Boolean(input.lockOldAccount) && targetUser.uid !== actor.uid;
    if (shouldLockOld) {
      await updateDoc(doc(db, 'users', targetUser.uid), {
        isActive: false,
        isBlocked: true,
        status: 'blocked',
        updatedAt: serverTimestamp(),
      });

      if (targetUser.role !== 'pending') {
        await syncUserClaimsServerSide({
          uid: targetUser.uid,
          role: targetUser.role,
          isActive: false,
        });
      }

      await syncDoctorDirectoryByAdmin({
        uid: targetUser.uid,
        displayName: targetUser.displayName,
        department: targetUser.department,
        role: targetUser.role,
        isActive: false,
      });
    }

    if (normalizedOld) {
      const oldInviteId = emailToInviteId(normalizedOld);
      if (oldInviteId) {
        try {
          const oldInviteRef = doc(db, 'userInvites', oldInviteId);
          const oldSnap = await getDoc(oldInviteRef);
          if (oldSnap.exists()) {
            await deleteDoc(oldInviteRef);
          }
        } catch {
          // Ignore optional cleanup failure
        }
      }
    }

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'TRANSFER_USER_EMAIL',
      targetType: 'user',
      targetId: createdAuth.uid,
      details: `Đổi email đăng nhập cho ${targetUser.displayName}: ${normalizedOld} -> ${createdAuth.email} (Vai trò: ${input.role}${shouldLockOld ? ', đã khóa tài khoản cũ' : ', giữ tài khoản cũ'})`,
    });

    return {
      uid: createdAuth.uid,
      newEmail: createdAuth.email,
      oldAccountLocked: shouldLockOld,
    };
  } catch (error) {
    if (
      error instanceof Error &&
      !error.message.includes('Firestore Error') &&
      !error.message.includes('permission-denied')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, newUserPath);
  }
}

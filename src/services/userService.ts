import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { HospitalUser, UserInvite, UserRole } from '../types';
import { emailToInviteId } from '../utils/format';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';
import { createAuditLog } from './auditLogService';
import { normalizeUserDoc } from './authService';
import { syncUserClaimsServerSide } from './patientLookupService';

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
  try {
    await setDoc(doc(db, 'userInvites', id), {
      id,
      email: clampString(normalizedEmail, BLUEPRINT_LIMITS.EMAIL_MAX),
      displayName: clampString(input.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      role: input.role,
      staffCode: clampString(input.staffCode, BLUEPRINT_LIMITS.STAFF_CODE_MAX),
      department: clampString(input.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      isActive: Boolean(input.isActive),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'CREATE_USER',
      targetType: 'user',
      targetId: id,
      details: `Khởi tạo phân quyền nhân sự ${input.displayName} (${normalizedEmail}) - Vai trò: ${input.role}`,
    });

    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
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
  }
): Promise<void> {
  const path = `users/${targetUid}`;
  const isPending = updates.role === 'pending';
  const nextActive = !isPending && Boolean(updates.isActive);
  const nextBlocked = !isPending && !updates.isActive;
  const nextStatus = nextBlocked ? 'blocked' : isPending ? 'pending' : 'active';

  try {
    await updateDoc(doc(db, 'users', targetUid), {
      displayName: clampString(updates.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      role: updates.role,
      status: nextStatus,
      isBlocked: nextBlocked,
      staffCode: clampString(updates.staffCode, BLUEPRINT_LIMITS.STAFF_CODE_MAX),
      department: clampString(updates.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      phone: clampString(updates.phone, BLUEPRINT_LIMITS.PHONE_MAX),
      isActive: nextActive,
      updatedAt: serverTimestamp(),
    });

    if (updates.role !== 'pending') {
      await syncUserClaimsServerSide({
        uid: targetUid,
        role: updates.role,
        isActive: nextActive,
      });
    }

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'UPDATE_USER',
      targetType: 'user',
      targetId: targetUid,
      details: `Cập nhật tài khoản ${updates.displayName}: vai trò=${updates.role}, trạng thái=${nextStatus}`,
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

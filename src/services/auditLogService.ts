import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { AuditLog, AuditTargetType, UserRole } from '../types';
import { generateSafeId } from '../utils/format';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';

export interface CreateAuditLogInput {
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: AuditTargetType;
  targetId: string;
  details: string;
  isDemo?: boolean;
}

export async function createAuditLog(input: CreateAuditLogInput): Promise<void> {
  const id = generateSafeId('log');
  const path = `auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      actorId: input.actorId,
      actorName: clampString(input.actorName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Nhân viên',
      actorRole: input.actorRole,
      action: clampString(input.action, 60),
      targetType: input.targetType,
      targetId: clampString(input.targetId, 128) || 'system',
      details: clampString(input.details, BLUEPRINT_LIMITS.AUDIT_DETAILS_MAX) || 'Thao tác hệ thống',
      isDemo: Boolean(input.isDemo),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-blocking fallback log if permission or offline; still surface structured error for debug
    console.warn('Audit log write warning:', path, error);
  }
}

export function subscribeAuditLogs(
  onData: (logs: AuditLog[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'auditLogs';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as AuditLog);
      onData(items);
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

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { HospitalUser, UserRole } from '../types';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';

export interface DoctorDirectoryEntry {
  uid: string;
  displayName: string;
  department: string;
  isActive: boolean;
  updatedAt?: Timestamp | null;
}

const VALID_UNASSIGNED_DEPT = 'Chưa phân khoa';

function isAssignableDepartment(department: string): boolean {
  const trimmed = (department || '').trim();
  return trimmed.length > 0 && trimmed !== VALID_UNASSIGNED_DEPT;
}

/**
 * Subscribes to the non-PII public doctor directory (/doctorDirectory).
 * Used on Homepage booking and Reception intake to let users select a specific doctor within a department.
 */
export function subscribeDoctorDirectory(
  onData: (doctors: DoctorDirectoryEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'doctorDirectory';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => d.data() as DoctorDirectoryEntry)
        .filter((d) => d.isActive === true && isAssignableDepartment(d.department))
        .sort((a, b) => {
          const deptCmp = a.department.localeCompare(b.department, 'vi');
          if (deptCmp !== 0) return deptCmp;
          return a.displayName.localeCompare(b.displayName, 'vi');
        });
      onData(list);
    },
    (error) => {
      if (onError) {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError(wrapped as Error);
        }
      }
    }
  );
}

/**
 * Admin-side sync of a staff member into /doctorDirectory/{uid}.
 * Adds/updates active doctors; removes non-doctors or blocked/inactive doctors.
 */
export async function syncDoctorDirectoryByAdmin(input: {
  uid: string;
  displayName: string;
  department: string;
  role: UserRole;
  isActive: boolean;
}): Promise<void> {
  if (!input.uid) return;
  const ref = doc(db, 'doctorDirectory', input.uid);
  try {
    if (input.role === 'doctor' && input.isActive && isAssignableDepartment(input.department)) {
      await setDoc(ref, {
        uid: input.uid,
        displayName: clampString(input.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Bác sĩ',
        department: clampString(input.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
        isActive: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(ref).catch(() => {});
    }
  } catch (err) {
    console.warn('[DoctorDirectory] Admin sync skipped:', err);
  }
}

/**
 * Self-sync when an active doctor signs in or updates their own profile department/name.
 */
export async function syncSelfDoctorDirectory(profile: HospitalUser): Promise<void> {
  if (
    profile.role !== 'doctor' ||
    !profile.isActive ||
    profile.isBlocked ||
    !isAssignableDepartment(profile.department)
  ) {
    return;
  }

  try {
    await setDoc(doc(db, 'doctorDirectory', profile.uid), {
      uid: profile.uid,
      displayName: clampString(profile.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Bác sĩ',
      department: clampString(profile.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      isActive: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('[DoctorDirectory] Self sync skipped:', err);
  }
}

/**
 * One-time Admin backfill so all pre-existing active doctor accounts in /users
 * immediately appear in /doctorDirectory for department/doctor routing.
 */
let adminBackfillDone = false;

export async function backfillDoctorDirectoryAsAdmin(): Promise<void> {
  if (adminBackfillDone) return;
  adminBackfillDone = true;
  try {
    const [usersSnap, dirSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(200))),
      getDocs(query(collection(db, 'doctorDirectory'), limit(200))),
    ]);

    const existingMap = new Map<string, DoctorDirectoryEntry>();
    dirSnap.docs.forEach((d) => {
      existingMap.set(d.id, d.data() as DoctorDirectoryEntry);
    });

    const writes: Promise<unknown>[] = [];
    for (const userDoc of usersSnap.docs) {
      const u = userDoc.data() as Partial<HospitalUser>;
      const uid = u.uid || userDoc.id;
      const isActiveDoctor =
        u.role === 'doctor' &&
        u.isBlocked !== true &&
        (u.isActive === true || u.status === 'active') &&
        isAssignableDepartment(u.department || '');

      const existing = existingMap.get(uid);
      if (isActiveDoctor) {
        const cleanName = clampString(u.displayName || 'Bác sĩ', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
        const cleanDept = clampString(u.department || '', BLUEPRINT_LIMITS.DEPARTMENT_MAX);
        if (
          !existing ||
          existing.displayName !== cleanName ||
          existing.department !== cleanDept ||
          existing.isActive !== true
        ) {
          writes.push(
            setDoc(doc(db, 'doctorDirectory', uid), {
              uid,
              displayName: cleanName,
              department: cleanDept,
              isActive: true,
              updatedAt: serverTimestamp(),
            }).catch(() => {})
          );
        }
      } else if (existing) {
        writes.push(deleteDoc(doc(db, 'doctorDirectory', uid)).catch(() => {}));
      }
    }

    if (writes.length > 0) {
      await Promise.all(writes);
    }
  } catch (err) {
    adminBackfillDone = false;
    console.warn('[DoctorDirectory] Admin backfill skipped:', err);
  }
}

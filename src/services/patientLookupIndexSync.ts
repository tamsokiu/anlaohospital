import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import type { Prescription, PrescriptionItem, StaffRole } from '../types';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';

export function normalizePhoneVN(raw: string): string {
  const digits = (raw || '').replace(/[\s().-]/g, '');
  if (digits.startsWith('+84')) {
    return `0${digits.slice(3)}`;
  }
  if (digits.startsWith('84') && digits.length >= 10) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export function isValidVNPhone(normalized: string): boolean {
  return /^0\d{9,10}$/.test(normalized);
}

export function normalizeDobIso(raw: string): string {
  const trimmed = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

async function sha256HexBrowser(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface LookupHashSource {
  lookupCode: string;
  code: string;
  patientPhone?: string;
  contactPhone?: string;
}

export async function computePatientLookupHashes(source: LookupHashSource): Promise<string[]> {
  const phones = new Set<string>();
  const p1 = normalizePhoneVN(source.patientPhone || '');
  const p2 = normalizePhoneVN(source.contactPhone || '');
  if (isValidVNPhone(p1)) phones.add(p1);
  if (isValidVNPhone(p2)) phones.add(p2);

  if (phones.size === 0) return [];

  const cleanLookup = (source.lookupCode || '').trim().toUpperCase();
  const cleanCode = (source.code || '').trim().toUpperCase();
  const hashes = new Set<string>();

  for (const phone of phones) {
    if (cleanLookup && !cleanLookup.startsWith('BN-')) {
      hashes.add(await sha256HexBrowser(`ALH_LOOKUP_V2|${cleanLookup}|${phone}`));
    }
    if (cleanCode && !cleanCode.startsWith('BN-')) {
      hashes.add(await sha256HexBrowser(`ALH_CODE_V2|${cleanCode}|${phone}`));
    }
  }

  return Array.from(hashes);
}

function toIsoStringSafe(ts?: { toDate?: () => Date } | Date | string | null): string {
  if (!ts) return '';
  if (typeof ts === 'string') return ts.slice(0, 40);
  if (ts instanceof Date) return ts.toISOString();
  if (typeof ts.toDate === 'function') {
    try {
      return ts.toDate().toISOString();
    } catch {
      return '';
    }
  }
  return '';
}

export interface LookupIndexItemShape {
  id?: string;
  medicineId?: string;
  medicineCode?: string;
  medicineName: string;
  concentration: string;
  unit: string;
  dosage: string;
  frequency: string;
  route?: string;
  timing?: string;
  durationDays?: string;
  quantity: number;
  dispensedQuantity: number;
  note?: string;
}

export interface LookupIndexRxShape {
  id: string;
  code: string;
  lookupCode: string;
  prescriptionType?: 'C' | 'N' | 'H';
  facilityCode?: string;
  facilityName?: string;
  facilityAddress?: string;
  facilityPhone?: string;
  patientCode: string;
  patientName: string;
  patientIdNumber?: string;
  patientDob: string;
  patientWeight?: string;
  patientGender: 'Nam' | 'Nữ' | 'Khác';
  patientInsuranceCode?: string;
  patientAddress?: string;
  patientPhone?: string;
  guardianName?: string;
  department: string;
  doctorCode?: string;
  doctorName: string;
  diagnosis: string;
  status: 'pending' | 'processing' | 'dispensed' | 'cancelled';
  prescribedAt?: { toDate?: () => Date } | Date | string | null;
  dispensedAt?: { toDate?: () => Date } | Date | string | null;
  acceptedByName?: string;
  dispensedByName?: string;
  notes?: string;
  dietAdvice?: string;
  lifestyleAdvice?: string;
  followUpAdvice?: string;
  purchaseDeadline?: string;
  contactPhone?: string;
  treatmentBatch?: string;
  batchDateRange?: string;
  receiverName?: string;
  receiverIdNumber?: string;
  pharmacistNote?: string;
  isDemo?: boolean;
}

export function buildPatientLookupIndexPayload(
  lookupHash: string,
  rx: LookupIndexRxShape,
  items: LookupIndexItemShape[]
): Record<string, unknown> {
  const safeGender =
    rx.patientGender === 'Nam' || rx.patientGender === 'Nữ' || rx.patientGender === 'Khác'
      ? rx.patientGender
      : 'Nam';

  const mappedItems = items.slice(0, 50).map((it, idx) => ({
    id: clampString(it.id || `item_${idx + 1}`, 128),
    medicineId: clampString(it.medicineId || '', 128),
    medicineCode: clampString(it.medicineCode || '', BLUEPRINT_LIMITS.MED_CODE_MAX),
    medicineName: clampString(it.medicineName || '', BLUEPRINT_LIMITS.MED_NAME_MAX),
    concentration: clampString(it.concentration || '', BLUEPRINT_LIMITS.MED_CONCENTRATION_MAX),
    unit: clampString(it.unit || '', BLUEPRINT_LIMITS.MED_UNIT_MAX),
    dosage: clampString(it.dosage || '', BLUEPRINT_LIMITS.DOSAGE_MAX),
    frequency: clampString(it.frequency || '', BLUEPRINT_LIMITS.FREQUENCY_MAX),
    route: clampString(it.route || '', BLUEPRINT_LIMITS.ROUTE_MAX),
    timing: clampString(it.timing || '', BLUEPRINT_LIMITS.TIMING_MAX),
    durationDays: clampString(it.durationDays || '', BLUEPRINT_LIMITS.DURATION_MAX),
    quantity: Math.max(0, Number(it.quantity ?? 0)),
    dispensedQuantity: Math.max(0, Number(it.dispensedQuantity ?? 0)),
    note: clampString(it.note || '', BLUEPRINT_LIMITS.ITEM_NOTE_MAX),
  }));

  return {
    id: lookupHash,
    prescriptionId: rx.id,
    code: clampString(rx.code, 40),
    prescriptionType: rx.prescriptionType || 'C',
    facilityCode: clampString(rx.facilityCode || '', BLUEPRINT_LIMITS.FACILITY_CODE_MAX),
    facilityName:
      clampString(rx.facilityName || '', BLUEPRINT_LIMITS.FACILITY_NAME_MAX) ||
      'Bệnh viện Đa khoa Quốc tế An Lão',
    facilityAddress:
      !rx.facilityAddress || rx.facilityAddress.includes('189 Hoàng Thiết Tâm')
        ? 'Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng'
        : clampString(rx.facilityAddress, BLUEPRINT_LIMITS.FACILITY_ADDRESS_MAX),
    facilityPhone: clampString(rx.facilityPhone || '0225 3825 888', BLUEPRINT_LIMITS.PHONE_MAX),
    patientCode: clampString(rx.patientCode, BLUEPRINT_LIMITS.PATIENT_CODE_MAX) || 'BN',
    patientName: clampString(rx.patientName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX) || 'Bệnh nhân',
    patientIdNumber: clampString(rx.patientIdNumber || '', BLUEPRINT_LIMITS.PATIENT_ID_NUMBER_MAX),
    patientDob: clampString(rx.patientDob, BLUEPRINT_LIMITS.PATIENT_DOB_MAX),
    patientWeight: clampString(rx.patientWeight || '', BLUEPRINT_LIMITS.PATIENT_WEIGHT_MAX),
    patientGender: safeGender,
    patientInsuranceCode: clampString(
      rx.patientInsuranceCode || '',
      BLUEPRINT_LIMITS.PATIENT_INSURANCE_MAX
    ),
    patientAddress: clampString(rx.patientAddress || '', BLUEPRINT_LIMITS.PATIENT_ADDRESS_MAX),
    guardianName: clampString(rx.guardianName || '', BLUEPRINT_LIMITS.GUARDIAN_NAME_MAX),
    department: clampString(rx.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX) || 'Khoa Khám bệnh',
    doctorCode: clampString(rx.doctorCode || '', 40),
    doctorName: clampString(rx.doctorName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Bác sĩ',
    diagnosis: clampString(rx.diagnosis, BLUEPRINT_LIMITS.DIAGNOSIS_MAX) || 'Theo hồ sơ bệnh án',
    status: rx.status,
    prescribedAtIso: toIsoStringSafe(rx.prescribedAt) || new Date().toISOString(),
    dispensedAtIso: toIsoStringSafe(rx.dispensedAt),
    acceptedByName: clampString(rx.acceptedByName || '', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
    dispensedByName: clampString(rx.dispensedByName || '', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
    notes: clampString(rx.notes || '', BLUEPRINT_LIMITS.NOTES_MAX),
    dietAdvice: clampString(rx.dietAdvice || '', BLUEPRINT_LIMITS.ADVICE_MAX),
    lifestyleAdvice: clampString(rx.lifestyleAdvice || '', BLUEPRINT_LIMITS.ADVICE_MAX),
    followUpAdvice: clampString(rx.followUpAdvice || '', BLUEPRINT_LIMITS.FOLLOW_UP_MAX),
    purchaseDeadline: clampString(rx.purchaseDeadline || '', BLUEPRINT_LIMITS.PURCHASE_DEADLINE_MAX),
    contactPhone: clampString(
      rx.contactPhone || rx.patientPhone || rx.facilityPhone || '',
      BLUEPRINT_LIMITS.PHONE_MAX
    ),
    treatmentBatch: clampString(rx.treatmentBatch || '', BLUEPRINT_LIMITS.TREATMENT_BATCH_MAX),
    batchDateRange: clampString(rx.batchDateRange || '', BLUEPRINT_LIMITS.BATCH_DATE_RANGE_MAX),
    receiverName: clampString(rx.receiverName || '', BLUEPRINT_LIMITS.RECEIVER_NAME_MAX),
    receiverIdNumber: clampString(rx.receiverIdNumber || '', BLUEPRINT_LIMITS.PATIENT_ID_NUMBER_MAX),
    pharmacistNote: clampString(rx.pharmacistNote || '', BLUEPRINT_LIMITS.NOTES_MAX),
    items: mappedItems,
    isDemo: Boolean(rx.isDemo),
    updatedAt: serverTimestamp(),
  };
}

export async function syncPrescriptionLookupIndex(
  rx: LookupIndexRxShape,
  items: LookupIndexItemShape[]
): Promise<void> {
  try {
    const hashes = await computePatientLookupHashes({
      lookupCode: rx.lookupCode,
      code: rx.code,
      patientPhone: rx.patientPhone,
      contactPhone: rx.contactPhone,
    });
    if (hashes.length === 0) return;

    await Promise.all(
      hashes.map((h) =>
        setDoc(doc(db, 'patientLookupIndex', h), buildPatientLookupIndexPayload(h, rx, items))
      )
    );
  } catch {
    // Non-blocking mirror sync
  }
}

export async function syncPrescriptionLookupIndexById(prescriptionId: string): Promise<void> {
  try {
    const rxSnap = await getDoc(doc(db, 'prescriptions', prescriptionId));
    if (!rxSnap.exists()) return;
    const rx = rxSnap.data() as Prescription;
    const currentUid = auth.currentUser?.uid;
    const itemsQuery =
      currentUid && currentUid === rx.doctorId
        ? query(
            collection(db, 'prescriptionItems'),
            where('prescriptionId', '==', prescriptionId),
            where('doctorId', '==', rx.doctorId),
            limit(50)
          )
        : query(
            collection(db, 'prescriptionItems'),
            where('prescriptionId', '==', prescriptionId),
            limit(50)
          );
    const itemsSnap = await getDocs(itemsQuery);
    const items = itemsSnap.docs.map((d) => d.data() as PrescriptionItem);
    await syncPrescriptionLookupIndex(rx, items);
  } catch {
    // Non-blocking mirror sync
  }
}

const syncedStaffSessions = new Set<string>();

/**
 * Guarded one-time background sync per staff login session so any prescriptions created
 * before patientLookupIndex existed are immediately searchable on /tra-cuu-don-thuoc.
 */
export async function syncExistingPrescriptionsToLookupIndex(
  role: StaffRole,
  uid: string
): Promise<void> {
  if (role !== 'admin' && role !== 'doctor' && role !== 'pharmacist') return;
  const sessionKey = `${uid}:${role}`;
  if (syncedStaffSessions.has(sessionKey)) return;
  syncedStaffSessions.add(sessionKey);

  try {
    const rxQuery =
      role === 'doctor'
        ? query(collection(db, 'prescriptions'), where('doctorId', '==', uid), limit(50))
        : query(collection(db, 'prescriptions'), limit(60));
    const rxSnap = await getDocs(rxQuery);
    if (rxSnap.empty) return;

    let batch = writeBatch(db);
    let pendingWrites = 0;

    for (const rxDoc of rxSnap.docs) {
      const rx = rxDoc.data() as Prescription;
      const hashes = await computePatientLookupHashes({
        lookupCode: rx.lookupCode,
        code: rx.code,
        patientPhone: rx.patientPhone,
        contactPhone: rx.contactPhone,
      });
      if (hashes.length === 0) continue;

      const primarySnap = await getDoc(doc(db, 'patientLookupIndex', hashes[0]));
      const needsSync =
        !primarySnap.exists() || primarySnap.data()?.status !== rx.status;
      if (!needsSync) continue;

      const itemsQuery =
        role === 'doctor'
          ? query(
              collection(db, 'prescriptionItems'),
              where('prescriptionId', '==', rx.id),
              where('doctorId', '==', uid),
              limit(50)
            )
          : query(
              collection(db, 'prescriptionItems'),
              where('prescriptionId', '==', rx.id),
              limit(50)
            );
      const itemsSnap = await getDocs(itemsQuery);
      const items = itemsSnap.docs.map((d) => d.data() as PrescriptionItem);

      for (const h of hashes) {
        batch.set(doc(db, 'patientLookupIndex', h), buildPatientLookupIndexPayload(h, rx, items));
        pendingWrites += 1;
        if (pendingWrites >= 8) {
          await batch.commit();
          batch = writeBatch(db);
          pendingWrites = 0;
        }
      }
    }

    if (pendingWrites > 0) {
      await batch.commit();
    }
  } catch {
    // Silent background sync failure does not block staff workflows
  }
}

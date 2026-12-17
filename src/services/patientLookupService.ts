import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../firebase';
import type {
  PatientGender,
  PrescriptionStatus,
  PrescriptionTypeCode,
  UserRole,
} from '../types';
import {
  computeQueryCandidateHashesBrowser,
  isValidVNPhone,
  normalizeLookupCode,
  normalizePhoneVN,
} from './patientLookupIndexSync';

export interface PatientLookupPrescription {
  id?: string;
  code: string;
  prescriptionType?: PrescriptionTypeCode;
  facilityCode?: string;
  facilityName?: string;
  facilityAddress?: string;
  facilityPhone?: string;
  patientCode: string;
  patientName: string;
  patientIdNumber?: string;
  patientDob?: string;
  patientWeight?: string;
  patientGender?: PatientGender | string;
  patientInsuranceCode?: string;
  patientAddress?: string;
  guardianName?: string;
  department: string;
  doctorCode?: string;
  doctorName: string;
  diagnosis: string;
  status: PrescriptionStatus;
  prescribedAtIso: string | null;
  dispensedAtIso: string | null;
  acceptedByName?: string;
  dispensedByName?: string;
  notes: string;
  dietAdvice?: string;
  lifestyleAdvice?: string;
  followUpAdvice?: string;
  purchaseDeadline?: string;
  contactPhone?: string;
  treatmentBatch?: string;
  batchDateRange?: string;
  pharmacistNote: string;
}

export interface PatientLookupItem {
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
  note: string;
}

export interface PatientLookupResult {
  sessionToken?: string;
  expiresAtIso?: string;
  prescription: PatientLookupPrescription;
  items: PatientLookupItem[];
}

export class PatientLookupApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'PatientLookupApiError';
    this.status = status;
  }
}

const GENERIC_LOOKUP_ERROR =
  'Thông tin tra cứu không chính xác hoặc đơn thuốc không khả dụng. Vui lòng kiểm tra lại mã tra cứu đơn thuốc và số điện thoại đã đăng ký.';

const LOCAL_SESSION_PREFIX = 'local.';
const LOCAL_SESSION_TTL_MS = 15 * 60 * 1000;

function maskPhoneClient(normalized: string): string {
  if (normalized.length < 7) return '***';
  return `${normalized.slice(0, 3)}****${normalized.slice(-3)}`;
}

function formatMinimizedDocClient(docData: Record<string, unknown>): {
  prescription: PatientLookupPrescription;
  items: PatientLookupItem[];
} {
  const rawItems = Array.isArray(docData.items) ? docData.items : [];
  const items: PatientLookupItem[] = rawItems.map((entry) => {
    const it = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    return {
      id: String(it.id ?? ''),
      medicineId: String(it.medicineId ?? ''),
      medicineCode: String(it.medicineCode ?? ''),
      medicineName: String(it.medicineName ?? ''),
      concentration: String(it.concentration ?? ''),
      unit: String(it.unit ?? ''),
      dosage: String(it.dosage ?? ''),
      frequency: String(it.frequency ?? ''),
      route: String(it.route ?? ''),
      timing: String(it.timing ?? ''),
      durationDays: String(it.durationDays ?? ''),
      quantity: Number(it.quantity ?? 0),
      dispensedQuantity: Number(it.dispensedQuantity ?? 0),
      note: String(it.note ?? ''),
    };
  });

  const rawContact = normalizePhoneVN(String(docData.contactPhone ?? ''));
  const maskedContact = isValidVNPhone(rawContact)
    ? maskPhoneClient(rawContact)
    : String(docData.facilityPhone ?? '');

  const rawType = String(docData.prescriptionType ?? 'C');
  const prescriptionType: PrescriptionTypeCode =
    rawType === 'N' || rawType === 'H' ? rawType : 'C';

  const rawStatus = String(docData.status ?? 'pending');
  const status: PrescriptionStatus =
    rawStatus === 'processing' || rawStatus === 'dispensed' || rawStatus === 'cancelled'
      ? rawStatus
      : 'pending';

  return {
    prescription: {
      id: String(docData.prescriptionId ?? ''),
      code: String(docData.code ?? ''),
      prescriptionType,
      facilityCode: String(docData.facilityCode ?? ''),
      facilityName: String(docData.facilityName ?? 'Bệnh viện Đa khoa Quốc tế An Lão'),
      facilityAddress:
        !docData.facilityAddress ||
        String(docData.facilityAddress).includes('189 Hoàng Thiết Tâm')
          ? 'Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng'
          : String(docData.facilityAddress),
      facilityPhone: String(docData.facilityPhone || '0225 3825 888'),
      patientCode: String(docData.patientCode ?? ''),
      patientName: String(docData.patientName ?? ''),
      patientIdNumber: '',
      patientDob: String(docData.patientDob ?? ''),
      patientWeight: String(docData.patientWeight ?? ''),
      patientGender: String(docData.patientGender ?? ''),
      patientInsuranceCode: '',
      patientAddress: '',
      guardianName: String(docData.guardianName ?? ''),
      department: String(docData.department ?? ''),
      doctorCode: String(docData.doctorCode ?? ''),
      doctorName: String(docData.doctorName ?? ''),
      diagnosis: String(docData.diagnosis ?? ''),
      status,
      prescribedAtIso: docData.prescribedAtIso ? String(docData.prescribedAtIso) : null,
      dispensedAtIso: docData.dispensedAtIso ? String(docData.dispensedAtIso) : null,
      acceptedByName: String(docData.acceptedByName ?? ''),
      dispensedByName: String(docData.dispensedByName ?? ''),
      notes: String(docData.notes ?? ''),
      dietAdvice: String(docData.dietAdvice ?? ''),
      lifestyleAdvice: String(docData.lifestyleAdvice ?? ''),
      followUpAdvice: String(docData.followUpAdvice ?? ''),
      purchaseDeadline: String(docData.purchaseDeadline ?? ''),
      contactPhone: maskedContact,
      treatmentBatch: String(docData.treatmentBatch ?? ''),
      batchDateRange: String(docData.batchDateRange ?? ''),
      pharmacistNote: String(docData.pharmacistNote ?? ''),
    },
    items,
  };
}

class ApiRouteUnavailableError extends Error {
  constructor() {
    super('API_ROUTE_UNAVAILABLE');
    this.name = 'ApiRouteUnavailableError';
  }
}

async function postJson<T>(
  url: string,
  body: Record<string, unknown>,
  bearerToken?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'AnLaoHospitalLookup',
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiRouteUnavailableError();
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJsonResponse = contentType.includes('application/json');

  if (!isJsonResponse) {
    // E.g. static hosting SPA rewrite returning HTML or missing /api route (404/405)
    if (res.status === 200 || res.status === 404 || res.status === 405 || res.status >= 502) {
      throw new ApiRouteUnavailableError();
    }
    throw new PatientLookupApiError(GENERIC_LOOKUP_ERROR, res.status);
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new ApiRouteUnavailableError();
  }

  if (!res.ok) {
    const serverMsg = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
    throw new PatientLookupApiError(serverMsg || GENERIC_LOOKUP_ERROR, res.status);
  }

  return data as unknown as T;
}

/**
 * Fallback direct hashed lookup ONLY when the Express /api/patient-lookup route is not deployed
 * (e.g., static SPA hosting). Never runs when the server returns a real 400/403/429 JSON error.
 */
async function lookupDirectlyByHashedIndex(
  cleanCode: string,
  normalizedPhone: string
): Promise<PatientLookupResult> {
  if (!cleanCode) {
    throw new PatientLookupApiError('Vui lòng nhập Mã tra cứu đơn thuốc.', 400);
  }
  if (cleanCode.startsWith('BN-')) {
    throw new PatientLookupApiError(
      'Vui lòng nhập Mã tra cứu đơn thuốc (hoặc Mã đơn thuốc trên phiếu), không dùng Mã bệnh nhân (BN-...).',
      400
    );
  }
  if (cleanCode.length < 6 || cleanCode.length > 40 || !/^[A-Z0-9-]+$/.test(cleanCode)) {
    throw new PatientLookupApiError(
      'Mã tra cứu đơn thuốc không đúng định dạng (6–40 ký tự chữ, số hoặc dấu gạch ngang).',
      400
    );
  }
  if (!isValidVNPhone(normalizedPhone)) {
    throw new PatientLookupApiError(
      'Số điện thoại không hợp lệ. Vui lòng nhập số điện thoại Việt Nam gồm 10–11 chữ số.',
      400
    );
  }

  const candidateHashes = await computeQueryCandidateHashesBrowser(cleanCode, normalizedPhone);
  const snaps = await Promise.all(
    candidateHashes.map(async (hash) => {
      try {
        const snap = await getDoc(doc(db, 'patientLookupIndex', hash));
        return snap.exists() ? { hash, data: snap.data() as Record<string, unknown> } : null;
      } catch {
        return null;
      }
    })
  );

  const matched = snaps.find((s) => s !== null);
  if (!matched) {
    throw new PatientLookupApiError(GENERIC_LOOKUP_ERROR, 403);
  }

  const expiresAtIso = new Date(Date.now() + LOCAL_SESSION_TTL_MS).toISOString();
  return {
    sessionToken: `${LOCAL_SESSION_PREFIX}${matched.hash}`,
    expiresAtIso,
    ...formatMinimizedDocClient(matched.data),
  };
}

export async function lookupPatientPrescription(input: {
  lookupCode: string;
  phoneNumber: string;
  website?: string;
}): Promise<PatientLookupResult> {
  const cleanCode = normalizeLookupCode(input.lookupCode);
  const normalizedPhone = normalizePhoneVN(input.phoneNumber);

  try {
    const result = await postJson<PatientLookupResult>('/api/patient-lookup/query', {
      lookupCode: cleanCode,
      phoneNumber: input.phoneNumber.trim(),
      website: input.website ?? '',
    });
    if (!result || !result.prescription || !result.prescription.code) {
      throw new ApiRouteUnavailableError();
    }
    return result;
  } catch (err) {
    if (err instanceof ApiRouteUnavailableError) {
      return lookupDirectlyByHashedIndex(cleanCode, normalizedPhone);
    }
    throw err;
  }
}

export async function getPatientPrescriptionBySession(
  sessionToken: string
): Promise<PatientLookupResult> {
  if (sessionToken.startsWith(LOCAL_SESSION_PREFIX)) {
    const hash = sessionToken.slice(LOCAL_SESSION_PREFIX.length);
    if (!/^[a-f0-9]{64}$/.test(hash)) {
      throw new PatientLookupApiError('Phiên tra cứu không hợp lệ hoặc đã hết hạn.', 401);
    }
    const snap = await getDoc(doc(db, 'patientLookupIndex', hash));
    if (!snap.exists()) {
      throw new PatientLookupApiError('Đơn thuốc không còn khả dụng.', 404);
    }
    return formatMinimizedDocClient(snap.data() as Record<string, unknown>);
  }

  return postJson<PatientLookupResult>('/api/patient-lookup/session', {}, sessionToken);
}

export async function revokePatientLookupSession(sessionToken: string): Promise<void> {
  if (!sessionToken || sessionToken.startsWith(LOCAL_SESSION_PREFIX)) return;
  try {
    await postJson<{ ok: boolean }>('/api/patient-lookup/revoke', {}, sessionToken);
  } catch {
    // Non-blocking cleanup
  }
}

export async function syncUserClaimsServerSide(input: {
  uid: string;
  role: UserRole;
  isActive: boolean;
}): Promise<void> {
  try {
    const callable = httpsCallable(functions, 'syncUserClaims');
    await callable(input);
  } catch {
    // Graceful non-blocking fallback if Cloud Functions are not deployed
  }
}

import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import type {
  PatientGender,
  PrescriptionStatus,
  PrescriptionTypeCode,
  UserRole,
} from '../types';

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
    throw new PatientLookupApiError(
      'Không thể kết nối đến máy chủ tra cứu lúc này. Vui lòng kiểm tra kết nối mạng và thử lại.',
      0
    );
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    const serverMsg = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
    throw new PatientLookupApiError(
      serverMsg ||
        'Thông tin tra cứu không chính xác hoặc đơn thuốc không khả dụng. Vui lòng kiểm tra lại.',
      res.status
    );
  }

  return data as unknown as T;
}

export async function lookupPatientPrescription(input: {
  lookupCode: string;
  phoneNumber: string;
  website?: string;
}): Promise<PatientLookupResult> {
  return postJson<PatientLookupResult>('/api/patient-lookup/query', {
    lookupCode: input.lookupCode.trim().toUpperCase(),
    phoneNumber: input.phoneNumber.trim(),
    website: input.website ?? '',
  });
}

export async function getPatientPrescriptionBySession(
  sessionToken: string
): Promise<PatientLookupResult> {
  return postJson<PatientLookupResult>('/api/patient-lookup/session', {}, sessionToken);
}

export async function revokePatientLookupSession(sessionToken: string): Promise<void> {
  if (!sessionToken) return;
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

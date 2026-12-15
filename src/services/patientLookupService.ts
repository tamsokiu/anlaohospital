import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import type { PrescriptionStatus, UserRole } from '../types';

export interface PatientLookupResult {
  prescription: {
    code: string;
    patientCode: string;
    patientName: string;
    department: string;
    doctorName: string;
    diagnosis: string;
    status: PrescriptionStatus;
    prescribedAtIso: string | null;
    dispensedAtIso: string | null;
    notes: string;
    pharmacistNote: string;
  };
  items: Array<{
    medicineName: string;
    concentration: string;
    unit: string;
    dosage: string;
    frequency: string;
    quantity: number;
    dispensedQuantity: number;
    note: string;
  }>;
}

export async function lookupPrescriptionViaCloudFunction(input: {
  prescriptionCode: string;
  patientCode: string;
  lookupCode: string;
}): Promise<PatientLookupResult> {
  const callable = httpsCallable<typeof input, PatientLookupResult>(
    functions,
    'lookupPrescriptionByPatientCode'
  );
  const response = await callable({
    prescriptionCode: input.prescriptionCode.trim().toUpperCase(),
    patientCode: input.patientCode.trim().toUpperCase(),
    lookupCode: input.lookupCode.trim().toUpperCase(),
  });
  return response.data;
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
    // Graceful non-blocking fallback if Cloud Functions have not yet been deployed to external Firebase project
  }
}

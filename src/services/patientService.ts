import {
  collection,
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
import type { HospitalUser, Patient, PatientGender } from '../types';
import { generateSafeId } from '../utils/format';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';
import { createAuditLog } from './auditLogService';

export function subscribePatients(
  onData: (patients: Patient[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'patients';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as Patient));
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

export interface UpsertPatientInput {
  patientCode: string;
  fullName: string;
  idNumber: string;
  dob: string;
  gender: PatientGender;
  weight: string;
  insuranceCode: string;
  address: string;
  phone: string;
  guardianName: string;
}

export async function createPatientRecord(
  actor: HospitalUser,
  input: UpsertPatientInput
): Promise<Patient> {
  const id = generateSafeId('pat');
  const path = `patients/${id}`;
  const cleanCode = clampString(input.patientCode.toUpperCase(), BLUEPRINT_LIMITS.PATIENT_CODE_MAX);
  const cleanName = clampString(input.fullName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX);

  try {
    const payload = {
      id,
      patientCode: cleanCode,
      fullName: cleanName,
      idNumber: clampString(input.idNumber, BLUEPRINT_LIMITS.PATIENT_ID_NUMBER_MAX),
      dob: clampString(input.dob, BLUEPRINT_LIMITS.PATIENT_DOB_MAX),
      gender: input.gender,
      weight: clampString(input.weight, BLUEPRINT_LIMITS.PATIENT_WEIGHT_MAX),
      insuranceCode: clampString(input.insuranceCode.toUpperCase(), BLUEPRINT_LIMITS.PATIENT_INSURANCE_MAX),
      address: clampString(input.address, BLUEPRINT_LIMITS.PATIENT_ADDRESS_MAX),
      phone: clampString(input.phone, BLUEPRINT_LIMITS.PHONE_MAX),
      guardianName: clampString(input.guardianName, BLUEPRINT_LIMITS.GUARDIAN_NAME_MAX),
      isDemo: false,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'patients', id), payload);

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'CREATE_PATIENT',
      targetType: 'prescription',
      targetId: id,
      details: `Tạo hồ sơ người bệnh ${cleanName} (${cleanCode})`,
    });

    return payload as unknown as Patient;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePatientRecord(
  actor: HospitalUser,
  patientId: string,
  input: Omit<UpsertPatientInput, 'patientCode'>
): Promise<void> {
  const path = `patients/${patientId}`;
  try {
    await updateDoc(doc(db, 'patients', patientId), {
      fullName: clampString(input.fullName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX),
      idNumber: clampString(input.idNumber, BLUEPRINT_LIMITS.PATIENT_ID_NUMBER_MAX),
      dob: clampString(input.dob, BLUEPRINT_LIMITS.PATIENT_DOB_MAX),
      gender: input.gender,
      weight: clampString(input.weight, BLUEPRINT_LIMITS.PATIENT_WEIGHT_MAX),
      insuranceCode: clampString(input.insuranceCode.toUpperCase(), BLUEPRINT_LIMITS.PATIENT_INSURANCE_MAX),
      address: clampString(input.address, BLUEPRINT_LIMITS.PATIENT_ADDRESS_MAX),
      phone: clampString(input.phone, BLUEPRINT_LIMITS.PHONE_MAX),
      guardianName: clampString(input.guardianName, BLUEPRINT_LIMITS.GUARDIAN_NAME_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

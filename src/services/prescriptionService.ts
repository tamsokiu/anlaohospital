import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type {
  Dispense,
  HospitalUser,
  Medicine,
  PatientGender,
  Prescription,
  PrescriptionItem,
  PrescriptionTypeCode,
  UserRole,
} from '../types';
import { generateLookupCode, generatePrescriptionCode, generateSafeId } from '../utils/format';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';
import { createAuditLog } from './auditLogService';
import { getHospitalConfig } from './hospitalConfigService';
import {
  syncPrescriptionLookupIndex,
  syncPrescriptionLookupIndexById,
} from './patientLookupIndexSync';

const CREATE_FIRST_BATCH_ITEMS = 5;
const CREATE_ITEM_CHUNK = 7;
const DELETE_ITEM_CHUNK = 6;
const STOCK_TX_CHUNK = 3;
const ITEM_DISPENSE_CHUNK = 6;

function isFirestoreTimestamp(value: unknown): boolean {
  return (
    value != null &&
    typeof value === 'object' &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  );
}

function sortByCreatedDesc<T extends { createdAt?: { toMillis?: () => number } }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const tb = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    return tb - ta;
  });
}

export function subscribePrescriptions(
  role: UserRole,
  uid: string,
  onData: (list: Prescription[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'prescriptions';
  const q =
    role === 'doctor'
      ? query(collection(db, path), where('doctorId', '==', uid), limit(250))
      : query(collection(db, path), orderBy('createdAt', 'desc'), limit(300));

  return onSnapshot(
    q,
    (snapshot) => {
      const data = snapshot.docs.map((d) => d.data() as Prescription);
      onData(role === 'doctor' ? sortByCreatedDesc(data) : data);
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

export function subscribePrescriptionItemsForReports(
  role: UserRole,
  uid: string,
  onData: (items: PrescriptionItem[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'prescriptionItems';
  const q =
    role === 'doctor'
      ? query(collection(db, path), where('doctorId', '==', uid), limit(500))
      : query(collection(db, path), limit(500));

  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as PrescriptionItem));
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

export function subscribeDispenses(
  role: UserRole,
  uid: string,
  onData: (items: Dispense[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'dispenses';
  const q =
    role === 'doctor'
      ? query(collection(db, path), where('doctorId', '==', uid), limit(250))
      : query(collection(db, path), orderBy('dispensedAt', 'desc'), limit(300));

  return onSnapshot(
    q,
    (snapshot) => {
      const data = snapshot.docs.map((d) => d.data() as Dispense);
      onData(role === 'doctor' ? sortByCreatedDesc(data) : data);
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

export async function getPrescriptionWithItems(
  prescriptionId: string
): Promise<{ prescription: Prescription; items: PrescriptionItem[] } | null> {
  const rxPath = `prescriptions/${prescriptionId}`;
  let prescription: Prescription;
  try {
    const rxSnap = await getDoc(doc(db, 'prescriptions', prescriptionId));
    if (!rxSnap.exists()) return null;
    prescription = rxSnap.data() as Prescription;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, rxPath);
  }

  try {
    const currentUid = auth.currentUser?.uid;
    const itemsQuery =
      currentUid && currentUid === prescription.doctorId
        ? query(
            collection(db, 'prescriptionItems'),
            where('prescriptionId', '==', prescriptionId),
            where('doctorId', '==', prescription.doctorId),
            limit(50)
          )
        : query(
            collection(db, 'prescriptionItems'),
            where('prescriptionId', '==', prescriptionId),
            limit(50)
          );
    const itemsSnap = await getDocs(itemsQuery);
    const items = itemsSnap.docs.map((d) => d.data() as PrescriptionItem);
    return { prescription, items };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'prescriptionItems');
  }
}

export interface CreatePrescriptionItemInput {
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  concentration: string;
  unit: string;
  dosage: string;
  frequency: string;
  route?: string;
  timing?: string;
  durationDays?: string;
  quantity: number;
  note: string;
}

export interface CreatePrescriptionInput {
  prescriptionType?: PrescriptionTypeCode;
  patientId?: string;
  patientCode: string;
  patientName: string;
  patientIdNumber?: string;
  patientDob: string;
  patientWeight?: string;
  patientGender: PatientGender;
  patientInsuranceCode?: string;
  patientAddress?: string;
  patientPhone: string;
  guardianName?: string;
  diagnosis: string;
  department: string;
  notes: string;
  dietAdvice?: string;
  lifestyleAdvice?: string;
  followUpAdvice?: string;
  purchaseDeadline?: string;
  contactPhone?: string;
  treatmentBatch?: string;
  batchDateRange?: string;
  receiverName?: string;
  receiverIdNumber?: string;
  items: CreatePrescriptionItemInput[];
}

function buildPrescriptionItemPayload(
  itemId: string,
  prescriptionId: string,
  doctorId: string,
  item: CreatePrescriptionItemInput
) {
  return {
    id: itemId,
    prescriptionId,
    doctorId,
    medicineId: item.medicineId,
    medicineCode: clampString(item.medicineCode, BLUEPRINT_LIMITS.MED_CODE_MAX) || item.medicineId,
    medicineName: clampString(item.medicineName, BLUEPRINT_LIMITS.MED_NAME_MAX) || 'Thuốc điều trị',
    concentration: clampString(item.concentration, BLUEPRINT_LIMITS.MED_CONCENTRATION_MAX) || '-',
    unit: clampString(item.unit, BLUEPRINT_LIMITS.MED_UNIT_MAX) || 'Viên',
    dosage: clampString(item.dosage, BLUEPRINT_LIMITS.DOSAGE_MAX) || 'Theo chỉ định',
    frequency: clampString(item.frequency, BLUEPRINT_LIMITS.FREQUENCY_MAX) || 'Theo chỉ định',
    route: clampString(item.route || 'Uống', BLUEPRINT_LIMITS.ROUTE_MAX),
    timing: clampString(item.timing || '', BLUEPRINT_LIMITS.TIMING_MAX),
    durationDays: clampString(item.durationDays || '', BLUEPRINT_LIMITS.DURATION_MAX),
    quantity: Math.max(1, Math.floor(item.quantity)),
    dispensedQuantity: 0,
    note: clampString(item.note, BLUEPRINT_LIMITS.ITEM_NOTE_MAX),
    isDemo: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function createPrescription(
  doctor: HospitalUser,
  input: CreatePrescriptionInput
): Promise<{ id: string; code: string; prescriptionType: PrescriptionTypeCode }> {
  const rxId = generateSafeId('rx');
  const hospitalCfg = await getHospitalConfig();
  const rxType: PrescriptionTypeCode =
    input.prescriptionType === 'N' || input.prescriptionType === 'H'
      ? input.prescriptionType
      : 'C';
  const rxCode = generatePrescriptionCode(hospitalCfg.facilityCode, rxType);
  const lookupCode = generateLookupCode();
  const path = `prescriptions/${rxId}`;

  try {
    const totalQty = input.items.reduce((acc, it) => acc + Math.max(1, Math.floor(it.quantity)), 0);
    const firstItems = input.items.slice(0, CREATE_FIRST_BATCH_ITEMS);
    const remainingItems = input.items.slice(CREATE_FIRST_BATCH_ITEMS);

    const safePatientCode = clampString(input.patientCode.toUpperCase(), BLUEPRINT_LIMITS.PATIENT_CODE_MAX) || 'BN';
    const safePatientName = clampString(input.patientName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX) || 'Bệnh nhân';
    const safePatientDob = clampString(input.patientDob, BLUEPRINT_LIMITS.PATIENT_DOB_MAX) || '1990-01-01';
    const safePatientPhone = clampString(input.patientPhone, BLUEPRINT_LIMITS.PHONE_MAX);
    const safeDiagnosis = clampString(input.diagnosis, BLUEPRINT_LIMITS.DIAGNOSIS_MAX) || 'Khám bệnh';
    const safeDoctorCode = clampString(doctor.staffCode || doctor.uid.slice(0, 8), BLUEPRINT_LIMITS.STAFF_CODE_MAX) || 'BS';
    const safeDoctorName = clampString(doctor.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Bác sĩ';
    const safeDepartment = clampString(input.department || doctor.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX) || 'Khoa Khám bệnh';
    const safeContactPhone = clampString(
      input.contactPhone || input.patientPhone || hospitalCfg.facilityPhone,
      BLUEPRINT_LIMITS.PHONE_MAX
    );

    const rxPayload = {
      id: rxId,
      code: rxCode,
      lookupCode,
      prescriptionType: rxType,
      facilityCode: clampString(hospitalCfg.facilityCode, BLUEPRINT_LIMITS.FACILITY_CODE_MAX),
      facilityName: clampString(hospitalCfg.facilityName, BLUEPRINT_LIMITS.FACILITY_NAME_MAX) || 'Bệnh viện Đa khoa Quốc tế An Lão',
      facilityAddress: clampString(hospitalCfg.facilityAddress, BLUEPRINT_LIMITS.FACILITY_ADDRESS_MAX) || 'Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng',
      facilityPhone: clampString(hospitalCfg.facilityPhone || '0225 3825 888', BLUEPRINT_LIMITS.PHONE_MAX),
      patientId: clampString(input.patientId || '', 128),
      patientCode: safePatientCode,
      patientName: safePatientName,
      patientIdNumber: clampString(input.patientIdNumber || '', BLUEPRINT_LIMITS.PATIENT_ID_NUMBER_MAX),
      patientDob: safePatientDob,
      patientWeight: clampString(input.patientWeight || '', BLUEPRINT_LIMITS.PATIENT_WEIGHT_MAX),
      patientGender: input.patientGender,
      patientInsuranceCode: clampString(input.patientInsuranceCode || '', BLUEPRINT_LIMITS.PATIENT_INSURANCE_MAX),
      patientAddress: clampString(input.patientAddress || '', BLUEPRINT_LIMITS.PATIENT_ADDRESS_MAX),
      patientPhone: safePatientPhone,
      guardianName: clampString(input.guardianName || '', BLUEPRINT_LIMITS.GUARDIAN_NAME_MAX),
      diagnosis: safeDiagnosis,
      doctorId: doctor.uid,
      doctorCode: safeDoctorCode,
      doctorName: safeDoctorName,
      department: safeDepartment,
      prescribedAt: serverTimestamp(),
      status: 'pending' as const,
      itemCount: input.items.length,
      totalQuantity: totalQty,
      notes: clampString(input.notes, BLUEPRINT_LIMITS.NOTES_MAX),
      dietAdvice: clampString(input.dietAdvice || '', BLUEPRINT_LIMITS.ADVICE_MAX),
      lifestyleAdvice: clampString(input.lifestyleAdvice || '', BLUEPRINT_LIMITS.ADVICE_MAX),
      followUpAdvice: clampString(input.followUpAdvice || '', BLUEPRINT_LIMITS.FOLLOW_UP_MAX),
      purchaseDeadline: clampString(input.purchaseDeadline || '', BLUEPRINT_LIMITS.PURCHASE_DEADLINE_MAX),
      contactPhone: safeContactPhone,
      treatmentBatch: clampString(input.treatmentBatch || '', BLUEPRINT_LIMITS.TREATMENT_BATCH_MAX),
      batchDateRange: clampString(input.batchDateRange || '', BLUEPRINT_LIMITS.BATCH_DATE_RANGE_MAX),
      receiverName: clampString(input.receiverName || '', BLUEPRINT_LIMITS.RECEIVER_NAME_MAX),
      receiverIdNumber: clampString(input.receiverIdNumber || '', BLUEPRINT_LIMITS.PATIENT_ID_NUMBER_MAX),
      acceptedBy: '',
      acceptedByName: '',
      dispensedBy: '',
      dispensedByName: '',
      pharmacistNote: '',
      isDemo: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const createdItemSummaries: Array<CreatePrescriptionItemInput & { id: string; dispensedQuantity: number }> = [];

    const firstBatch = writeBatch(db);
    firstBatch.set(doc(db, 'prescriptions', rxId), rxPayload);

    for (const item of firstItems) {
      const itemId = generateSafeId('rxi');
      createdItemSummaries.push({ ...item, id: itemId, dispensedQuantity: 0 });
      firstBatch.set(
        doc(db, 'prescriptionItems', itemId),
        buildPrescriptionItemPayload(itemId, rxId, doctor.uid, item)
      );
    }

    await firstBatch.commit();

    for (let i = 0; i < remainingItems.length; i += CREATE_ITEM_CHUNK) {
      const slice = remainingItems.slice(i, i + CREATE_ITEM_CHUNK);
      const batch = writeBatch(db);
      for (const item of slice) {
        const itemId = generateSafeId('rxi');
        createdItemSummaries.push({ ...item, id: itemId, dispensedQuantity: 0 });
        batch.set(
          doc(db, 'prescriptionItems', itemId),
          buildPrescriptionItemPayload(itemId, rxId, doctor.uid, item)
        );
      }
      await batch.commit();
    }

    // Synchronize mirror index before returning so the prescription is immediately searchable on /tra-cuu-don-thuoc
    await syncPrescriptionLookupIndex(
      {
        ...rxPayload,
        prescribedAt: new Date(),
      },
      createdItemSummaries
    );

    await createAuditLog({
      actorId: doctor.uid,
      actorName: doctor.displayName,
      actorRole: doctor.role,
      action: 'CREATE_PRESCRIPTION',
      targetType: 'prescription',
      targetId: rxId,
      details: `Tạo đơn thuốc Mẫu ${rxType} (${rxCode}) cho bệnh nhân ${input.patientName} (${input.patientCode}) - ${input.items.length} thuốc`,
    });

    return { id: rxId, code: rxCode, prescriptionType: rxType };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePendingPrescription(
  actor: HospitalUser,
  prescriptionId: string,
  existingItems: PrescriptionItem[],
  input: CreatePrescriptionInput
): Promise<void> {
  const path = `prescriptions/${prescriptionId}`;
  try {
    const totalQty = input.items.reduce((acc, it) => acc + Math.max(1, Math.floor(it.quantity)), 0);
    const rxType: PrescriptionTypeCode =
      input.prescriptionType === 'N' || input.prescriptionType === 'H'
        ? input.prescriptionType
        : 'C';

    await updateDoc(doc(db, 'prescriptions', prescriptionId), {
      prescriptionType: rxType,
      patientId: clampString(input.patientId || '', 128),
      patientCode: clampString(input.patientCode.toUpperCase(), BLUEPRINT_LIMITS.PATIENT_CODE_MAX) || 'BN',
      patientName: clampString(input.patientName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX) || 'Bệnh nhân',
      patientIdNumber: clampString(input.patientIdNumber || '', BLUEPRINT_LIMITS.PATIENT_ID_NUMBER_MAX),
      patientDob: clampString(input.patientDob, BLUEPRINT_LIMITS.PATIENT_DOB_MAX) || '1990-01-01',
      patientWeight: clampString(input.patientWeight || '', BLUEPRINT_LIMITS.PATIENT_WEIGHT_MAX),
      patientGender: input.patientGender,
      patientInsuranceCode: clampString(input.patientInsuranceCode || '', BLUEPRINT_LIMITS.PATIENT_INSURANCE_MAX),
      patientAddress: clampString(input.patientAddress || '', BLUEPRINT_LIMITS.PATIENT_ADDRESS_MAX),
      patientPhone: clampString(input.patientPhone, BLUEPRINT_LIMITS.PHONE_MAX),
      guardianName: clampString(input.guardianName || '', BLUEPRINT_LIMITS.GUARDIAN_NAME_MAX),
      diagnosis: clampString(input.diagnosis, BLUEPRINT_LIMITS.DIAGNOSIS_MAX) || 'Khám bệnh',
      department: clampString(input.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX) || 'Khoa Khám bệnh',
      itemCount: input.items.length,
      totalQuantity: totalQty,
      notes: clampString(input.notes, BLUEPRINT_LIMITS.NOTES_MAX),
      dietAdvice: clampString(input.dietAdvice || '', BLUEPRINT_LIMITS.ADVICE_MAX),
      lifestyleAdvice: clampString(input.lifestyleAdvice || '', BLUEPRINT_LIMITS.ADVICE_MAX),
      followUpAdvice: clampString(input.followUpAdvice || '', BLUEPRINT_LIMITS.FOLLOW_UP_MAX),
      purchaseDeadline: clampString(input.purchaseDeadline || '', BLUEPRINT_LIMITS.PURCHASE_DEADLINE_MAX),
      contactPhone: clampString(input.contactPhone || input.patientPhone || '', BLUEPRINT_LIMITS.PHONE_MAX),
      treatmentBatch: clampString(input.treatmentBatch || '', BLUEPRINT_LIMITS.TREATMENT_BATCH_MAX),
      batchDateRange: clampString(input.batchDateRange || '', BLUEPRINT_LIMITS.BATCH_DATE_RANGE_MAX),
      receiverName: clampString(input.receiverName || '', BLUEPRINT_LIMITS.RECEIVER_NAME_MAX),
      receiverIdNumber: clampString(input.receiverIdNumber || '', BLUEPRINT_LIMITS.PATIENT_ID_NUMBER_MAX),
      updatedAt: serverTimestamp(),
    });

    for (let i = 0; i < existingItems.length; i += DELETE_ITEM_CHUNK) {
      const slice = existingItems.slice(i, i + DELETE_ITEM_CHUNK);
      const deleteBatch = writeBatch(db);
      for (const oldItem of slice) {
        deleteBatch.delete(doc(db, 'prescriptionItems', oldItem.id));
      }
      await deleteBatch.commit();
    }

    const preservedDoctorId = existingItems[0]?.doctorId || actor.uid;
    for (let i = 0; i < input.items.length; i += CREATE_ITEM_CHUNK) {
      const slice = input.items.slice(i, i + CREATE_ITEM_CHUNK);
      const createBatch = writeBatch(db);
      for (const item of slice) {
        const itemId = generateSafeId('rxi');
        createBatch.set(
          doc(db, 'prescriptionItems', itemId),
          buildPrescriptionItemPayload(itemId, prescriptionId, preservedDoctorId, item)
        );
      }
      await createBatch.commit();
    }

    await syncPrescriptionLookupIndexById(prescriptionId);

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'UPDATE_PRESCRIPTION',
      targetType: 'prescription',
      targetId: prescriptionId,
      details: `Chỉnh sửa đơn thuốc ${prescriptionId} (${input.items.length} thuốc, tổng SL: ${totalQty})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function acceptPrescription(
  pharmacist: HospitalUser,
  prescription: Prescription
): Promise<void> {
  const path = `prescriptions/${prescription.id}`;
  const acceptedName =
    clampString(pharmacist.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Dược sĩ';
  let stepOp = OperationType.UPDATE;
  try {
    if (!auth.currentUser || auth.currentUser.uid !== pharmacist.uid) {
      throw new Error('Phiên đăng nhập không khớp với tài khoản hiện tại. Vui lòng tải lại trang.');
    }
    if (pharmacist.role !== 'pharmacist' && pharmacist.role !== 'admin') {
      throw new Error('Chỉ Nhân viên dược hoặc Quản trị viên mới được tiếp nhận đơn thuốc.');
    }

    await runTransaction(db, async (tx) => {
      const rxRef = doc(db, 'prescriptions', prescription.id);
      stepOp = OperationType.GET;
      const rxSnap = await tx.get(rxRef);
      if (!rxSnap.exists()) {
        throw new Error('Không tìm thấy đơn thuốc.');
      }
      const latest = rxSnap.data() as Prescription;
      if (latest.status === 'processing') {
        throw new Error('Đơn thuốc này đã được tiếp nhận trước đó.');
      }
      if (latest.status === 'dispensed') {
        throw new Error('Đơn thuốc này đã được cấp phát trước đó.');
      }
      if (latest.status === 'cancelled') {
        throw new Error('Đơn thuốc đã bị hủy, không thể tiếp nhận.');
      }
      if (latest.status !== 'pending') {
        throw new Error('Chỉ đơn thuốc ở trạng thái Chờ xử lý mới có thể tiếp nhận.');
      }

      stepOp = OperationType.UPDATE;
      tx.update(rxRef, {
        status: 'processing',
        acceptedBy: pharmacist.uid,
        acceptedByName: acceptedName,
        acceptedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await syncPrescriptionLookupIndexById(prescription.id);

    await createAuditLog({
      actorId: pharmacist.uid,
      actorName: acceptedName,
      actorRole: pharmacist.role,
      action: 'ACCEPT_PRESCRIPTION',
      targetType: 'prescription',
      targetId: prescription.id,
      details: `Tiếp nhận đơn thuốc ${prescription.code} cho bệnh nhân ${prescription.patientName}`,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Không tìm thấy') ||
        error.message.includes('đã được tiếp nhận') ||
        error.message.includes('đã được cấp phát') ||
        error.message.includes('đã bị hủy') ||
        error.message.includes('Chỉ đơn thuốc') ||
        error.message.includes('Phiên đăng nhập') ||
        error.message.includes('Chỉ Nhân viên dược'))
    ) {
      throw error;
    }
    handleFirestoreError(error, stepOp, path);
  }
}

export async function cancelPrescription(
  actor: HospitalUser,
  prescription: Prescription,
  reason: string
): Promise<void> {
  const path = `prescriptions/${prescription.id}`;
  let stepOp = OperationType.UPDATE;
  try {
    if (!auth.currentUser || auth.currentUser.uid !== actor.uid) {
      throw new Error('Phiên đăng nhập không khớp với tài khoản hiện tại. Vui lòng tải lại trang.');
    }
    if (actor.role !== 'doctor' && actor.role !== 'pharmacist' && actor.role !== 'admin') {
      throw new Error('Tài khoản hiện tại không có quyền hủy đơn thuốc.');
    }

    await runTransaction(db, async (tx) => {
      const rxRef = doc(db, 'prescriptions', prescription.id);
      stepOp = OperationType.GET;
      const rxSnap = await tx.get(rxRef);
      if (!rxSnap.exists()) {
        throw new Error('Không tìm thấy đơn thuốc.');
      }
      const latest = rxSnap.data() as Prescription;
      if (latest.status === 'dispensed') {
        throw new Error('Đơn thuốc đã cấp phát, không thể hủy.');
      }
      if (latest.status === 'cancelled') {
        throw new Error('Đơn thuốc đã bị hủy trước đó.');
      }
      if (latest.status !== 'pending' && latest.status !== 'processing') {
        throw new Error('Trạng thái đơn thuốc không hợp lệ để hủy.');
      }
      if (actor.role === 'doctor' && (latest.doctorId !== actor.uid || latest.status !== 'pending')) {
        throw new Error('Bác sĩ chỉ có thể hủy đơn thuốc chờ xử lý do chính mình kê.');
      }

      const payload =
        actor.role === 'doctor' && latest.doctorId === actor.uid && latest.status === 'pending'
          ? {
              status: 'cancelled',
              notes: clampString(reason || latest.notes, BLUEPRINT_LIMITS.NOTES_MAX),
              updatedAt: serverTimestamp(),
            }
          : {
              status: 'cancelled',
              pharmacistNote: clampString(reason || 'Đã hủy đơn theo yêu cầu', BLUEPRINT_LIMITS.NOTES_MAX),
              updatedAt: serverTimestamp(),
            };

      stepOp = OperationType.UPDATE;
      tx.update(rxRef, payload);
    });

    await syncPrescriptionLookupIndexById(prescription.id);

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'CANCEL_PRESCRIPTION',
      targetType: 'prescription',
      targetId: prescription.id,
      details: `Hủy đơn thuốc ${prescription.code}. Lý do: ${reason}`,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Không tìm thấy') ||
        error.message.includes('không thể hủy') ||
        error.message.includes('đã bị hủy') ||
        error.message.includes('Trạng thái đơn thuốc') ||
        error.message.includes('Phiên đăng nhập') ||
        error.message.includes('không có quyền') ||
        error.message.includes('Bác sĩ chỉ có thể'))
    ) {
      throw error;
    }
    handleFirestoreError(error, stepOp, path);
  }
}

export interface DispenseLineInput {
  itemId: string;
  actualDispensedQty: number;
}

export async function dispensePrescriptionTransaction(
  pharmacist: HospitalUser,
  prescriptionId: string,
  itemRefsInput: DispenseLineInput[],
  pharmacistNote: string
): Promise<string> {
  const path = `prescriptions/${prescriptionId}`;
  const dispenseId = `disp_${prescriptionId}`;
  const pharmacistName =
    clampString(pharmacist.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Dược sĩ';
  let stepOp = OperationType.WRITE;
  let stepPath = path;
  const debugMeta: Record<string, unknown> = {
    prescriptionId,
    itemCountInput: itemRefsInput.length,
  };

  try {
    if (!auth.currentUser || auth.currentUser.uid !== pharmacist.uid) {
      throw new Error('Phiên đăng nhập không khớp với tài khoản hiện tại. Vui lòng tải lại trang.');
    }
    if (pharmacist.role !== 'pharmacist' && pharmacist.role !== 'admin') {
      throw new Error('Chỉ Nhân viên dược hoặc Quản trị viên mới được xác nhận cấp phát thuốc.');
    }
    if (itemRefsInput.length === 0) {
      throw new Error('Đơn thuốc không có dòng thuốc nào để cấp phát.');
    }

    const qtyMap = new Map<string, number>();
    for (const row of itemRefsInput) {
      if (
        !Number.isFinite(row.actualDispensedQty) ||
        !Number.isInteger(row.actualDispensedQty) ||
        row.actualDispensedQty < 0
      ) {
        throw new Error('Số lượng thực cấp phải là số nguyên không âm.');
      }
      qtyMap.set(row.itemId, row.actualDispensedQty);
    }
    const uniqueItemIds = Array.from(qtyMap.keys());

    // Pre-read & validate prescription items and medicine stock OUTSIDE Step 1's transaction
    // so Step 1 performs strictly 1 tx.get + 1 tx.update regardless of prescription size.
    stepOp = OperationType.GET;
    stepPath = 'prescriptionItems [Kiểm tra danh sách thuốc]';
    const itemSnaps = await Promise.all(
      uniqueItemIds.map((itemId) => getDoc(doc(db, 'prescriptionItems', itemId)))
    );

    const items: PrescriptionItem[] = itemSnaps.map((s) => {
      if (!s.exists()) {
        throw new Error('Không tìm thấy chi tiết dòng thuốc trong đơn.');
      }
      const itemData = s.data() as PrescriptionItem;
      if (itemData.prescriptionId !== prescriptionId) {
        throw new Error('Dòng thuốc không thuộc đơn thuốc đang cấp phát.');
      }
      return itemData;
    });

    let totalDispensed = 0;
    const medDemandMap = new Map<string, number>();
    for (const item of items) {
      const actual = qtyMap.get(item.id) ?? 0;
      if (actual > item.quantity) {
        throw new Error(
          `Thuốc ${item.medicineName}: số lượng cấp thực tế (${actual}) vượt quá số kê (${item.quantity}).`
        );
      }
      medDemandMap.set(item.medicineId, (medDemandMap.get(item.medicineId) ?? 0) + actual);
      totalDispensed += actual;
    }

    const uniqueMedIds = Array.from(new Set(items.map((it) => it.medicineId)));
    stepOp = OperationType.GET;
    stepPath =
      uniqueMedIds.length === 1
        ? `medicines/${uniqueMedIds[0]} [Kiểm tra tồn kho]`
        : 'medicines [Kiểm tra tồn kho]';
    const medSnaps = await Promise.all(
      uniqueMedIds.map((mId) => getDoc(doc(db, 'medicines', mId)))
    );
    const medMap = new Map<string, Medicine>();
    for (const ms of medSnaps) {
      if (!ms.exists()) {
        throw new Error('Có thuốc trong đơn không còn tồn tại trong danh mục kho.');
      }
      const m = ms.data() as Medicine;
      medMap.set(ms.id, m);
    }

    for (const [mId, totalNeeded] of medDemandMap.entries()) {
      const med = medMap.get(mId);
      if (!med) {
        throw new Error('Có thuốc trong đơn không còn tồn tại trong danh mục kho.');
      }
      if (totalNeeded > med.stockQuantity) {
        throw new Error(
          `Thuốc ${med.name} (${med.code}) không đủ tồn kho: cần ${totalNeeded} ${med.unit}, hiện còn ${med.stockQuantity} ${med.unit}.`
        );
      }
    }

    // Bước 1: Khóa đơn sang trạng thái 'dispensed' trong transaction tối giản (chỉ 1 get + 1 update)
    let lockedRx!: Prescription;
    const rxRef = doc(db, 'prescriptions', prescriptionId);
    stepOp = OperationType.WRITE;
    stepPath = `${path} [Bước 1: khóa đơn sang đã cấp phát]`;
    await runTransaction(db, async (tx) => {
      const rxSnap = await tx.get(rxRef);
      if (!rxSnap.exists()) {
        throw new Error('Không tìm thấy đơn thuốc.');
      }
      const rx = rxSnap.data() as Prescription;
      if (rx.status === 'dispensed') {
        throw new Error('Đơn thuốc này đã được cấp phát trước đó. Không thể trừ kho lần 2.');
      }
      if (rx.status === 'cancelled') {
        throw new Error('Đơn thuốc đã bị hủy, không thể cấp phát.');
      }
      if (rx.status !== 'pending' && rx.status !== 'processing') {
        throw new Error('Chỉ đơn thuốc ở trạng thái Chờ xử lý hoặc Đang xử lý mới có thể cấp phát.');
      }

      const rxUpdate: Record<string, unknown> = {
        status: 'dispensed',
        dispensedBy: pharmacist.uid,
        dispensedByName: pharmacistName,
        dispensedAt: serverTimestamp(),
        pharmacistNote: clampString(pharmacistNote, BLUEPRINT_LIMITS.NOTES_MAX),
        updatedAt: serverTimestamp(),
      };

      const hasValidAcceptedBy =
        typeof rx.acceptedBy === 'string' &&
        rx.acceptedBy.trim().length > 0 &&
        rx.acceptedBy.length <= 128;
      const hasValidAcceptedByName =
        typeof rx.acceptedByName === 'string' &&
        rx.acceptedByName.trim().length > 0 &&
        rx.acceptedByName.length <= 100;
      const hasValidAcceptedAt = isFirestoreTimestamp(rx.acceptedAt);

      if (!hasValidAcceptedBy) {
        rxUpdate.acceptedBy = pharmacist.uid;
        rxUpdate.acceptedByName = pharmacistName;
        rxUpdate.acceptedAt = serverTimestamp();
      } else {
        if (!hasValidAcceptedByName) {
          rxUpdate.acceptedByName = pharmacistName;
        }
        if (!hasValidAcceptedAt) {
          rxUpdate.acceptedAt = serverTimestamp();
        }
      }

      debugMeta.step1 = {
        rxStatus: rx.status,
        updateKeys: Object.keys(rxUpdate),
        acceptedByType: typeof rx.acceptedBy,
        acceptedByNameType: typeof rx.acceptedByName,
        acceptedAtType: typeof rx.acceptedAt,
        hasValidAcceptedAt,
      };

      lockedRx = rx;
      tx.update(rxRef, rxUpdate);
    });

    const isDemoRecord = Boolean(lockedRx.isDemo);
    const safeRxCode = clampString(lockedRx.code, BLUEPRINT_LIMITS.RX_CODE_MAX) || prescriptionId;
    const safeDoctorId =
      typeof lockedRx.doctorId === 'string' && lockedRx.doctorId.trim().length > 0
        ? lockedRx.doctorId.trim()
        : pharmacist.uid;
    const safePatientCode =
      clampString(lockedRx.patientCode, BLUEPRINT_LIMITS.PATIENT_CODE_MAX) || 'BN';
    const safePatientName =
      clampString(lockedRx.patientName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX) || 'Bệnh nhân';
    const safeDepartment =
      clampString(lockedRx.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX) || 'Khoa Dược';
    const safeItemCount = Math.max(1, Number(lockedRx.itemCount) || items.length);
    const safePrescribedQty = Math.max(
      1,
      Number(lockedRx.totalQuantity) ||
        items.reduce((sum, it) => sum + Math.max(1, Number(it.quantity) || 1), 0)
    );

    // Bước 2: Tạo phiếu cấp phát 1-1 theo ID xác định disp_<prescriptionId> (zero getAfter())
    stepOp = OperationType.CREATE;
    stepPath = `dispenses/${dispenseId} [Bước 2: tạo phiếu cấp phát]`;
    await setDoc(doc(db, 'dispenses', dispenseId), {
      id: dispenseId,
      prescriptionId,
      prescriptionCode: safeRxCode,
      doctorId: safeDoctorId,
      patientCode: safePatientCode,
      patientName: safePatientName,
      department: safeDepartment,
      pharmacistId: pharmacist.uid,
      pharmacistName,
      itemCount: safeItemCount,
      totalPrescribedQty: safePrescribedQty,
      totalDispensedQty: totalDispensed,
      note: clampString(pharmacistNote, BLUEPRINT_LIMITS.NOTES_MAX),
      dispensedAt: serverTimestamp(),
      isDemo: isDemoRecord,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Bước 3: Trừ kho và ghi sổ xuất theo từng cụm tối đa 4 thuốc/transaction (<= 12 rule calls)
    const demandEntries = Array.from(medDemandMap.entries()).filter(([, qty]) => qty > 0);
    for (let i = 0; i < demandEntries.length; i += STOCK_TX_CHUNK) {
      const slice = demandEntries.slice(i, i + STOCK_TX_CHUNK);
      stepOp = OperationType.WRITE;
      stepPath = `medicines [Bước 3: trừ kho thuốc nhóm ${Math.floor(i / STOCK_TX_CHUNK) + 1}]`;
      await runTransaction(db, async (tx) => {
        const freshSnaps = await Promise.all(
          slice.map(([mId]) => tx.get(doc(db, 'medicines', mId)))
        );

        const freshMeds = slice.map(([mId, totalNeeded], idx) => {
          const snap = freshSnaps[idx];
          if (!snap.exists()) {
            throw new Error('Có thuốc trong đơn không còn tồn tại trong danh mục kho.');
          }
          const med = snap.data() as Medicine;
          const currentStock = Number(med.stockQuantity) || 0;
          if (totalNeeded > currentStock) {
            throw new Error(
              `Thuốc ${med.name} (${med.code}) không đủ tồn kho: cần ${totalNeeded} ${med.unit}, hiện còn ${currentStock} ${med.unit}.`
            );
          }
          return { mId, totalNeeded, med, currentStock };
        });

        for (const { mId, totalNeeded, med, currentStock } of freshMeds) {
          const nextStock = Math.max(0, currentStock - totalNeeded);
          tx.update(doc(db, 'medicines', mId), {
            stockQuantity: nextStock,
            updatedAt: serverTimestamp(),
          });

          const movId = generateSafeId('mov');
          const movPayload = {
            id: movId,
            medicineId: mId,
            medicineCode: clampString(med.code, BLUEPRINT_LIMITS.MED_CODE_MAX) || mId,
            medicineName: clampString(med.name, BLUEPRINT_LIMITS.MED_NAME_MAX) || 'Thuốc',
            type: 'dispense',
            quantityChange: -totalNeeded,
            previousStock: currentStock,
            newStock: nextStock,
            referenceId: clampString(safeRxCode, 128),
            note: clampString(`Cấp phát theo đơn ${safeRxCode} (${safePatientName})`, 300),
            actorId: pharmacist.uid,
            actorName: pharmacistName,
            isDemo: isDemoRecord,
            createdAt: serverTimestamp(),
          };
          tx.set(doc(db, 'medicines', mId, 'movements', movId), movPayload);
          tx.set(doc(db, 'stockMovements', movId), movPayload);
        }
      });
    }

    // Bước 4: Cập nhật số lượng thực cấp từng dòng thuốc theo cụm tối đa 6 dòng/batch (<= 12 rule calls)
    for (let i = 0; i < items.length; i += ITEM_DISPENSE_CHUNK) {
      const slice = items.slice(i, i + ITEM_DISPENSE_CHUNK);
      stepOp = OperationType.UPDATE;
      stepPath = `prescriptionItems [Bước 4: cập nhật thực cấp nhóm ${Math.floor(i / ITEM_DISPENSE_CHUNK) + 1}]`;
      const batch = writeBatch(db);
      for (const item of slice) {
        const actual = qtyMap.get(item.id) ?? 0;
        batch.update(doc(db, 'prescriptionItems', item.id), {
          dispensedQuantity: actual,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    await syncPrescriptionLookupIndexById(prescriptionId);

    try {
      await createAuditLog({
        actorId: pharmacist.uid,
        actorName: pharmacistName,
        actorRole: pharmacist.role,
        action: 'DISPENSE_PRESCRIPTION',
        targetType: 'dispense',
        targetId: dispenseId,
        details: `Hoàn tất cấp phát đơn ${safeRxCode} cho ${safePatientName} (Tổng SL cấp: ${totalDispensed})`,
      });
    } catch (auditErr) {
      console.warn('[DispenseAudit] Non-fatal audit log failure:', auditErr);
    }

    return dispenseId;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('không đủ tồn kho') ||
        error.message.includes('đã được cấp phát') ||
        error.message.includes('vượt quá') ||
        error.message.includes('đã bị hủy') ||
        error.message.includes('không có dòng thuốc') ||
        error.message.includes('Chỉ đơn thuốc') ||
        error.message.includes('Không tìm thấy') ||
        error.message.includes('không thuộc đơn thuốc') ||
        error.message.includes('Số lượng thực cấp') ||
        error.message.includes('Phiên đăng nhập') ||
        error.message.includes('Chỉ Nhân viên dược'))
    ) {
      throw error;
    }
    console.error('[DispenseDebug] Firestore write failed:', {
      stepOp,
      stepPath,
      debugMeta,
    });
    handleFirestoreError(error, stepOp, stepPath);
  }
}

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
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type {
  Dispense,
  HospitalUser,
  Medicine,
  PatientGender,
  Prescription,
  PrescriptionItem,
  UserRole,
} from '../types';
import { generateLookupCode, generatePrescriptionCode, generateSafeId } from '../utils/format';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';
import { createAuditLog } from './auditLogService';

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
  try {
    const rxSnap = await getDoc(doc(db, 'prescriptions', prescriptionId));
    if (!rxSnap.exists()) return null;
    const prescription = rxSnap.data() as Prescription;

    const itemsQuery = query(
      collection(db, 'prescriptionItems'),
      where('prescriptionId', '==', prescriptionId),
      limit(50)
    );
    const itemsSnap = await getDocs(itemsQuery);
    const items = itemsSnap.docs.map((d) => d.data() as PrescriptionItem);
    return { prescription, items };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, rxPath);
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
  quantity: number;
  note: string;
}

export interface CreatePrescriptionInput {
  patientCode: string;
  patientName: string;
  patientDob: string;
  patientGender: PatientGender;
  patientPhone: string;
  diagnosis: string;
  department: string;
  notes: string;
  items: CreatePrescriptionItemInput[];
}

export async function createPrescription(
  doctor: HospitalUser,
  input: CreatePrescriptionInput
): Promise<{ id: string; code: string }> {
  const rxId = generateSafeId('rx');
  const rxCode = generatePrescriptionCode();
  const lookupCode = generateLookupCode();
  const path = `prescriptions/${rxId}`;

  try {
    const batch = writeBatch(db);
    const totalQty = input.items.reduce((acc, it) => acc + Math.max(1, Math.floor(it.quantity)), 0);

    batch.set(doc(db, 'prescriptions', rxId), {
      id: rxId,
      code: rxCode,
      lookupCode,
      patientCode: clampString(input.patientCode.toUpperCase(), BLUEPRINT_LIMITS.PATIENT_CODE_MAX),
      patientName: clampString(input.patientName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX),
      patientDob: clampString(input.patientDob, BLUEPRINT_LIMITS.PATIENT_DOB_MAX),
      patientGender: input.patientGender,
      patientPhone: clampString(input.patientPhone, BLUEPRINT_LIMITS.PHONE_MAX),
      diagnosis: clampString(input.diagnosis, BLUEPRINT_LIMITS.DIAGNOSIS_MAX),
      doctorId: doctor.uid,
      doctorCode: clampString(doctor.staffCode || doctor.uid.slice(0, 8), BLUEPRINT_LIMITS.STAFF_CODE_MAX),
      doctorName: clampString(doctor.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      department: clampString(input.department || doctor.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      prescribedAt: serverTimestamp(),
      status: 'pending',
      itemCount: input.items.length,
      totalQuantity: totalQty,
      notes: clampString(input.notes, BLUEPRINT_LIMITS.NOTES_MAX),
      acceptedBy: '',
      acceptedByName: '',
      dispensedBy: '',
      dispensedByName: '',
      pharmacistNote: '',
      isDemo: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const item of input.items) {
      const itemId = generateSafeId('rxi');
      batch.set(doc(db, 'prescriptionItems', itemId), {
        id: itemId,
        prescriptionId: rxId,
        doctorId: doctor.uid,
        medicineId: item.medicineId,
        medicineCode: clampString(item.medicineCode, BLUEPRINT_LIMITS.MED_CODE_MAX),
        medicineName: clampString(item.medicineName, BLUEPRINT_LIMITS.MED_NAME_MAX),
        concentration: clampString(item.concentration, BLUEPRINT_LIMITS.MED_CONCENTRATION_MAX),
        unit: clampString(item.unit, BLUEPRINT_LIMITS.MED_UNIT_MAX),
        dosage: clampString(item.dosage, BLUEPRINT_LIMITS.DOSAGE_MAX),
        frequency: clampString(item.frequency, BLUEPRINT_LIMITS.FREQUENCY_MAX),
        quantity: Math.max(1, Math.floor(item.quantity)),
        dispensedQuantity: 0,
        note: clampString(item.note, BLUEPRINT_LIMITS.ITEM_NOTE_MAX),
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    await createAuditLog({
      actorId: doctor.uid,
      actorName: doctor.displayName,
      actorRole: doctor.role,
      action: 'CREATE_PRESCRIPTION',
      targetType: 'prescription',
      targetId: rxId,
      details: `Tạo đơn thuốc ${rxCode} cho bệnh nhân ${input.patientName} (${input.patientCode}) - ${input.items.length} thuốc`,
    });

    return { id: rxId, code: rxCode };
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
    const batch = writeBatch(db);
    const totalQty = input.items.reduce((acc, it) => acc + Math.max(1, Math.floor(it.quantity)), 0);

    batch.update(doc(db, 'prescriptions', prescriptionId), {
      patientCode: clampString(input.patientCode.toUpperCase(), BLUEPRINT_LIMITS.PATIENT_CODE_MAX),
      patientName: clampString(input.patientName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX),
      patientDob: clampString(input.patientDob, BLUEPRINT_LIMITS.PATIENT_DOB_MAX),
      patientGender: input.patientGender,
      patientPhone: clampString(input.patientPhone, BLUEPRINT_LIMITS.PHONE_MAX),
      diagnosis: clampString(input.diagnosis, BLUEPRINT_LIMITS.DIAGNOSIS_MAX),
      department: clampString(input.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      itemCount: input.items.length,
      totalQuantity: totalQty,
      notes: clampString(input.notes, BLUEPRINT_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });

    for (const oldItem of existingItems) {
      batch.delete(doc(db, 'prescriptionItems', oldItem.id));
    }

    for (const item of input.items) {
      const itemId = generateSafeId('rxi');
      batch.set(doc(db, 'prescriptionItems', itemId), {
        id: itemId,
        prescriptionId,
        doctorId: actor.uid,
        medicineId: item.medicineId,
        medicineCode: clampString(item.medicineCode, BLUEPRINT_LIMITS.MED_CODE_MAX),
        medicineName: clampString(item.medicineName, BLUEPRINT_LIMITS.MED_NAME_MAX),
        concentration: clampString(item.concentration, BLUEPRINT_LIMITS.MED_CONCENTRATION_MAX),
        unit: clampString(item.unit, BLUEPRINT_LIMITS.MED_UNIT_MAX),
        dosage: clampString(item.dosage, BLUEPRINT_LIMITS.DOSAGE_MAX),
        frequency: clampString(item.frequency, BLUEPRINT_LIMITS.FREQUENCY_MAX),
        quantity: Math.max(1, Math.floor(item.quantity)),
        dispensedQuantity: 0,
        note: clampString(item.note, BLUEPRINT_LIMITS.ITEM_NOTE_MAX),
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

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
  try {
    await updateDoc(doc(db, 'prescriptions', prescription.id), {
      status: 'processing',
      acceptedBy: pharmacist.uid,
      acceptedByName: clampString(pharmacist.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      acceptedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await createAuditLog({
      actorId: pharmacist.uid,
      actorName: pharmacist.displayName,
      actorRole: pharmacist.role,
      action: 'ACCEPT_PRESCRIPTION',
      targetType: 'prescription',
      targetId: prescription.id,
      details: `Tiếp nhận đơn thuốc ${prescription.code} cho bệnh nhân ${prescription.patientName}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelPrescription(
  actor: HospitalUser,
  prescription: Prescription,
  reason: string
): Promise<void> {
  const path = `prescriptions/${prescription.id}`;
  try {
    const payload =
      actor.role === 'doctor' && prescription.doctorId === actor.uid && prescription.status === 'pending'
        ? {
            status: 'cancelled',
            notes: clampString(reason || prescription.notes, BLUEPRINT_LIMITS.NOTES_MAX),
            updatedAt: serverTimestamp(),
          }
        : {
            status: 'cancelled',
            pharmacistNote: clampString(reason || 'Đã hủy đơn theo yêu cầu', BLUEPRINT_LIMITS.NOTES_MAX),
            updatedAt: serverTimestamp(),
          };

    await updateDoc(doc(db, 'prescriptions', prescription.id), payload);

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
    handleFirestoreError(error, OperationType.UPDATE, path);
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
  const dispenseId = generateSafeId('disp');

  try {
    let rxCode = '';
    let patientName = '';
    let totalDispensed = 0;

    await runTransaction(db, async (tx) => {
      const rxRef = doc(db, 'prescriptions', prescriptionId);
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

      rxCode = rx.code;
      patientName = rx.patientName;

      // Read all prescription items & medicines BEFORE any writes
      const qtyMap = new Map<string, number>();
      for (const row of itemRefsInput) {
        qtyMap.set(row.itemId, Math.max(0, Math.floor(row.actualDispensedQty)));
      }

      const itemSnaps = await Promise.all(
        itemRefsInput.map((row) => tx.get(doc(db, 'prescriptionItems', row.itemId)))
      );

      const items: PrescriptionItem[] = itemSnaps.map((s) => {
        if (!s.exists()) {
          throw new Error('Không tìm thấy chi tiết dòng thuốc trong đơn.');
        }
        return s.data() as PrescriptionItem;
      });

      // Deduplicate medicine reads in case the same medicine appears on multiple lines
      const uniqueMedIds = Array.from(new Set(items.map((it) => it.medicineId)));
      const medSnaps = await Promise.all(uniqueMedIds.map((mId) => tx.get(doc(db, 'medicines', mId))));
      const medMap = new Map<string, Medicine>();
      for (const ms of medSnaps) {
        if (!ms.exists()) {
          throw new Error('Có thuốc trong đơn không còn tồn tại trong danh mục kho.');
        }
        const m = ms.data() as Medicine;
        medMap.set(m.id, m);
      }

      // Compute required total per medicine and validate stock
      const medDemandMap = new Map<string, number>();
      for (const item of items) {
        const actual = qtyMap.get(item.id) ?? 0;
        if (actual > item.quantity) {
          throw new Error(`Thuốc ${item.medicineName}: số lượng cấp thực tế (${actual}) vượt quá số kê (${item.quantity}).`);
        }
        medDemandMap.set(item.medicineId, (medDemandMap.get(item.medicineId) ?? 0) + actual);
        totalDispensed += actual;
      }

      for (const [mId, totalNeeded] of medDemandMap.entries()) {
        const med = medMap.get(mId)!;
        if (totalNeeded > med.stockQuantity) {
          throw new Error(
            `Thuốc ${med.name} (${med.code}) không đủ tồn kho: cần ${totalNeeded} ${med.unit}, hiện còn ${med.stockQuantity} ${med.unit}.`
          );
        }
      }

      // Perform atomic writes
      for (const [mId, totalNeeded] of medDemandMap.entries()) {
        if (totalNeeded <= 0) continue;
        const med = medMap.get(mId)!;
        const nextStock = med.stockQuantity - totalNeeded;
        tx.update(doc(db, 'medicines', mId), {
          stockQuantity: nextStock,
          updatedAt: serverTimestamp(),
        });

        const movId = generateSafeId('mov');
        tx.set(doc(db, 'medicines', mId, 'movements', movId), {
          id: movId,
          medicineId: mId,
          medicineCode: med.code,
          medicineName: med.name,
          type: 'dispense',
          quantityChange: -totalNeeded,
          previousStock: med.stockQuantity,
          newStock: nextStock,
          referenceId: rx.code,
          note: `Cấp phát theo đơn ${rx.code} (${rx.patientName})`,
          actorId: pharmacist.uid,
          actorName: clampString(pharmacist.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
          isDemo: false,
          createdAt: serverTimestamp(),
        });
      }

      for (const item of items) {
        const actual = qtyMap.get(item.id) ?? 0;
        tx.update(doc(db, 'prescriptionItems', item.id), {
          dispensedQuantity: actual,
          updatedAt: serverTimestamp(),
        });
      }

      const rxUpdate: Record<string, unknown> = {
        status: 'dispensed',
        dispensedBy: pharmacist.uid,
        dispensedByName: clampString(pharmacist.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        dispensedAt: serverTimestamp(),
        pharmacistNote: clampString(pharmacistNote, BLUEPRINT_LIMITS.NOTES_MAX),
        updatedAt: serverTimestamp(),
      };
      if (!rx.acceptedBy) {
        rxUpdate.acceptedBy = pharmacist.uid;
        rxUpdate.acceptedByName = clampString(pharmacist.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
        rxUpdate.acceptedAt = serverTimestamp();
      }
      tx.update(rxRef, rxUpdate);

      tx.set(doc(db, 'dispenses', dispenseId), {
        id: dispenseId,
        prescriptionId: rx.id,
        prescriptionCode: rx.code,
        doctorId: rx.doctorId,
        patientCode: rx.patientCode,
        patientName: rx.patientName,
        department: rx.department,
        pharmacistId: pharmacist.uid,
        pharmacistName: clampString(pharmacist.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        itemCount: rx.itemCount,
        totalPrescribedQty: rx.totalQuantity,
        totalDispensedQty: totalDispensed,
        note: clampString(pharmacistNote, BLUEPRINT_LIMITS.NOTES_MAX),
        dispensedAt: serverTimestamp(),
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await createAuditLog({
      actorId: pharmacist.uid,
      actorName: pharmacist.displayName,
      actorRole: pharmacist.role,
      action: 'DISPENSE_PRESCRIPTION',
      targetType: 'dispense',
      targetId: dispenseId,
      details: `Hoàn tất cấp phát đơn ${rxCode} cho ${patientName} (Tổng SL cấp: ${totalDispensed})`,
    });

    return dispenseId;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('không đủ tồn kho') ||
        error.message.includes('đã được cấp phát') ||
        error.message.includes('vượt quá') ||
        error.message.includes('đã bị hủy'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

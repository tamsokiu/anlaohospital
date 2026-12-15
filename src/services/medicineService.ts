import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { HospitalUser, Medicine, StockMovement, StockMovementType } from '../types';
import { generateSafeId } from '../utils/format';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';
import { createAuditLog } from './auditLogService';

export function subscribeMedicines(
  onData: (medicines: Medicine[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'medicines';
  const q = query(collection(db, path), orderBy('name', 'asc'), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as Medicine));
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

export async function getMedicineById(medicineId: string): Promise<Medicine | null> {
  const path = `medicines/${medicineId}`;
  try {
    const snap = await getDoc(doc(db, 'medicines', medicineId));
    return snap.exists() ? (snap.data() as Medicine) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeStockMovements(
  medicineId: string,
  onData: (movements: StockMovement[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `medicines/${medicineId}/movements`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as StockMovement));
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

export interface MedicineFormInput {
  code: string;
  name: string;
  activeIngredient: string;
  concentration: string;
  unit: string;
  category: string;
  stockQuantity: number;
  minThreshold: number;
  expiryDate: string;
  manufacturer: string;
  batchNumber: string;
  location: string;
  description: string;
  isActive: boolean;
}

export async function createMedicine(
  actor: HospitalUser,
  input: MedicineFormInput
): Promise<string> {
  const id = generateSafeId('med');
  const path = `medicines/${id}`;
  try {
    await setDoc(doc(db, 'medicines', id), {
      id,
      code: clampString(input.code, BLUEPRINT_LIMITS.MED_CODE_MAX),
      name: clampString(input.name, BLUEPRINT_LIMITS.MED_NAME_MAX),
      activeIngredient: clampString(input.activeIngredient, BLUEPRINT_LIMITS.MED_INGREDIENT_MAX),
      concentration: clampString(input.concentration, BLUEPRINT_LIMITS.MED_CONCENTRATION_MAX),
      unit: clampString(input.unit, BLUEPRINT_LIMITS.MED_UNIT_MAX),
      category: clampString(input.category, BLUEPRINT_LIMITS.MED_CATEGORY_MAX),
      stockQuantity: Math.max(0, Math.floor(input.stockQuantity)),
      minThreshold: Math.max(0, Math.floor(input.minThreshold)),
      expiryDate: input.expiryDate.trim(),
      manufacturer: clampString(input.manufacturer, BLUEPRINT_LIMITS.MED_MANUFACTURER_MAX),
      batchNumber: clampString(input.batchNumber, BLUEPRINT_LIMITS.MED_BATCH_MAX),
      location: clampString(input.location, BLUEPRINT_LIMITS.MED_LOCATION_MAX),
      description: clampString(input.description, BLUEPRINT_LIMITS.MED_DESC_MAX),
      isActive: Boolean(input.isActive),
      isDemo: false,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.stockQuantity > 0) {
      const movId = generateSafeId('mov');
      await setDoc(doc(db, 'medicines', id, 'movements', movId), {
        id: movId,
        medicineId: id,
        medicineCode: clampString(input.code, BLUEPRINT_LIMITS.MED_CODE_MAX),
        medicineName: clampString(input.name, BLUEPRINT_LIMITS.MED_NAME_MAX),
        type: 'import' as StockMovementType,
        quantityChange: Math.floor(input.stockQuantity),
        previousStock: 0,
        newStock: Math.floor(input.stockQuantity),
        referenceId: 'INIT',
        note: 'Khởi tạo tồn kho ban đầu khi thêm mới thuốc',
        actorId: actor.uid,
        actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        isDemo: false,
        createdAt: serverTimestamp(),
      });
    }

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'CREATE_MEDICINE',
      targetType: 'medicine',
      targetId: id,
      details: `Thêm thuốc mới ${input.code} - ${input.name} (Tồn ban đầu: ${input.stockQuantity} ${input.unit})`,
    });

    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMedicineDetails(
  actor: HospitalUser,
  medicineId: string,
  input: Omit<MedicineFormInput, 'stockQuantity'>
): Promise<void> {
  const path = `medicines/${medicineId}`;
  try {
    await updateDoc(doc(db, 'medicines', medicineId), {
      code: clampString(input.code, BLUEPRINT_LIMITS.MED_CODE_MAX),
      name: clampString(input.name, BLUEPRINT_LIMITS.MED_NAME_MAX),
      activeIngredient: clampString(input.activeIngredient, BLUEPRINT_LIMITS.MED_INGREDIENT_MAX),
      concentration: clampString(input.concentration, BLUEPRINT_LIMITS.MED_CONCENTRATION_MAX),
      unit: clampString(input.unit, BLUEPRINT_LIMITS.MED_UNIT_MAX),
      category: clampString(input.category, BLUEPRINT_LIMITS.MED_CATEGORY_MAX),
      minThreshold: Math.max(0, Math.floor(input.minThreshold)),
      expiryDate: input.expiryDate.trim(),
      manufacturer: clampString(input.manufacturer, BLUEPRINT_LIMITS.MED_MANUFACTURER_MAX),
      batchNumber: clampString(input.batchNumber, BLUEPRINT_LIMITS.MED_BATCH_MAX),
      location: clampString(input.location, BLUEPRINT_LIMITS.MED_LOCATION_MAX),
      description: clampString(input.description, BLUEPRINT_LIMITS.MED_DESC_MAX),
      isActive: Boolean(input.isActive),
      updatedAt: serverTimestamp(),
    });

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'UPDATE_MEDICINE',
      targetType: 'medicine',
      targetId: medicineId,
      details: `Cập nhật thông tin thuốc ${input.code} - ${input.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordStockMovement(
  actor: HospitalUser,
  medicineId: string,
  type: 'import' | 'export' | 'adjustment',
  quantity: number,
  note: string,
  referenceId = ''
): Promise<void> {
  const path = `medicines/${medicineId}`;
  try {
    const qty = Math.floor(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error('Số lượng nhập/xuất phải là số nguyên dương lớn hơn 0.');
    }

    let finalPrev = 0;
    let finalNext = 0;
    let medCode = '';
    let medName = '';

    await runTransaction(db, async (tx) => {
      const medRef = doc(db, 'medicines', medicineId);
      const medSnap = await tx.get(medRef);
      if (!medSnap.exists()) {
        throw new Error('Không tìm thấy thuốc trong kho.');
      }
      const med = medSnap.data() as Medicine;
      finalPrev = med.stockQuantity;
      medCode = med.code;
      medName = med.name;

      let delta = qty;
      if (type === 'export') {
        if (qty > med.stockQuantity) {
          throw new Error(`Không thể xuất kho ${qty} ${med.unit} (Tồn hiện tại: ${med.stockQuantity}).`);
        }
        delta = -qty;
        finalNext = med.stockQuantity - qty;
      } else if (type === 'import') {
        delta = qty;
        finalNext = med.stockQuantity + qty;
      } else {
        // adjustment sets exact quantity or delta
        delta = qty - med.stockQuantity;
        finalNext = qty;
      }

      tx.update(medRef, {
        stockQuantity: finalNext,
        updatedAt: serverTimestamp(),
      });

      const movId = generateSafeId('mov');
      tx.set(doc(db, 'medicines', medicineId, 'movements', movId), {
        id: movId,
        medicineId,
        medicineCode: med.code,
        medicineName: med.name,
        type,
        quantityChange: delta,
        previousStock: finalPrev,
        newStock: finalNext,
        referenceId: clampString(referenceId || type.toUpperCase(), 128),
        note: clampString(note || 'Cập nhật tồn kho', 300),
        actorId: actor.uid,
        actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        isDemo: false,
        createdAt: serverTimestamp(),
      });
    });

    const typeLabel = type === 'import' ? 'Nhập kho' : type === 'export' ? 'Xuất kho' : 'Kiểm kê điều chỉnh';
    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'STOCK_MOVEMENT',
      targetType: 'medicine',
      targetId: medicineId,
      details: `${typeLabel} ${medCode} (${medName}): ${finalPrev} -> ${finalNext}. Ghi chú: ${note}`,
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Không thể xuất') || error.message.includes('Số lượng'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMedicine(actor: HospitalUser, medicine: Medicine): Promise<void> {
  const path = `medicines/${medicine.id}`;
  try {
    await deleteDoc(doc(db, 'medicines', medicine.id));
    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'DELETE_MEDICINE',
      targetType: 'medicine',
      targetId: medicine.id,
      details: `Xóa thuốc ${medicine.code} - ${medicine.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

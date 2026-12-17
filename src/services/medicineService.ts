import {
  collection,
  collectionGroup,
  deleteDoc,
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
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { CONTROLLED_MEDICINES_NH } from '../data/controlledMedicinesNH';
import { HOSPITAL_MEDICINES_100 } from '../data/hospitalMedicines100';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type {
  HospitalUser,
  Medicine,
  PrescriptionTypeCode,
  StockMovement,
  StockMovementType,
} from '../types';
import { generateSafeId } from '../utils/format';
import { classifyMedicineLegalGroup } from '../utils/prescriptionClassification';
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

export function subscribeAllStockMovements(
  onData: (movements: StockMovement[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'stockMovements';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(400));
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

/**
 * Fetches historical movements stored in medicines/{medicineId}/movements subcollections
 * (created before /stockMovements ledger mirroring was introduced). Uses an unordered
 * collectionGroup query so no custom composite/collection-group index is required.
 */
export async function fetchLegacyStockMovements(): Promise<StockMovement[]> {
  try {
    const q = query(collectionGroup(db, 'movements'), limit(400));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StockMovement);
  } catch (error) {
    console.warn('[StockHistory] Unable to load legacy subcollection movements:', error);
    return [];
  }
}

export interface MedicineFormInput {
  code: string;
  name: string;
  activeIngredient: string;
  concentration: string;
  unit: string;
  category: string;
  legalClassification?: PrescriptionTypeCode;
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
  const resolvedLegalType: PrescriptionTypeCode =
    input.legalClassification ||
    classifyMedicineLegalGroup({
      activeIngredient: input.activeIngredient,
      name: input.name,
      category: input.category,
    }).type;
  try {
    await setDoc(doc(db, 'medicines', id), {
      id,
      code: clampString(input.code, BLUEPRINT_LIMITS.MED_CODE_MAX),
      name: clampString(input.name, BLUEPRINT_LIMITS.MED_NAME_MAX),
      activeIngredient: clampString(input.activeIngredient, BLUEPRINT_LIMITS.MED_INGREDIENT_MAX),
      concentration: clampString(input.concentration, BLUEPRINT_LIMITS.MED_CONCENTRATION_MAX),
      unit: clampString(input.unit, BLUEPRINT_LIMITS.MED_UNIT_MAX),
      category: clampString(input.category, BLUEPRINT_LIMITS.MED_CATEGORY_MAX),
      legalClassification: resolvedLegalType,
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
      const movPayload = {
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
      };
      const initBatch = writeBatch(db);
      initBatch.set(doc(db, 'medicines', id, 'movements', movId), movPayload);
      initBatch.set(doc(db, 'stockMovements', movId), movPayload);
      await initBatch.commit();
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
  const resolvedLegalType: PrescriptionTypeCode =
    input.legalClassification ||
    classifyMedicineLegalGroup({
      activeIngredient: input.activeIngredient,
      name: input.name,
      category: input.category,
    }).type;
  try {
    await updateDoc(doc(db, 'medicines', medicineId), {
      code: clampString(input.code, BLUEPRINT_LIMITS.MED_CODE_MAX),
      name: clampString(input.name, BLUEPRINT_LIMITS.MED_NAME_MAX),
      activeIngredient: clampString(input.activeIngredient, BLUEPRINT_LIMITS.MED_INGREDIENT_MAX),
      concentration: clampString(input.concentration, BLUEPRINT_LIMITS.MED_CONCENTRATION_MAX),
      unit: clampString(input.unit, BLUEPRINT_LIMITS.MED_UNIT_MAX),
      category: clampString(input.category, BLUEPRINT_LIMITS.MED_CATEGORY_MAX),
      legalClassification: resolvedLegalType,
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
      const movPayload = {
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
      };
      tx.set(doc(db, 'medicines', medicineId, 'movements', movId), movPayload);
      tx.set(doc(db, 'stockMovements', movId), movPayload);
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

function daysFromNowIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function seedHospitalCatalog100(
  actor: HospitalUser
): Promise<{ addedCount: number; skippedCount: number; totalCatalog: number }> {
  if (actor.role !== 'admin') {
    throw new Error('Chỉ Quản trị viên (Admin) mới được phép nạp danh mục 100 thuốc chuẩn bệnh viện.');
  }

  try {
    const existingSnap = await getDocs(query(collection(db, 'medicines'), limit(300)));
    const existingIds = new Set<string>();
    const existingCodes = new Set<string>();
    existingSnap.docs.forEach((d) => {
      existingIds.add(d.id);
      const data = d.data() as Partial<Medicine>;
      if (data.code) existingCodes.add(data.code.trim().toUpperCase());
    });

    const combinedCatalog = [
      ...HOSPITAL_MEDICINES_100.map((item) => ({
        ...item,
        legalClassification: classifyMedicineLegalGroup({
          activeIngredient: item.activeIngredient,
          name: item.name,
          category: item.category,
        }).type,
      })),
      ...CONTROLLED_MEDICINES_NH,
    ];

    const missing = combinedCatalog.filter(
      (item) => !existingIds.has(item.id) && !existingCodes.has(item.code.toUpperCase())
    );

    if (missing.length === 0) {
      return {
        addedCount: 0,
        skippedCount: combinedCatalog.length,
        totalCatalog: combinedCatalog.length,
      };
    }

    const CHUNK_SIZE = 15;
    for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
      const slice = missing.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of slice) {
        batch.set(doc(db, 'medicines', item.id), {
          id: item.id,
          code: clampString(item.code, BLUEPRINT_LIMITS.MED_CODE_MAX),
          name: clampString(item.name, BLUEPRINT_LIMITS.MED_NAME_MAX),
          activeIngredient: clampString(item.activeIngredient, BLUEPRINT_LIMITS.MED_INGREDIENT_MAX),
          concentration: clampString(item.concentration, BLUEPRINT_LIMITS.MED_CONCENTRATION_MAX),
          unit: clampString(item.unit, BLUEPRINT_LIMITS.MED_UNIT_MAX),
          category: clampString(item.category, BLUEPRINT_LIMITS.MED_CATEGORY_MAX),
          legalClassification: item.legalClassification,
          stockQuantity: Math.max(0, Math.floor(item.stockQuantity)),
          minThreshold: Math.max(0, Math.floor(item.minThreshold)),
          expiryDate: daysFromNowIso(item.expiryDaysOffset),
          manufacturer: clampString(item.manufacturer, BLUEPRINT_LIMITS.MED_MANUFACTURER_MAX),
          batchNumber: clampString(item.batchNumber, BLUEPRINT_LIMITS.MED_BATCH_MAX),
          location: clampString(item.location, BLUEPRINT_LIMITS.MED_LOCATION_MAX),
          description: clampString(item.description, BLUEPRINT_LIMITS.MED_DESC_MAX),
          isActive: true,
          isDemo: false,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'SEED_HOSPITAL_CATALOG_100',
      targetType: 'medicine',
      targetId: 'catalog_100',
      details: `Nạp danh mục ${missing.length} thuốc bệnh viện (bao gồm thuốc Gây nghiện N & Hướng thần/Tiền chất H; tổng bộ chuẩn: ${combinedCatalog.length})`,
    });

    return {
      addedCount: missing.length,
      skippedCount: combinedCatalog.length - missing.length,
      totalCatalog: combinedCatalog.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'medicines');
  }
}

export async function seedControlledMedicinesNH(
  actor: HospitalUser
): Promise<{ addedCount: number; skippedCount: number; totalCatalog: number }> {
  if (actor.role !== 'admin' && actor.role !== 'pharmacist') {
    throw new Error(
      'Chỉ Quản trị viên (Admin) hoặc Dược sĩ mới được phép nạp danh mục thuốc Gây nghiện (N) & Hướng thần/Tiền chất (H).'
    );
  }

  try {
    const existingSnap = await getDocs(query(collection(db, 'medicines'), limit(300)));
    const existingIds = new Set<string>();
    const existingCodes = new Set<string>();
    existingSnap.docs.forEach((d) => {
      existingIds.add(d.id);
      const data = d.data() as Partial<Medicine>;
      if (data.code) existingCodes.add(data.code.trim().toUpperCase());
    });

    const missing = CONTROLLED_MEDICINES_NH.filter(
      (item) => !existingIds.has(item.id) && !existingCodes.has(item.code.toUpperCase())
    );

    if (missing.length === 0) {
      return {
        addedCount: 0,
        skippedCount: CONTROLLED_MEDICINES_NH.length,
        totalCatalog: CONTROLLED_MEDICINES_NH.length,
      };
    }

    const batch = writeBatch(db);
    for (const item of missing) {
      batch.set(doc(db, 'medicines', item.id), {
        id: item.id,
        code: clampString(item.code, BLUEPRINT_LIMITS.MED_CODE_MAX),
        name: clampString(item.name, BLUEPRINT_LIMITS.MED_NAME_MAX),
        activeIngredient: clampString(item.activeIngredient, BLUEPRINT_LIMITS.MED_INGREDIENT_MAX),
        concentration: clampString(item.concentration, BLUEPRINT_LIMITS.MED_CONCENTRATION_MAX),
        unit: clampString(item.unit, BLUEPRINT_LIMITS.MED_UNIT_MAX),
        category: clampString(item.category, BLUEPRINT_LIMITS.MED_CATEGORY_MAX),
        legalClassification: item.legalClassification,
        stockQuantity: Math.max(0, Math.floor(item.stockQuantity)),
        minThreshold: Math.max(0, Math.floor(item.minThreshold)),
        expiryDate: daysFromNowIso(item.expiryDaysOffset),
        manufacturer: clampString(item.manufacturer, BLUEPRINT_LIMITS.MED_MANUFACTURER_MAX),
        batchNumber: clampString(item.batchNumber, BLUEPRINT_LIMITS.MED_BATCH_MAX),
        location: clampString(item.location, BLUEPRINT_LIMITS.MED_LOCATION_MAX),
        description: clampString(item.description, BLUEPRINT_LIMITS.MED_DESC_MAX),
        isActive: true,
        isDemo: false,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'SEED_CONTROLLED_MEDICINES_NH',
      targetType: 'medicine',
      targetId: 'controlled_nh',
      details: `Nạp ${missing.length} thuốc kiểm soát đặc biệt (Nhóm N - Gây nghiện & Nhóm H - Hướng thần/Tiền chất)`,
    });

    return {
      addedCount: missing.length,
      skippedCount: CONTROLLED_MEDICINES_NH.length - missing.length,
      totalCatalog: CONTROLLED_MEDICINES_NH.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'medicines');
  }
}

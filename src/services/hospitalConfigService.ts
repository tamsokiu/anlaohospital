import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { HospitalConfig, HospitalUser } from '../types';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';
import { createAuditLog } from './auditLogService';

const LEGACY_FACILITY_ADDRESS = 'Số 189 Hoàng Thiết Tâm, Kiến An, Hải Phòng';
const LEGACY_FACILITY_PHONE = '0225.3922.666';

export const OFFICIAL_HOSPITAL_ADDRESS = 'Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng';
export const OFFICIAL_HOSPITAL_PHONE = '0225 3825 888';

export function normalizeFacilityAddress(address?: string | null): string {
  const trimmed = (address ?? '').trim();
  if (!trimmed || trimmed === LEGACY_FACILITY_ADDRESS || trimmed.includes('189 Hoàng Thiết Tâm')) {
    return OFFICIAL_HOSPITAL_ADDRESS;
  }
  return trimmed;
}

export function normalizeFacilityPhone(phone?: string | null): string {
  const trimmed = (phone ?? '').trim();
  if (!trimmed || trimmed === LEGACY_FACILITY_PHONE || trimmed.replace(/[\s.]/g, '') === '02253922666') {
    return OFFICIAL_HOSPITAL_PHONE;
  }
  return trimmed;
}

export const DEFAULT_HOSPITAL_CONFIG: Omit<HospitalConfig, 'updatedBy' | 'updatedAt'> = {
  id: 'facility',
  facilityCode: '', // Không tự tạo mã cơ sở giả — Admin cấu hình khi được Sở/Bộ Y tế cấp
  facilityName: 'Bệnh viện Đa khoa Quốc tế An Lão',
  facilityAddress: OFFICIAL_HOSPITAL_ADDRESS,
  facilityPhone: OFFICIAL_HOSPITAL_PHONE,
};

const FACILITY_DOC_PATH = 'hospitalSettings/facility';

export async function getHospitalConfig(): Promise<HospitalConfig> {
  try {
    const snap = await getDoc(doc(db, 'hospitalSettings', 'facility'));
    if (!snap.exists()) {
      return {
        ...DEFAULT_HOSPITAL_CONFIG,
        updatedBy: '',
      };
    }
    const data = snap.data() as Partial<HospitalConfig>;
    return {
      id: 'facility',
      facilityCode: (data.facilityCode ?? '').trim().toUpperCase(),
      facilityName: data.facilityName || DEFAULT_HOSPITAL_CONFIG.facilityName,
      facilityAddress: normalizeFacilityAddress(data.facilityAddress),
      facilityPhone: normalizeFacilityPhone(data.facilityPhone),
      updatedBy: data.updatedBy ?? '',
      updatedAt: data.updatedAt,
    };
  } catch {
    return {
      ...DEFAULT_HOSPITAL_CONFIG,
      updatedBy: '',
    };
  }
}

export function subscribeHospitalConfig(
  onData: (config: HospitalConfig) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'hospitalSettings', 'facility'),
    (snap) => {
      if (!snap.exists()) {
        onData({ ...DEFAULT_HOSPITAL_CONFIG, updatedBy: '' });
        return;
      }
      const data = snap.data() as Partial<HospitalConfig>;
      onData({
        id: 'facility',
        facilityCode: (data.facilityCode ?? '').trim().toUpperCase(),
        facilityName: data.facilityName || DEFAULT_HOSPITAL_CONFIG.facilityName,
        facilityAddress: normalizeFacilityAddress(data.facilityAddress),
        facilityPhone: normalizeFacilityPhone(data.facilityPhone),
        updatedBy: data.updatedBy ?? '',
        updatedAt: data.updatedAt,
      });
    },
    () => {
      onData({ ...DEFAULT_HOSPITAL_CONFIG, updatedBy: '' });
    }
  );
}

export async function saveHospitalConfig(
  adminUser: HospitalUser,
  input: {
    facilityCode: string;
    facilityName: string;
    facilityAddress: string;
    facilityPhone: string;
  }
): Promise<void> {
  if (adminUser.role !== 'admin') {
    throw new Error('Chỉ Quản trị viên (Admin) mới được phép cấu hình thông tin cơ sở khám chữa bệnh.');
  }

  const cleanCode = input.facilityCode.trim().toUpperCase();
  if (cleanCode !== '' && !/^[A-Z0-9]{5}$/.test(cleanCode)) {
    throw new Error('Mã cơ sở khám bệnh, chữa bệnh phải để trống (khi chưa cấp) hoặc đúng 5 ký tự chữ hoa/số.');
  }

  const cleanName = clampString(input.facilityName, BLUEPRINT_LIMITS.FACILITY_NAME_MAX);
  const cleanAddress = clampString(input.facilityAddress, BLUEPRINT_LIMITS.FACILITY_ADDRESS_MAX);
  const cleanPhone = clampString(input.facilityPhone, BLUEPRINT_LIMITS.PHONE_MAX);

  if (!cleanName) throw new Error('Tên đơn vị không được để trống.');
  if (!cleanAddress) throw new Error('Địa chỉ cơ sở không được để trống.');

  try {
    await setDoc(doc(db, 'hospitalSettings', 'facility'), {
      id: 'facility',
      facilityCode: cleanCode,
      facilityName: cleanName,
      facilityAddress: cleanAddress,
      facilityPhone: cleanPhone,
      updatedBy: adminUser.uid,
      updatedAt: serverTimestamp(),
    });

    await createAuditLog({
      actorId: adminUser.uid,
      actorName: adminUser.displayName,
      actorRole: adminUser.role,
      action: 'UPDATE_HOSPITAL_CONFIG',
      targetType: 'system',
      targetId: 'facility',
      details: `Cập nhật thông tin cơ sở KCB: ${cleanName}${cleanCode ? ` (Mã CS: ${cleanCode})` : ' (Chưa cấp mã CS)'}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, FACILITY_DOC_PATH);
  }
}

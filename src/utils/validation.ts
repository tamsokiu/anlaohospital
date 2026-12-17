// Synchronized directly with firebase-blueprint.json limits and patterns

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  EXPIRY_DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  DISPLAY_NAME_MAX: 100,
  EMAIL_MAX: 160,
  STAFF_CODE_MAX: 32,
  DEPARTMENT_MAX: 100,
  PHONE_MAX: 24,
  AVATAR_URL_MAX: 120000,
  MED_CODE_MAX: 40,
  MED_NAME_MAX: 140,
  MED_INGREDIENT_MAX: 140,
  MED_CONCENTRATION_MAX: 60,
  MED_UNIT_MAX: 30,
  MED_CATEGORY_MAX: 80,
  MED_MANUFACTURER_MAX: 120,
  MED_BATCH_MAX: 60,
  MED_LOCATION_MAX: 80,
  MED_DESC_MAX: 500,
  RX_CODE_MAX: 40,
  FACILITY_CODE_MAX: 10,
  FACILITY_NAME_MAX: 160,
  FACILITY_ADDRESS_MAX: 240,
  PATIENT_CODE_MAX: 40,
  PATIENT_NAME_MAX: 120,
  PATIENT_ID_NUMBER_MAX: 32,
  PATIENT_DOB_MAX: 20,
  PATIENT_WEIGHT_MAX: 16,
  PATIENT_INSURANCE_MAX: 32,
  PATIENT_ADDRESS_MAX: 240,
  GUARDIAN_NAME_MAX: 120,
  DIAGNOSIS_MAX: 300,
  NOTES_MAX: 500,
  ADVICE_MAX: 300,
  FOLLOW_UP_MAX: 200,
  PURCHASE_DEADLINE_MAX: 160,
  TREATMENT_BATCH_MAX: 40,
  BATCH_DATE_RANGE_MAX: 80,
  RECEIVER_NAME_MAX: 120,
  DOSAGE_MAX: 120,
  FREQUENCY_MAX: 120,
  ROUTE_MAX: 60,
  TIMING_MAX: 100,
  DURATION_MAX: 40,
  ITEM_NOTE_MAX: 300,
  AUDIT_DETAILS_MAX: 500,
  MAX_RX_ITEMS: 50,
} as const;

export function clampString(val: string, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export function getPatientAgeInMonths(dobIso: string, refDate = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test((dobIso || '').trim())) return null;
  const [y, m, d] = dobIso.split('-').map(Number);
  const birth = new Date(y, m - 1, d);
  if (Number.isNaN(birth.getTime())) return null;
  const months =
    (refDate.getFullYear() - birth.getFullYear()) * 12 +
    (refDate.getMonth() - birth.getMonth()) -
    (refDate.getDate() < birth.getDate() ? 1 : 0);
  return Math.max(0, months);
}

export function isChildUnder72Months(dobIso: string, refDate = new Date()): boolean {
  const months = getPatientAgeInMonths(dobIso, refDate);
  return months !== null && months < 72;
}

export interface PrescriptionDraftValidationInput {
  prescriptionType?: 'C' | 'N' | 'H';
  patientCode: string;
  patientName: string;
  patientIdNumber?: string;
  patientDob: string;
  patientGender: string;
  patientWeight: string;
  patientAddress: string;
  guardianName: string;
  diagnosis: string;
  department: string;
  items: Array<{
    medicineId: string;
    dosage: string;
    frequency: string;
    route: string;
    timing: string;
    durationDays: string;
    quantity: number;
  }>;
}

export function validatePrescriptionForm(input: PrescriptionDraftValidationInput): string | null {
  if (!input.patientCode.trim()) return 'Vui lòng nhập hoặc chọn mã bệnh nhân.';
  if (!input.patientName.trim()) return 'Vui lòng nhập họ và tên người bệnh.';
  if (!input.patientDob.trim()) return 'Vui lòng nhập ngày sinh người bệnh.';
  if (!['Nam', 'Nữ', 'Khác'].includes(input.patientGender)) return 'Vui lòng chọn giới tính hợp lệ.';
  if (!input.patientAddress.trim()) {
    return 'Vui lòng nhập nơi thường trú / nơi tạm trú / nơi ở hiện tại theo Thông tư 26/2025/TT-BYT.';
  }
  if (
    (input.prescriptionType === 'N' || input.prescriptionType === 'H') &&
    !(input.patientIdNumber ?? '').trim()
  ) {
    return `Đơn thuốc "${input.prescriptionType}" (${input.prescriptionType === 'N' ? 'Gây nghiện' : 'Hướng thần / Tiền chất'}) bắt buộc có số CCCD / ĐDCN / Hộ chiếu của người bệnh theo Thông tư 26/2025/TT-BYT.`;
  }
  if (isChildUnder72Months(input.patientDob)) {
    if (!input.patientWeight.trim()) {
      return 'Trẻ dưới 72 tháng tuổi bắt buộc ghi cân nặng (kg) theo Thông tư 26/2025/TT-BYT.';
    }
    if (!input.guardianName.trim()) {
      return 'Trẻ dưới 72 tháng tuổi bắt buộc ghi họ và tên người đưa trẻ đến khám bệnh, chữa bệnh.';
    }
  }
  if (!input.diagnosis.trim()) return 'Vui lòng nhập chẩn đoán.';
  if (!input.department.trim()) return 'Vui lòng chọn khoa/phòng kê đơn.';
  if (input.items.length === 0) return 'Đơn thuốc phải có ít nhất 1 loại thuốc.';
  if (input.items.length > BLUEPRINT_LIMITS.MAX_RX_ITEMS) {
    return `Một đơn thuốc tối đa ${BLUEPRINT_LIMITS.MAX_RX_ITEMS} dòng thuốc.`;
  }

  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i];
    if (!item.medicineId) return `Dòng thuốc #${i + 1}: Vui lòng chọn thuốc trong danh mục.`;
    if (!item.dosage.trim()) return `Dòng thuốc #${i + 1}: Vui lòng nhập liều dùng mỗi lần.`;
    if (!item.frequency.trim()) return `Dòng thuốc #${i + 1}: Vui lòng nhập số lần sử dụng trong ngày.`;
    if (!item.route.trim()) return `Dòng thuốc #${i + 1}: Vui lòng nhập đường dùng.`;
    if (!item.timing.trim()) return `Dòng thuốc #${i + 1}: Vui lòng nhập thời điểm dùng.`;
    if (!item.durationDays.trim()) return `Dòng thuốc #${i + 1}: Vui lòng nhập số ngày sử dụng.`;
    if (!Number.isFinite(item.quantity) || item.quantity < 1 || !Number.isInteger(item.quantity)) {
      return `Dòng thuốc #${i + 1}: Số lượng hoặc thể tích phải là số nguyên dương lớn hơn 0.`;
    }
  }

  return null;
}

export function validatePatientForm(input: {
  patientCode: string;
  fullName: string;
  dob: string;
  gender: string;
  address: string;
  weight?: string;
  guardianName?: string;
}): string | null {
  if (!input.patientCode.trim()) return 'Vui lòng nhập mã bệnh nhân.';
  if (!input.fullName.trim()) return 'Vui lòng nhập họ tên bệnh nhân.';
  if (!input.dob.trim()) return 'Vui lòng nhập ngày sinh bệnh nhân.';
  if (!['Nam', 'Nữ', 'Khác'].includes(input.gender)) return 'Vui lòng chọn giới tính hợp lệ.';
  if (!input.address.trim()) return 'Vui lòng nhập nơi thường trú / tạm trú / nơi ở hiện tại.';
  if (isChildUnder72Months(input.dob)) {
    if (!(input.weight ?? '').trim()) return 'Trẻ dưới 72 tháng tuổi cần ghi cân nặng (kg).';
    if (!(input.guardianName ?? '').trim()) return 'Trẻ dưới 72 tháng tuổi cần ghi họ tên người đưa trẻ đến khám.';
  }
  return null;
}

export function validateMedicineForm(input: {
  code: string;
  name: string;
  concentration: string;
  unit: string;
  category: string;
  stockQuantity: number;
  minThreshold: number;
  expiryDate: string;
}): string | null {
  if (!input.code.trim()) return 'Vui lòng nhập mã thuốc.';
  if (!input.name.trim()) return 'Vui lòng nhập tên thuốc.';
  if (!input.concentration.trim()) return 'Vui lòng nhập hàm lượng.';
  if (!input.unit.trim()) return 'Vui lòng nhập đơn vị tính.';
  if (!input.category.trim()) return 'Vui lòng nhập nhóm thuốc.';
  if (!Number.isFinite(input.stockQuantity) || input.stockQuantity < 0) {
    return 'Số lượng tồn kho không hợp lệ (>= 0).';
  }
  if (!Number.isFinite(input.minThreshold) || input.minThreshold < 0) {
    return 'Ngưỡng cảnh báo tồn kho không hợp lệ (>= 0).';
  }
  if (!BLUEPRINT_LIMITS.EXPIRY_DATE_PATTERN.test(input.expiryDate.trim())) {
    return 'Hạn sử dụng phải đúng định dạng YYYY-MM-DD.';
  }
  return null;
}

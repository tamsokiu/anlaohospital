// Synchronized directly with firebase-blueprint.json limits and patterns

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  EXPIRY_DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  DISPLAY_NAME_MAX: 100,
  EMAIL_MAX: 160,
  STAFF_CODE_MAX: 32,
  DEPARTMENT_MAX: 100,
  PHONE_MAX: 24,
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
  PATIENT_CODE_MAX: 40,
  PATIENT_NAME_MAX: 120,
  PATIENT_DOB_MAX: 20,
  DIAGNOSIS_MAX: 300,
  NOTES_MAX: 500,
  DOSAGE_MAX: 120,
  FREQUENCY_MAX: 120,
  ITEM_NOTE_MAX: 300,
  AUDIT_DETAILS_MAX: 500,
  MAX_RX_ITEMS: 50,
} as const;

export function clampString(val: string, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export interface PrescriptionDraftValidationInput {
  patientCode: string;
  patientName: string;
  patientDob: string;
  patientGender: string;
  diagnosis: string;
  department: string;
  items: Array<{
    medicineId: string;
    dosage: string;
    frequency: string;
    quantity: number;
  }>;
}

export function validatePrescriptionForm(input: PrescriptionDraftValidationInput): string | null {
  if (!input.patientCode.trim()) return 'Vui lòng nhập mã bệnh nhân.';
  if (!input.patientName.trim()) return 'Vui lòng nhập họ và tên bệnh nhân.';
  if (!input.patientDob.trim()) return 'Vui lòng nhập ngày sinh bệnh nhân.';
  if (!['Nam', 'Nữ', 'Khác'].includes(input.patientGender)) return 'Vui lòng chọn giới tính hợp lệ.';
  if (!input.diagnosis.trim()) return 'Vui lòng nhập chẩn đoán lâm sàng.';
  if (!input.department.trim()) return 'Vui lòng chọn khoa/phòng kê đơn.';
  if (input.items.length === 0) return 'Đơn thuốc phải có ít nhất 1 loại thuốc.';
  if (input.items.length > BLUEPRINT_LIMITS.MAX_RX_ITEMS) {
    return `Một đơn thuốc tối đa ${BLUEPRINT_LIMITS.MAX_RX_ITEMS} dòng thuốc.`;
  }

  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i];
    if (!item.medicineId) return `Dòng thuốc #${i + 1}: Vui lòng chọn thuốc trong danh mục.`;
    if (!item.dosage.trim()) return `Dòng thuốc #${i + 1}: Vui lòng nhập liều dùng.`;
    if (!item.frequency.trim()) return `Dòng thuốc #${i + 1}: Vui lòng nhập tần suất sử dụng.`;
    if (!Number.isFinite(item.quantity) || item.quantity < 1 || !Number.isInteger(item.quantity)) {
      return `Dòng thuốc #${i + 1}: Số lượng phải là số nguyên dương lớn hơn 0.`;
    }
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

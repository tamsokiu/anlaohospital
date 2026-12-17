import type { Timestamp } from 'firebase/firestore';

export type StaffRole = 'admin' | 'doctor' | 'pharmacist' | 'manager' | 'receptionist';
export type UserRole = StaffRole | 'pending';
export type UserAccountStatus = 'pending' | 'active' | 'blocked';

export type PrescriptionStatus = 'pending' | 'processing' | 'dispensed' | 'cancelled';

export type PrescriptionTypeCode = 'C' | 'N' | 'H';

export type PatientGender = 'Nam' | 'Nữ' | 'Khác';

export type StockMovementType = 'import' | 'export' | 'dispense' | 'adjustment';

export type AuditTargetType =
  | 'auth'
  | 'prescription'
  | 'medicine'
  | 'dispense'
  | 'user'
  | 'appointment'
  | 'system';

export type AppointmentSource = 'homepage' | 'walk_in';
export type AppointmentStatus =
  | 'pending'
  | 'checked_in'
  | 'sent_to_doctor'
  | 'completed'
  | 'cancelled';

export interface Appointment {
  id: string;
  ticketCode: string;
  source: AppointmentSource;
  status: AppointmentStatus;
  fullName: string;
  phone: string;
  dob: string;
  gender: PatientGender;
  address: string;
  specialty: string;
  department: string;
  preferredDate: string;
  note: string;
  receptionNote: string;
  patientId: string;
  patientCode: string;
  receivedBy: string;
  receivedByName: string;
  receivedAt?: Timestamp | null;
  forwardedAt?: Timestamp | null;
  doctorId: string;
  doctorName: string;
  prescriptionId: string;
  prescriptionCode: string;
  completedAt?: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface HospitalConfig {
  id: string;
  facilityCode: string; // 5-char MOH-issued code, or '' if unconfigured
  facilityName: string;
  facilityAddress: string;
  facilityPhone: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface Patient {
  id: string;
  patientCode: string;
  fullName: string;
  idNumber: string; // Số định danh cá nhân / CCCD / Căn cước / Hộ chiếu
  dob: string; // YYYY-MM-DD
  gender: PatientGender;
  weight: string; // kg
  insuranceCode: string; // Mã số BHYT
  address: string; // Nơi thường trú / tạm trú / nơi ở hiện tại
  phone: string;
  guardianName: string; // Họ tên người đưa trẻ đến khám (< 72 tháng tuổi)
  isDemo: boolean;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface HospitalUser {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status?: UserAccountStatus;
  isBlocked?: boolean;
  staffCode: string;
  department: string;
  phone: string;
  avatarUrl: string;
  isActive: boolean;
  isDemo: boolean;
  notificationsEnabled: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export function getNormalizedAccountStatus(
  user: Pick<HospitalUser, 'role' | 'status' | 'isBlocked' | 'isActive'> | null | undefined
): UserAccountStatus {
  if (!user) return 'pending';
  if (user.isBlocked === true || user.status === 'blocked') {
    return 'blocked';
  }
  if (user.role === 'pending' || user.status === 'pending') {
    return 'pending';
  }
  if (user.isActive === false) {
    return 'blocked';
  }
  return 'active';
}

export function isApprovedActiveUser(
  user: Pick<HospitalUser, 'role' | 'status' | 'isBlocked' | 'isActive'> | null | undefined
): boolean {
  if (!user) return false;
  if (user.role === 'pending') return false;
  if (user.isBlocked === true) return false;
  return getNormalizedAccountStatus(user) === 'active';
}

export interface UserInvite {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  staffCode: string;
  department: string;
  isActive: boolean;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Medicine {
  id: string;
  code: string;
  name: string;
  activeIngredient: string;
  concentration: string;
  unit: string;
  category: string;
  legalClassification?: PrescriptionTypeCode;
  stockQuantity: number;
  minThreshold: number;
  expiryDate: string; // YYYY-MM-DD
  manufacturer: string;
  batchNumber: string;
  location: string;
  description: string;
  isActive: boolean;
  isDemo: boolean;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StockMovement {
  id: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  type: StockMovementType;
  quantityChange: number;
  previousStock: number;
  newStock: number;
  referenceId: string;
  note: string;
  actorId: string;
  actorName: string;
  isDemo: boolean;
  createdAt: Timestamp;
}

export interface Prescription {
  id: string;
  code: string;
  lookupCode: string;
  prescriptionType?: PrescriptionTypeCode;
  facilityCode?: string;
  facilityName?: string;
  facilityAddress?: string;
  facilityPhone?: string;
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
  doctorId: string;
  doctorCode: string;
  doctorName: string;
  department: string;
  prescribedAt: Timestamp;
  status: PrescriptionStatus;
  itemCount: number;
  totalQuantity: number;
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
  acceptedBy: string;
  acceptedByName: string;
  acceptedAt?: Timestamp;
  dispensedBy: string;
  dispensedByName: string;
  dispensedAt?: Timestamp;
  pharmacistNote: string;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PrescriptionItem {
  id: string;
  prescriptionId: string;
  doctorId: string;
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
  dispensedQuantity: number;
  note: string;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Dispense {
  id: string;
  prescriptionId: string;
  prescriptionCode: string;
  doctorId: string;
  patientCode: string;
  patientName: string;
  department: string;
  pharmacistId: string;
  pharmacistName: string;
  itemCount: number;
  totalPrescribedQty: number;
  totalDispensedQty: number;
  note: string;
  dispensedAt: Timestamp;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: AuditTargetType;
  targetId: string;
  details: string;
  isDemo: boolean;
  createdAt: Timestamp;
}

export type MedicineAlertLevel = 'ok' | 'low_stock' | 'out_of_stock' | 'expiring_soon' | 'expired';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Quản trị viên (Admin)',
  doctor: 'Bác sĩ điều trị',
  pharmacist: 'Nhân viên dược',
  manager: 'Quản lý khoa/phòng',
  receptionist: 'Nhân viên tiếp nhận',
  pending: 'Chờ phê duyệt',
};

export const PRESCRIPTION_STATUS_LABELS: Record<PrescriptionStatus, string> = {
  pending: 'Chờ xử lý',
  processing: 'Đang xử lý',
  dispensed: 'Đã cấp phát',
  cancelled: 'Đã hủy',
};

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  pending: 'Chờ tiếp nhận',
  checked_in: 'Đã tiếp nhận',
  sent_to_doctor: 'Đã chuyển bác sĩ',
  completed: 'Đã khám & kê đơn',
  cancelled: 'Đã hủy',
};

export const HOSPITAL_DEPARTMENTS: string[] = [
  'Khoa Khám bệnh',
  'Khoa Nội tổng hợp',
  'Khoa Ngoại tổng hợp',
  'Khoa Nhi',
  'Khoa Sản phụ khoa',
  'Khoa Cấp cứu - Hồi sức',
  'Khoa Tim mạch',
  'Khoa Y học cổ truyền - PHCN',
  'Khoa Dược',
  'Quầy Tiếp nhận - CSKH',
  'Phòng Kế hoạch Tổng hợp',
  'Phòng Công nghệ thông tin',
];

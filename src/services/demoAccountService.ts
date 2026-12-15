import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import type { HospitalUser, StaffRole } from '../types';
import { createAuditLog } from './auditLogService';
import { createStaffInvite } from './userService';

export interface DemoAccountPreset {
  role: StaffRole;
  roleTitle: string;
  email: string;
  displayName: string;
  staffCode: string;
  department: string;
  scopeSummary: string;
}

export const DEMO_ACCOUNT_PRESETS: DemoAccountPreset[] = [
  {
    role: 'admin',
    roleTitle: 'Quản trị viên (Admin)',
    email: 'demo.admin@anlaohospital.vn',
    displayName: 'Quản trị viên Demo',
    staffCode: 'ADM-DEMO',
    department: 'Phòng Công nghệ thông tin',
    scopeSummary: 'Quản lý tài khoản, phân quyền, kho thuốc, nhật ký & dữ liệu mẫu',
  },
  {
    role: 'doctor',
    roleTitle: 'Bác sĩ điều trị (Doctor)',
    email: 'demo.doctor@anlaohospital.vn',
    displayName: 'BS. Trần Minh Anh (Demo)',
    staffCode: 'BS-DEMO',
    department: 'Khoa Nội tổng hợp',
    scopeSummary: 'Kê đơn thuốc mới, sửa/hủy đơn chờ cá nhân, xem kho thuốc',
  },
  {
    role: 'pharmacist',
    roleTitle: 'Nhân viên dược (Pharmacist)',
    email: 'demo.pharmacist@anlaohospital.vn',
    displayName: 'DS. Lê Hương Giang (Demo)',
    staffCode: 'DS-DEMO',
    department: 'Khoa Dược',
    scopeSummary: 'Tiếp nhận đơn chờ, cấp phát thuốc & trừ kho theo giao dịch',
  },
  {
    role: 'manager',
    roleTitle: 'Quản lý khoa/phòng (Manager)',
    email: 'demo.manager@anlaohospital.vn',
    displayName: 'ThS. Phạm Quốc Huy (Demo)',
    staffCode: 'QL-DEMO',
    department: 'Phòng Kế hoạch Tổng hợp',
    scopeSummary: 'Xem tổng quan, đơn thuốc, tồn kho & xuất báo cáo Excel/PDF',
  },
];

export interface ProvisionedDemoAccountResult {
  uid: string;
  email: string;
  role: StaffRole;
  displayName: string;
  staffCode: string;
  department: string;
  status: 'created' | 'updated';
}

export async function provisionDemoAccountsViaCloudFunction(
  actor: HospitalUser,
  password: string,
  accounts: Array<{
    role: StaffRole;
    email: string;
    displayName: string;
    staffCode: string;
    department: string;
  }>
): Promise<ProvisionedDemoAccountResult[]> {
  const callable = httpsCallable<
    { password: string; accounts: typeof accounts },
    { results: ProvisionedDemoAccountResult[] }
  >(functions, 'provisionDemoAccounts');

  const response = await callable({ password, accounts });
  const results = response.data.results;

  await createAuditLog({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'PROVISION_DEMO_ACCOUNTS',
    targetType: 'user',
    targetId: 'demo_role_accounts',
    details: `Khởi tạo ${results.length} tài khoản demo cho 4 vai trò (${results.map((r) => `${r.role}:${r.email}`).join(', ')})`,
    isDemo: true,
  });

  return results;
}

export async function provisionDemoInvitesFallback(
  actor: HospitalUser,
  accounts: Array<{
    role: StaffRole;
    email: string;
    displayName: string;
    staffCode: string;
    department: string;
  }>
): Promise<number> {
  let count = 0;
  for (const acc of accounts) {
    await createStaffInvite(actor, {
      email: acc.email,
      displayName: acc.displayName,
      role: acc.role,
      staffCode: acc.staffCode,
      department: acc.department,
      isActive: true,
    });
    count++;
  }
  return count;
}

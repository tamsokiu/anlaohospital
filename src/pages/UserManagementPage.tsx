import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  UserPlus,
  X,
} from 'lucide-react';
import { AvatarUploader, UserAvatar } from '../components/AvatarUploader';
import { DataTablePagination } from '../components/DataTablePagination';
import { EmptyState } from '../components/EmptyState';
import { TableSkeleton } from '../components/LoadingSpinner';
import { AccountStatusText } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  createStaffAccountByAdmin,
  deleteStaffInvite,
  findStaffCodeConflictInList,
  generateUniqueStaffCode,
  normalizeStaffCode,
  subscribeUserInvites,
  subscribeUsers,
  toggleUserActiveStatus,
  transferUserLoginEmailByAdmin,
  updateStaffInviteEmail,
  updateUserByAdmin,
  validateStaffCodeFormat,
} from '../services/userService';
import {
  HOSPITAL_DEPARTMENTS,
  ROLE_LABELS,
  type HospitalUser,
  type UserInvite,
  type UserRole,
} from '../types';
import { formatDateTime } from '../utils/format';

function generateTemporaryPassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

interface IssuedCredentialsSummary {
  title: string;
  displayName: string;
  staffCode?: string;
  role: UserRole;
  email: string;
  password: string;
  note?: string;
}

export const UserManagementPage: React.FC = () => {
  const { profile, authReady, serverVerified } = useAuth();
  const { confirm } = useConfirm();
  const toast = useToast();

  const [users, setUsers] = useState<HospitalUser[]>([]);
  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Create Staff Account Modal (Email & Password)
  const [createOpen, setCreateOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('doctor');
  const [newCode, setNewCode] = useState('');
  const [newCodeManuallyEdited, setNewCodeManuallyEdited] = useState(false);
  const [newDept, setNewDept] = useState(HOSPITAL_DEPARTMENTS[0]);
  const [newPhone, setNewPhone] = useState('');
  const [creating, setCreating] = useState(false);

  // One-time Issued Credentials Summary Modal
  const [issuedCredentials, setIssuedCredentials] = useState<IssuedCredentialsSummary | null>(null);

  // Edit User Modal
  const [editingUser, setEditingUser] = useState<HospitalUser | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('doctor');
  const [editCode, setEditCode] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Transfer Member Login Email Modal (Email & Password)
  const [transferUser, setTransferUser] = useState<HospitalUser | null>(null);
  const [transferEmail, setTransferEmail] = useState('');
  const [transferPassword, setTransferPassword] = useState('');
  const [showTransferPassword, setShowTransferPassword] = useState(false);
  const [transferRole, setTransferRole] = useState<UserRole>('doctor');
  const [transferLockOld, setTransferLockOld] = useState(true);
  const [savingTransfer, setSavingTransfer] = useState(false);

  // Edit Pending Invite Email Modal
  const [editingInvite, setEditingInvite] = useState<UserInvite | null>(null);
  const [inviteNewEmail, setInviteNewEmail] = useState('');
  const [savingInviteEmail, setSavingInviteEmail] = useState(false);

  useEffect(() => {
    if (!authReady || !serverVerified || profile?.role !== 'admin') return;
    setLoading(true);
    const unsubUsers = subscribeUsers(
      (list) => {
        setUsers(list);
        setLoading(false);
      },
      (err) => {
        toast.error('Lỗi tải danh sách tài khoản', extractFriendlyFirebaseError(err));
        setLoading(false);
      }
    );
    const unsubInvites = subscribeUserInvites(setInvites, () => {});
    return () => {
      unsubUsers();
      unsubInvites();
    };
  }, [authReady, serverVerified, profile?.role, toast]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.staffCode.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const createCodeStatus = useMemo(() => {
    const trimmed = newCode.trim();
    if (!trimmed) {
      return { normalized: '', formatError: null as string | null, conflict: null };
    }
    try {
      const normalized = validateStaffCodeFormat(trimmed);
      const conflict = findStaffCodeConflictInList(normalized, users, invites);
      return { normalized, formatError: null as string | null, conflict };
    } catch (err) {
      return {
        normalized: normalizeStaffCode(trimmed),
        formatError: err instanceof Error ? err.message : 'Mã nhân viên không hợp lệ.',
        conflict: null,
      };
    }
  }, [newCode, users, invites]);

  const editCodeStatus = useMemo(() => {
    if (!editingUser) {
      return { normalized: '', formatError: null as string | null, conflict: null };
    }
    const trimmed = editCode.trim();
    if (!trimmed) {
      return { normalized: '', formatError: null as string | null, conflict: null };
    }
    try {
      const normalized = validateStaffCodeFormat(trimmed);
      const conflict = findStaffCodeConflictInList(normalized, users, invites, {
        excludeUid: editingUser.uid,
      });
      return { normalized, formatError: null as string | null, conflict };
    } catch (err) {
      return {
        normalized: normalizeStaffCode(trimmed),
        formatError: err instanceof Error ? err.message : 'Mã nhân viên không hợp lệ.',
        conflict: null,
      };
    }
  }, [editCode, editingUser, users, invites]);

  const openCreateModal = () => {
    const defaultRole: UserRole = 'doctor';
    setNewEmail('');
    setNewPassword('');
    setShowNewPassword(false);
    setNewName('');
    setNewRole(defaultRole);
    setNewCode(generateUniqueStaffCode(defaultRole, users, invites));
    setNewCodeManuallyEdited(false);
    setNewDept(HOSPITAL_DEPARTMENTS[0]);
    setNewPhone('');
    setCreateOpen(true);
  };

  const handleCreateStaffAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!newEmail.trim() || !newName.trim() || !newPassword) {
      toast.error('Vui lòng nhập đầy đủ Email, Mật khẩu và Họ tên nhân sự.');
      return;
    }
    if (newPassword.length < 6) {
      toast.error('Mật khẩu đăng nhập phải có ít nhất 6 ký tự.');
      return;
    }
    if (createCodeStatus.formatError) {
      toast.error('Mã nhân viên không hợp lệ', createCodeStatus.formatError);
      return;
    }
    if (createCodeStatus.conflict) {
      toast.error(
        'Trùng mã nhân viên',
        `Mã "${createCodeStatus.normalized}" đã được sử dụng bởi ${createCodeStatus.conflict.displayName} (${createCodeStatus.conflict.email}).`
      );
      return;
    }

    setCreating(true);
    try {
      const issuedPassword = newPassword;
      const issuedName = newName.trim();
      const issuedRole = newRole;
      const created = await createStaffAccountByAdmin(
        profile,
        {
          email: newEmail,
          password: issuedPassword,
          displayName: issuedName,
          role: issuedRole,
          staffCode: newCode.trim(),
          department: newDept,
          phone: newPhone,
        },
        users
      );
      toast.success(
        'Đã cấp tài khoản nhân sự thành công',
        `${issuedName} (${created.staffCode}) có thể đăng nhập ngay bằng Email & Mật khẩu (${created.email}).`
      );
      setCreateOpen(false);
      setNewEmail('');
      setNewPassword('');
      setShowNewPassword(false);
      setNewName('');
      setNewCode('');
      setNewCodeManuallyEdited(false);
      setNewPhone('');
      setIssuedCredentials({
        title: 'Đã cấp tài khoản nhân sự thành công',
        displayName: issuedName,
        staffCode: created.staffCode,
        role: issuedRole,
        email: created.email,
        password: issuedPassword,
        note: 'Nhân sự đăng nhập trực tiếp tại tab Email & Mật khẩu (không cần Google Sign-In hay hộp thư thật).',
      });
    } catch (err) {
      toast.error('Không thể cấp tài khoản nhân sự', extractFriendlyFirebaseError(err));
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (u: HospitalUser) => {
    setEditingUser(u);
    setEditName(u.displayName);
    setEditRole(u.role);
    setEditCode(u.staffCode);
    setEditDept(u.department);
    setEditPhone(u.phone);
    setEditAvatarUrl(u.avatarUrl || '');
    setEditActive(u.isActive);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editingUser) return;
    if (editCodeStatus.formatError) {
      toast.error('Mã nhân viên không hợp lệ', editCodeStatus.formatError);
      return;
    }
    if (editCodeStatus.conflict) {
      toast.error(
        'Trùng mã nhân viên',
        `Mã "${editCodeStatus.normalized}" đã được sử dụng bởi ${editCodeStatus.conflict.displayName} (${editCodeStatus.conflict.email}).`
      );
      return;
    }

    const ok = await confirm({
      title: 'Xác nhận cập nhật tài khoản & phân quyền',
      message: `Lưu thay đổi cho tài khoản ${editingUser.email} (Vai trò: ${ROLE_LABELS[editRole]}, Trạng thái: ${editActive ? 'Hoạt động' : 'Khóa'})?`,
      confirmLabel: 'Lưu thay đổi',
    });
    if (!ok) return;

    setSavingEdit(true);
    try {
      await updateUserByAdmin(profile, editingUser.uid, {
        displayName: editName,
        role: editRole,
        staffCode: editCode,
        department: editDept,
        phone: editPhone,
        isActive: editActive,
        avatarUrl: editAvatarUrl,
      });
      toast.success('Đã cập nhật tài khoản', editingUser.email);
      setEditingUser(null);
    } catch (err) {
      toast.error('Cập nhật thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleLock = async (u: HospitalUser) => {
    if (!profile) return;
    if (u.uid === profile.uid) {
      toast.warning('Không thể tự khóa tài khoản Quản trị đang đăng nhập.');
      return;
    }
    const ok = await confirm({
      title: u.isActive ? 'Xác nhận khóa tài khoản' : 'Xác nhận mở khóa tài khoản',
      message: u.isActive
        ? `Tài khoản ${u.displayName} (${u.email}) sẽ bị ngắt quyền truy cập hệ thống ngay lập tức.`
        : `Khôi phục quyền truy cập cho tài khoản ${u.displayName} (${u.email})?`,
      confirmLabel: u.isActive ? 'Khóa tài khoản' : 'Mở khóa',
      tone: u.isActive ? 'danger' : 'primary',
    });
    if (!ok) return;

    try {
      await toggleUserActiveStatus(profile, u);
      toast.success(u.isActive ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản', u.email);
    } catch (err) {
      toast.error('Thao tác thất bại', extractFriendlyFirebaseError(err));
    }
  };

  const openTransferEmailModal = (u: HospitalUser) => {
    setTransferUser(u);
    setTransferEmail('');
    setTransferPassword('');
    setShowTransferPassword(false);
    setTransferRole(u.role === 'pending' ? 'doctor' : u.role);
    setTransferLockOld(u.uid !== profile?.uid);
  };

  const handleTransferEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !transferUser) return;
    const normalizedNew = transferEmail.trim().toLowerCase();
    if (!normalizedNew || !transferPassword) {
      toast.error('Vui lòng nhập đầy đủ email đăng nhập mới và mật khẩu.');
      return;
    }
    if (transferPassword.length < 6) {
      toast.error('Mật khẩu cho email mới phải có ít nhất 6 ký tự.');
      return;
    }

    const willLockOld = transferLockOld && transferUser.uid !== profile.uid;
    const ok = await confirm({
      title: 'Xác nhận đổi email đăng nhập',
      message: `Tạo tài khoản Email/Mật khẩu mới ${normalizedNew} cho ${transferUser.displayName} (vai trò ${ROLE_LABELS[transferRole]})${willLockOld ? ` và khóa ngay tài khoản cũ (${transferUser.email})` : ''}?`,
      confirmLabel: 'Xác nhận đổi email',
      tone: willLockOld ? 'danger' : 'primary',
    });
    if (!ok) return;

    setSavingTransfer(true);
    try {
      const issuedPassword = transferPassword;
      const targetName = transferUser.displayName;
      const oldEmail = transferUser.email;
      const issuedRole = transferRole;
      const result = await transferUserLoginEmailByAdmin(
        profile,
        transferUser,
        {
          newEmail: normalizedNew,
          newPassword: issuedPassword,
          role: issuedRole,
          lockOldAccount: willLockOld,
        },
        users
      );
      toast.success(
        'Đã đổi email đăng nhập thành công',
        result.oldAccountLocked
          ? `Đã tạo tài khoản mới ${result.newEmail} và khóa tài khoản cũ ${oldEmail}.`
          : `Đã tạo tài khoản đăng nhập mới ${result.newEmail}.`
      );
      setTransferUser(null);
      setTransferEmail('');
      setTransferPassword('');
      setIssuedCredentials({
        title: 'Đã đổi email đăng nhập thành viên',
        displayName: targetName,
        role: issuedRole,
        email: result.newEmail,
        password: issuedPassword,
        note: result.oldAccountLocked
          ? `Tài khoản cũ (${oldEmail}) đã được khóa. Thành viên đăng nhập ngay bằng email & mật khẩu mới.`
          : 'Thành viên có thể đăng nhập ngay tại tab Email & Mật khẩu.',
      });
    } catch (err) {
      toast.error('Đổi email đăng nhập thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSavingTransfer(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!issuedCredentials) return;
    const text = [
      `Tài khoản AN LAO HOSPITAL - ${issuedCredentials.displayName} (${ROLE_LABELS[issuedCredentials.role]})`,
      issuedCredentials.staffCode ? `Mã nhân viên: ${issuedCredentials.staffCode}` : null,
      `Email đăng nhập: ${issuedCredentials.email}`,
      `Mật khẩu: ${issuedCredentials.password}`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Đã sao chép thông tin đăng nhập');
    } catch {
      toast.error('Không thể sao chép tự động');
    }
  };

  const openEditInviteEmailModal = (inv: UserInvite) => {
    setEditingInvite(inv);
    setInviteNewEmail(inv.email);
  };

  const handleSaveInviteEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editingInvite) return;
    const normalizedNew = inviteNewEmail.trim().toLowerCase();
    if (!normalizedNew) {
      toast.error('Vui lòng nhập địa chỉ email mới.');
      return;
    }

    setSavingInviteEmail(true);
    try {
      await updateStaffInviteEmail(profile, editingInvite, normalizedNew, users);
      toast.success(
        'Đã đổi email hồ sơ chờ kích hoạt',
        `${editingInvite.displayName}: ${editingInvite.email} → ${normalizedNew}`
      );
      setEditingInvite(null);
      setInviteNewEmail('');
    } catch (err) {
      toast.error('Đổi email hồ sơ chờ thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSavingInviteEmail(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quản lý tài khoản & Phân quyền</h1>
          <p className="text-sm text-slate-500 mt-1">
            Khởi tạo phân quyền nhân sự, chỉnh sửa vai trò và khóa/mở khóa quyền truy cập hệ thống.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            Cấp tài khoản nhân sự
          </button>
        </div>
      </div>

      {/* Active Accounts Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'pending', label: 'Chờ duyệt' },
                { id: 'admin', label: 'Admin' },
                { id: 'doctor', label: 'Bác sĩ' },
                { id: 'pharmacist', label: 'Dược sĩ' },
                { id: 'receptionist', label: 'Tiếp nhận' },
                { id: 'manager', label: 'Quản lý' },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setRoleFilter(r.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  roleFilter === r.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo tên, email hoặc mã NV..."
              className="w-full sm:w-72 pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          {loading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : paginated.length === 0 ? (
            <EmptyState
              title="Không có tài khoản phù hợp"
              description="Thay đổi bộ lọc hoặc tạo hồ sơ nhân sự mới."
            />
          ) : (
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Nhân sự</th>
                  <th className="py-3 px-4">Mã NV & Khoa/Phòng</th>
                  <th className="py-3 px-4">Vai trò</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4">Ngày tạo</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50/75">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          src={u.avatarUrl}
                          name={u.displayName}
                          sizeClassName="w-9 h-9"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{u.displayName}</div>
                          <div className="text-xs text-slate-500 truncate">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono-tabular text-xs font-semibold text-slate-800">
                        {u.staffCode || '—'}
                      </div>
                      <div className="text-xs text-slate-500">{u.department}</div>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-sky-700 whitespace-nowrap">
                      {ROLE_LABELS[u.role]}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <AccountStatusText
                        isActive={u.isActive}
                        status={u.status}
                        isBlocked={u.isBlocked}
                        role={u.role}
                      />
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(u.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Sửa / Quyền
                        </button>
                        <button
                          type="button"
                          onClick={() => openTransferEmailModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100"
                          title="Chuyển email đăng nhập cho thành viên"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          Đổi email
                        </button>
                        <button
                          type="button"
                          disabled={u.uid === profile?.uid}
                          onClick={() => handleToggleLock(u)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border disabled:opacity-40 ${
                            u.isActive
                              ? 'text-rose-700 bg-rose-50 border-rose-200 hover:bg-rose-100'
                              : 'text-teal-700 bg-teal-50 border-teal-200 hover:bg-teal-100'
                          }`}
                        >
                          {u.isActive ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              Khóa
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              Mở khóa
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <DataTablePagination
          totalItems={filtered.length}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {/* Pending Pre-provisioned Staff Invites */}
      {invites.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">
              Hồ sơ nhân sự đã cấp quyền trước (chờ đăng nhập Google lần đầu)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Email công vụ</th>
                  <th className="py-2.5 px-4">Họ tên</th>
                  <th className="py-2.5 px-4">Vai trò được gán</th>
                  <th className="py-2.5 px-4">Khoa/Phòng</th>
                  <th className="py-2.5 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invites.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-800">{inv.email}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{inv.displayName}</td>
                    <td className="py-2.5 px-4 text-xs font-semibold text-sky-700">{ROLE_LABELS[inv.role]}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{inv.department}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditInviteEmailModal(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-md"
                          title="Đổi email đăng nhập cho hồ sơ chờ"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          Đổi email
                        </button>
                        <button
                          type="button"
                          onClick={() => profile && deleteStaffInvite(profile, inv)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md"
                          title="Xóa hồ sơ chờ"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Staff Account Modal (Email & Password) */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Cấp tài khoản nhân sự mới</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateStaffAccount} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email đăng nhập <span className="text-rose-600">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="bs.nguyenvanb@anlaohospital.vn"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Mật khẩu đăng nhập <span className="text-rose-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPassword(generateTemporaryPassword());
                      setShowNewPassword(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:text-sky-800"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Tạo mật khẩu ngẫu nhiên
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full pl-9 pr-10 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showNewPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Họ và tên <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="BS. Nguyễn Văn B"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vai trò</label>
                  <select
                    value={newRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setNewRole(nextRole);
                      if (!newCodeManuallyEdited || !newCode.trim()) {
                        setNewCode(generateUniqueStaffCode(nextRole, users, invites));
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="doctor">Bác sĩ điều trị</option>
                    <option value="pharmacist">Nhân viên dược</option>
                    <option value="receptionist">Nhân viên tiếp nhận</option>
                    <option value="manager">Quản lý khoa/phòng</option>
                    <option value="admin">Quản trị viên (Admin)</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">Mã nhân viên</label>
                    <button
                      type="button"
                      onClick={() => {
                        setNewCode(generateUniqueStaffCode(newRole, users, invites));
                        setNewCodeManuallyEdited(false);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:text-sky-800"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Tạo mã tự động
                    </button>
                  </div>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => {
                      setNewCode(e.target.value.toUpperCase());
                      setNewCodeManuallyEdited(true);
                    }}
                    placeholder="VD: BS-105"
                    className={`w-full px-3 py-2 text-sm border rounded-lg font-mono-tabular uppercase focus:outline-none focus:ring-2 ${
                      createCodeStatus.conflict || createCodeStatus.formatError
                        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                        : 'border-slate-300 focus:ring-sky-500/20 focus:border-sky-600'
                    }`}
                  />
                </div>
              </div>
              {createCodeStatus.conflict && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    Mã nhân viên <strong className="font-mono-tabular">{createCodeStatus.normalized}</strong> đã trùng với{' '}
                    <strong>{createCodeStatus.conflict.displayName}</strong>
                    {createCodeStatus.conflict.email ? ` (${createCodeStatus.conflict.email})` : ''}. Vui lòng đổi mã khác hoặc bấm <strong>Tạo mã tự động</strong>.
                  </span>
                </div>
              )}
              {!createCodeStatus.conflict && createCodeStatus.formatError && (
                <p className="text-xs text-rose-700 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{createCodeStatus.formatError}</span>
                </p>
              )}
              {!createCodeStatus.conflict && !createCodeStatus.formatError && createCodeStatus.normalized && (
                <p className="text-[11px] text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Mã nhân viên <strong className="font-mono-tabular">{createCodeStatus.normalized}</strong> hợp lệ, chưa trùng lặp.
                  </span>
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Khoa / Phòng</label>
                  <select
                    value={newDept}
                    onChange={(e) => setNewDept(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {HOSPITAL_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Số điện thoại</label>
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="0912345678"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                Tài khoản sẽ được kích hoạt ngay để nhân sự đăng nhập bằng <strong>Email &amp; Mật khẩu</strong> — không cần đăng nhập Google hay hộp thư Gmail thật.
              </p>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creating || Boolean(createCodeStatus.conflict) || Boolean(createCodeStatus.formatError)}
                  className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
                >
                  {creating ? 'Đang tạo tài khoản...' : 'Tạo tài khoản nhân sự'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Chỉnh sửa & Phân quyền tài khoản</h2>
              <button type="button" onClick={() => setEditingUser(null)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3.5">
              <div className="p-3 rounded-lg bg-slate-50/70 border border-slate-200">
                <p className="text-xs font-semibold text-slate-700 mb-2">Ảnh đại diện</p>
                <AvatarUploader
                  value={editAvatarUrl}
                  displayName={editName || editingUser.displayName}
                  onChange={(url) => setEditAvatarUrl(url)}
                  saving={savingEdit}
                  compact
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                <div className="truncate">
                  Email: <strong className="text-slate-800">{editingUser.email}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const target = editingUser;
                    setEditingUser(null);
                    openTransferEmailModal(target);
                  }}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md"
                >
                  <Mail className="w-3 h-3" />
                  Đổi email
                </button>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Họ và tên</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vai trò hệ thống</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="admin">Admin</option>
                    <option value="doctor">Bác sĩ</option>
                    <option value="pharmacist">Dược sĩ</option>
                    <option value="receptionist">Nhân viên tiếp nhận</option>
                    <option value="manager">Quản lý</option>
                    <option value="pending">Chờ phê duyệt</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">Mã nhân viên</label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditCode(generateUniqueStaffCode(editRole, users, invites))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:text-sky-800"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Tạo mã mới
                    </button>
                  </div>
                  <input
                    type="text"
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                    className={`w-full px-3 py-2 text-sm border rounded-lg font-mono-tabular uppercase focus:outline-none focus:ring-2 ${
                      editCodeStatus.conflict || editCodeStatus.formatError
                        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                        : 'border-slate-300 focus:ring-sky-500/20 focus:border-sky-600'
                    }`}
                  />
                </div>
              </div>
              {editCodeStatus.conflict && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    Mã nhân viên <strong className="font-mono-tabular">{editCodeStatus.normalized}</strong> đã trùng với{' '}
                    <strong>{editCodeStatus.conflict.displayName}</strong>
                    {editCodeStatus.conflict.email ? ` (${editCodeStatus.conflict.email})` : ''}. Vui lòng chọn mã khác.
                  </span>
                </div>
              )}
              {!editCodeStatus.conflict && editCodeStatus.formatError && (
                <p className="text-xs text-rose-700 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{editCodeStatus.formatError}</span>
                </p>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Khoa / Phòng</label>
                <select
                  value={editDept}
                  onChange={(e) => setEditDept(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {HOSPITAL_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  {!HOSPITAL_DEPARTMENTS.includes(editDept) && (
                    <option value={editDept}>{editDept}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Số điện thoại</label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 pt-1">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600"
                />
                <span>Cho phép tài khoản hoạt động</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || Boolean(editCodeStatus.conflict) || Boolean(editCodeStatus.formatError)}
                  className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
                >
                  {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Transfer Member Login Email Modal (Email & Password) */}
      {transferUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">Đổi email đăng nhập thành viên</h2>
              </div>
              <button type="button" onClick={() => setTransferUser(null)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleTransferEmail} className="mt-4 space-y-3.5">
              <div className="text-xs bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1">
                <div className="font-semibold text-slate-900">{transferUser.displayName}</div>
                <div className="text-slate-600">
                  Email hiện tại: <strong className="text-slate-800">{transferUser.email}</strong>
                </div>
                <div className="text-slate-500">
                  Mã NV: <span className="font-mono-tabular">{transferUser.staffCode || '—'}</span> · {transferUser.department}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email đăng nhập mới <span className="text-rose-600">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={transferEmail}
                  onChange={(e) => setTransferEmail(e.target.value)}
                  placeholder="email.moi@anlaohospital.vn"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Mật khẩu cho email mới <span className="text-rose-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setTransferPassword(generateTemporaryPassword());
                      setShowTransferPassword(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-800"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Tạo mật khẩu ngẫu nhiên
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showTransferPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={transferPassword}
                    onChange={(e) => setTransferPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full pl-9 pr-10 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTransferPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showTransferPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    {showTransferPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Vai trò áp dụng cho email mới
                </label>
                <select
                  value={transferRole}
                  onChange={(e) => setTransferRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="doctor">Bác sĩ điều trị</option>
                  <option value="pharmacist">Nhân viên dược</option>
                  <option value="receptionist">Nhân viên tiếp nhận</option>
                  <option value="manager">Quản lý khoa/phòng</option>
                  <option value="admin">Quản trị viên (Admin)</option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 pt-1">
                <input
                  type="checkbox"
                  disabled={transferUser.uid === profile?.uid}
                  checked={transferUser.uid === profile?.uid ? false : transferLockOld}
                  onChange={(e) => setTransferLockOld(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 disabled:opacity-50"
                />
                <span>
                  Khóa ngay tài khoản email cũ (<strong className="font-mono-tabular">{transferUser.email}</strong>) sau khi đổi
                  {transferUser.uid === profile?.uid && (
                    <span className="block text-amber-700 mt-0.5">
                      Không thể tự khóa tài khoản Quản trị đang đăng nhập.
                    </span>
                  )}
                </span>
              </label>

              <p className="text-[11px] text-slate-600 bg-sky-50/70 border border-sky-200/80 rounded-lg p-3 leading-relaxed">
                Hệ thống sẽ tạo ngay tài khoản đăng nhập mới bằng <strong>Email &amp; Mật khẩu</strong> (giữ nguyên họ tên, mã nhân viên, khoa/phòng và kích hoạt sẵn vai trò) mà không cần đăng nhập Google hay hộp thư thật.
              </p>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTransferUser(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingTransfer}
                  className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg"
                >
                  {savingTransfer ? 'Đang xử lý...' : 'Xác nhận đổi email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Pending Invite Email Modal */}
      {editingInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">Đổi email hồ sơ chờ kích hoạt</h2>
              </div>
              <button type="button" onClick={() => setEditingInvite(null)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveInviteEmail} className="mt-4 space-y-3.5">
              <div className="text-xs bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1">
                <div className="font-semibold text-slate-900">{editingInvite.displayName}</div>
                <div className="text-slate-600">
                  Email cũ: <strong className="text-slate-800">{editingInvite.email}</strong>
                </div>
                <div className="text-slate-500">
                  Vai trò: {ROLE_LABELS[editingInvite.role]} · {editingInvite.department}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email đăng nhập mới <span className="text-rose-600">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={inviteNewEmail}
                  onChange={(e) => setInviteNewEmail(e.target.value)}
                  placeholder="ten.nhanvien@anlaohospital.vn"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingInvite(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingInviteEmail}
                  className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg"
                >
                  {savingInviteEmail ? 'Đang lưu...' : 'Lưu email mới'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-time Issued Credentials Modal */}
      {issuedCredentials && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">{issuedCredentials.title}</h2>
                  <p className="text-xs text-slate-500">
                    {issuedCredentials.displayName} · {ROLE_LABELS[issuedCredentials.role]}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIssuedCredentials(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
              {issuedCredentials.staffCode && (
                <div>
                  <span className="text-slate-500 block">Mã nhân viên</span>
                  <span className="font-mono-tabular font-bold text-slate-900 text-sm select-all">
                    {issuedCredentials.staffCode}
                  </span>
                </div>
              )}
              <div>
                <span className="text-slate-500 block">Email đăng nhập</span>
                <span className="font-mono-tabular font-bold text-slate-900 text-sm select-all">
                  {issuedCredentials.email}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Mật khẩu</span>
                <span className="font-mono-tabular font-bold text-sky-700 text-sm select-all">
                  {issuedCredentials.password}
                </span>
              </div>
            </div>

            {issuedCredentials.note && (
              <p className="text-xs text-slate-600 leading-relaxed">{issuedCredentials.note}</p>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleCopyCredentials}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg"
              >
                <Copy className="w-3.5 h-3.5" />
                Sao chép thông tin đăng nhập
              </button>
              <button
                type="button"
                onClick={() => setIssuedCredentials(null)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                Hoàn tất
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

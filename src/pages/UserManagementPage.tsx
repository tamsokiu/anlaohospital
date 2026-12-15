import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, Lock, Search, Sparkles, Trash2, Unlock, UserPlus, X } from 'lucide-react';
import { DataTablePagination } from '../components/DataTablePagination';
import { DemoAccountsModal } from '../components/DemoAccountsModal';
import { EmptyState } from '../components/EmptyState';
import { TableSkeleton } from '../components/LoadingSpinner';
import { AccountStatusText } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  createStaffInvite,
  deleteStaffInvite,
  subscribeUserInvites,
  subscribeUsers,
  toggleUserActiveStatus,
  updateUserByAdmin,
} from '../services/userService';
import {
  HOSPITAL_DEPARTMENTS,
  ROLE_LABELS,
  type HospitalUser,
  type UserInvite,
  type UserRole,
} from '../types';
import { formatDateTime } from '../utils/format';

export const UserManagementPage: React.FC = () => {
  const { profile, authReady } = useAuth();
  const { confirm } = useConfirm();
  const toast = useToast();

  const [users, setUsers] = useState<HospitalUser[]>([]);
  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Create Staff Invite Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('doctor');
  const [newCode, setNewCode] = useState('');
  const [newDept, setNewDept] = useState(HOSPITAL_DEPARTMENTS[0]);
  const [creating, setCreating] = useState(false);
  const [demoModalOpen, setDemoModalOpen] = useState(false);

  // Edit User Modal
  const [editingUser, setEditingUser] = useState<HospitalUser | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('doctor');
  const [editCode, setEditCode] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    if (!authReady || profile?.role !== 'admin') return;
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
  }, [authReady, profile?.role, toast]);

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

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!newEmail.trim() || !newName.trim()) {
      toast.error('Vui lòng nhập đầy đủ Email và Họ tên nhân sự.');
      return;
    }

    setCreating(true);
    try {
      await createStaffInvite(profile, {
        email: newEmail,
        displayName: newName,
        role: newRole,
        staffCode: newCode || `NV-${Date.now().toString().slice(-4)}`,
        department: newDept,
        isActive: true,
      });
      toast.success(
        'Đã tạo hồ sơ phân quyền nhân sự',
        `Khi ${newEmail} đăng nhập Google lần đầu, hệ thống tự động gán vai trò ${ROLE_LABELS[newRole]}.`
      );
      setCreateOpen(false);
      setNewEmail('');
      setNewName('');
      setNewCode('');
    } catch (err) {
      toast.error('Không thể tạo hồ sơ nhân sự', extractFriendlyFirebaseError(err));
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
    setEditActive(u.isActive);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editingUser) return;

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
            onClick={() => setDemoModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            Tạo tài khoản Demo (4 vai trò)
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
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
              placeholder="Tìm theo tên hoặc email..."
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
                      <div className="font-semibold text-slate-900">{u.displayName}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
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
                  <th className="py-2.5 px-4 text-right">Xóa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invites.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-800">{inv.email}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{inv.displayName}</td>
                    <td className="py-2.5 px-4 text-xs font-semibold text-sky-700">{ROLE_LABELS[inv.role]}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{inv.department}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => profile && deleteStaffInvite(profile, inv)}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md"
                        title="Xóa hồ sơ chờ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Staff Account Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Cấp tài khoản nhân sự mới</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateInvite} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Google công vụ <span className="text-rose-600">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="ten.nhanvien@gmail.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vai trò</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="doctor">Bác sĩ điều trị</option>
                    <option value="pharmacist">Nhân viên dược</option>
                    <option value="manager">Quản lý khoa/phòng</option>
                    <option value="admin">Quản trị viên (Admin)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mã nhân viên</label>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="BS-102"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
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
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Nhân sự sử dụng đúng Email này để đăng nhập Google sẽ được Firestore tự động cấp đúng vai trò đã chỉ định.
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
                  disabled={creating}
                  className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg"
                >
                  {creating ? 'Đang lưu...' : 'Khởi tạo phân quyền'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Chỉnh sửa & Phân quyền tài khoản</h2>
              <button type="button" onClick={() => setEditingUser(null)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3.5">
              <div className="text-xs text-slate-500 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                Email: <strong className="text-slate-800">{editingUser.email}</strong>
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
                    <option value="manager">Quản lý</option>
                    <option value="pending">Chờ phê duyệt</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mã nhân viên</label>
                  <input
                    type="text"
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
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
                  disabled={savingEdit}
                  className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg"
                >
                  {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <DemoAccountsModal open={demoModalOpen} onClose={() => setDemoModalOpen(false)} />
    </div>
  );
};

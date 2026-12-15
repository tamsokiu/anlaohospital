import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  DEMO_ACCOUNT_PRESETS,
  provisionDemoAccountsViaCloudFunction,
  provisionDemoInvitesFallback,
  type ProvisionedDemoAccountResult,
} from '../services/demoAccountService';
import { HOSPITAL_DEPARTMENTS, ROLE_LABELS, type StaffRole } from '../types';

interface DemoAccountsModalProps {
  open: boolean;
  onClose: () => void;
}

interface EditableDemoAccount {
  role: StaffRole;
  roleTitle: string;
  scopeSummary: string;
  email: string;
  displayName: string;
  staffCode: string;
  department: string;
}

function isCloudFunctionUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message).toLowerCase() : '';
  return (
    code.includes('not-found') ||
    code.includes('unavailable') ||
    code.includes('internal') ||
    msg.includes('fetch') ||
    msg.includes('cors') ||
    msg.includes('network')
  );
}

export const DemoAccountsModal: React.FC<DemoAccountsModalProps> = ({ open, onClose }) => {
  const { profile } = useAuth();
  const toast = useToast();

  const [accounts, setAccounts] = useState<EditableDemoAccount[]>(() =>
    DEMO_ACCOUNT_PRESETS.map((p) => ({
      role: p.role,
      roleTitle: p.roleTitle,
      scopeSummary: p.scopeSummary,
      email: p.email,
      displayName: p.displayName,
      staffCode: p.staffCode,
      department: p.department,
    }))
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [creatingInvites, setCreatingInvites] = useState(false);
  const [fnUnavailable, setFnUnavailable] = useState(false);
  const [results, setResults] = useState<ProvisionedDemoAccountResult[] | null>(null);
  const [invitesCreated, setInvitesCreated] = useState(false);

  if (!open || !profile) return null;

  const updateRow = (idx: number, field: keyof EditableDemoAccount, value: string) => {
    setAccounts((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const handleProvisionAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      toast.error('Mật khẩu tạm phải có ít nhất 8 ký tự.');
      return;
    }

    setSubmitting(true);
    setFnUnavailable(false);
    setInvitesCreated(false);
    try {
      const res = await provisionDemoAccountsViaCloudFunction(
        profile,
        password,
        accounts.map((a) => ({
          role: a.role,
          email: a.email.trim().toLowerCase(),
          displayName: a.displayName.trim(),
          staffCode: a.staffCode.trim(),
          department: a.department,
        }))
      );
      setResults(res);
      toast.success(
        'Đã tạo 4 tài khoản Demo cho 4 chức năng',
        'Có thể đăng nhập trực tiếp tại tab Email & Mật khẩu.'
      );
    } catch (err) {
      if (isCloudFunctionUnavailableError(err)) {
        setFnUnavailable(true);
        toast.warning(
          'Cloud Functions chưa được triển khai',
          'Bạn có thể lưu 4 hồ sơ phân quyền trước vào Firestore hoặc deploy Cloud Functions.'
        );
      } else {
        toast.error('Không thể khởi tạo tài khoản Demo', extractFriendlyFirebaseError(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFallbackInvites = async () => {
    setCreatingInvites(true);
    try {
      const count = await provisionDemoInvitesFallback(
        profile,
        accounts.map((a) => ({
          role: a.role,
          email: a.email.trim().toLowerCase(),
          displayName: a.displayName.trim(),
          staffCode: a.staffCode.trim(),
          department: a.department,
        }))
      );
      setInvitesCreated(true);
      toast.success(
        `Đã khởi tạo ${count} hồ sơ phân quyền (User Invites)`,
        'Khi đăng nhập Google bằng đúng các email này, quyền tương ứng sẽ tự kích hoạt.'
      );
    } catch (err) {
      toast.error('Không thể tạo hồ sơ phân quyền', extractFriendlyFirebaseError(err));
    } finally {
      setCreatingInvites(false);
    }
  };

  const handleCopySummary = async () => {
    const lines = accounts.map(
      (a) => `- ${ROLE_LABELS[a.role]}: ${a.email} (${a.staffCode} · ${a.department})`
    );
    await navigator.clipboard.writeText(lines.join('\n'));
    toast.success('Đã sao chép danh sách tài khoản Demo');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-3xl w-full my-8 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Tạo tài khoản Demo cho từng chức năng (4 vai trò)
              </h2>
              <p className="text-xs text-slate-500">
                Khởi tạo 4 tài khoản Firebase thực tế tương ứng Admin, Bác sĩ, Dược sĩ và Quản lý.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleProvisionAuth} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {accounts.map((acc, idx) => (
              <div
                key={acc.role}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sky-700">{acc.roleTitle}</span>
                  <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
                    {acc.staffCode}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">{acc.scopeSummary}</p>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Email đăng nhập
                  </label>
                  <input
                    type="email"
                    required
                    value={acc.email}
                    onChange={(e) => updateRow(idx, 'email', e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Tên hiển thị
                    </label>
                    <input
                      type="text"
                      required
                      value={acc.displayName}
                      onChange={(e) => updateRow(idx, 'displayName', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Khoa / Phòng
                    </label>
                    <select
                      value={acc.department}
                      onChange={(e) => updateRow(idx, 'department', e.target.value)}
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {HOSPITAL_DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                      {!HOSPITAL_DEPARTMENTS.includes(acc.department) && (
                        <option value={acc.department}>{acc.department}</option>
                      )}
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
            <label className="block text-xs font-semibold text-slate-800">
              Mật khẩu dùng chung cho 4 tài khoản Demo (tối thiểu 8 ký tự)
            </label>
            <div className="relative max-w-sm">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu cấp cho tài khoản demo..."
                className="w-full pl-9 pr-10 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Cloud Function sẽ tạo tài khoản trong Firebase Authentication với trạng thái đã xác minh email, đồng bộ Custom Claims và lưu hồ sơ vào Firestore (<code className="font-mono-tabular">isDemo: true</code>).
            </p>
          </div>

          {fnUnavailable && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3 text-xs text-amber-950">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">Cloud Functions chưa được triển khai trên dự án Firebase</p>
                  <p className="leading-relaxed">
                    Để tạo tự động 4 tài khoản Email/Mật khẩu đã xác minh, hãy chạy{' '}
                    <code className="font-mono-tabular bg-amber-100 px-1.5 py-0.5 rounded">
                      firebase deploy --only functions
                    </code>
                    . Ngoài ra, bạn có thể lưu sẵn 4 hồ sơ phân quyền (<code className="font-mono-tabular">userInvites</code>) vào Firestore ngay bây giờ (phù hợp nếu dùng 4 email Google thật để đăng nhập).
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={creatingInvites}
                  onClick={handleFallbackInvites}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-60 rounded-lg"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {creatingInvites ? 'Đang lưu hồ sơ...' : 'Lưu 4 hồ sơ phân quyền (User Invites)'}
                </button>
              </div>
            </div>
          )}

          {invitesCreated && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Đã tạo 4 hồ sơ chờ kích hoạt trong bảng <strong>Hồ sơ nhân sự đã cấp quyền trước</strong>.
              </span>
            </div>
          )}

          {results && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Đã sẵn sàng {results.length} tài khoản Demo trong Firebase Authentication
                </div>
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-white border border-emerald-300 rounded-md hover:bg-emerald-100"
                >
                  <Copy className="w-3 h-3" />
                  Sao chép danh sách
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {results.map((r) => (
                  <div key={r.uid} className="bg-white border border-emerald-200 rounded-lg p-2.5">
                    <p className="font-bold text-slate-900">{ROLE_LABELS[r.role]}</p>
                    <p className="font-mono-tabular text-sky-700">{r.email}</p>
                    <p className="text-[11px] text-slate-500">
                      {r.status === 'created' ? 'Tạo mới' : 'Đã cập nhật mật khẩu & quyền'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Copy className="w-3.5 h-3.5" />
              Sao chép danh sách email
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
              >
                {submitting ? 'Đang khởi tạo...' : 'Khởi tạo 4 tài khoản Demo'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

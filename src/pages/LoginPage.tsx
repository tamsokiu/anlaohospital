import React, { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { FileSearch, KeyRound, Lock, LogIn, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  registerWithEmailPassword,
  signInWithEmailPassword,
  signInWithGoogle,
} from '../services/authService';
import { DEMO_ACCOUNT_PRESETS } from '../services/demoAccountService';
import { LoadingSpinner } from '../components/LoadingSpinner';

export const LoginPage: React.FC = () => {
  const { firebaseUser, profile, authReady, loading, authError, logout } = useAuth();
  const toast = useToast();

  const [mode, setMode] = useState<'google' | 'password'>('google');
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (!authReady || loading) {
    return <LoadingSpinner fullScreen label="Đang kiểm tra phiên đăng nhập..." />;
  }

  // If authenticated and active, redirect to Dashboard
  if (firebaseUser && profile && profile.isActive) {
    return <Navigate to="/dashboard" replace />;
  }

  // If authenticated but account is locked by Admin
  if (firebaseUser && profile && !profile.isActive) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-xl p-8 text-center shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Tài khoản đã bị khóa</h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Tài khoản <strong>{profile.email}</strong> hiện đang ở trạng thái tạm khóa theo quyết định của Quản trị viên hệ thống.
          </p>
          <button
            type="button"
            onClick={logout}
            className="mt-6 w-full px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            Đăng xuất và đổi tài khoản
          </button>
        </div>
      </div>
    );
  }

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      toast.success('Đăng nhập thành công', 'Đang nạp không gian làm việc bệnh viện.');
    } catch (err) {
      const msg = extractFriendlyFirebaseError(err);
      setLocalError(msg);
      toast.error('Đăng nhập thất bại', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!email.trim() || !password) {
      setLocalError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }
    if (isRegister && password.length < 6) {
      setLocalError('Mật khẩu đăng ký phải có ít nhất 6 ký tự.');
      return;
    }
    setSubmitting(true);
    try {
      if (isRegister) {
        await registerWithEmailPassword(email, password);
        toast.success('Đăng ký tài khoản thành công', 'Tài khoản mới được cấp quyền Bác sĩ mặc định.');
      } else {
        await signInWithEmailPassword(email, password);
        toast.success('Đăng nhập thành công');
      }
    } catch (err) {
      const msg = extractFriendlyFirebaseError(err);
      setLocalError(msg);
      toast.error('Xác thực không thành công', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Hospital Panel */}
      <div className="hidden lg:flex lg:col-span-7 relative bg-slate-900 overflow-hidden flex-col justify-between p-10">
        <img
          src="/src/assets/images/hospital_login_backdrop_1797348746629.jpg"
          alt="Bệnh viện Đa khoa Quốc tế An Lão"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/55 to-sky-950/40" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-white p-1 flex items-center justify-center overflow-hidden shrink-0">
            <img
              src="/src/assets/images/hospital_emblem_1797348746315.jpg"
              alt="Logo Bệnh viện An Lão"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <p className="text-sm font-extrabold tracking-wide text-white">AN LAO HOSPITAL</p>
            <p className="text-xs text-sky-200">Bệnh viện Đa khoa Quốc tế An Lão</p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl">
          <p className="text-xs font-semibold tracking-wider text-sky-300 uppercase mb-3">
            Hệ thống Nội bộ Khoa Dược & Lâm sàng
          </p>
          <h1 className="text-3xl xl:text-4xl font-bold text-white leading-tight">
            Quản lý đơn thuốc, cấp phát và tồn kho theo thời gian thực
          </h1>
          <p className="text-sm text-slate-200 mt-4 leading-relaxed">
            Đồng bộ quy trình từ phòng khám bác sĩ tới quầy cấp phát dược phẩm trên nền tảng Cloud Firestore với kiểm soát phân quyền nghiêm ngặt theo vai trò.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-6 pt-6 border-t border-white/15 text-xs text-slate-200">
            <div>
              <p className="font-bold text-white text-sm">4 Vai trò RBAC</p>
              <p className="text-slate-300 mt-0.5">Admin · Bác sĩ · Dược sĩ · Quản lý</p>
            </div>
            <div>
              <p className="font-bold text-white text-sm">Transaction Kho</p>
              <p className="text-slate-300 mt-0.5">Chống trừ kho trùng lặp</p>
            </div>
            <div>
              <p className="font-bold text-white text-sm">Audit Log</p>
              <p className="text-slate-300 mt-0.5">Ghi vết bất biến toàn trình</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-14 bg-white">
        <div className="max-w-md w-full mx-auto">
          <div className="flex items-center gap-3 mb-8 lg:hidden">
            <img
              src="/src/assets/images/hospital_emblem_1797348746315.jpg"
              alt="Logo An Lao Hospital"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-lg border border-slate-200 object-cover"
            />
            <div>
              <p className="text-sm font-extrabold text-slate-900">AN LAO HOSPITAL</p>
              <p className="text-xs text-sky-700">Hệ thống Quản lý Đơn thuốc</p>
            </div>
          </div>

          <h2 className="text-2xl font-bold text-slate-900">Đăng nhập hệ thống</h2>
          <p className="text-sm text-slate-500 mt-1.5">
            Sử dụng tài khoản nhân sự được cấp phép để truy cập cổng quản lý nội bộ.
          </p>

          {/* Segmented Auth Mode */}
          <div className="mt-6 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('google');
                setLocalError(null);
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'google'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tài khoản Google
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('password');
                setLocalError(null);
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'password'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Email & Mật khẩu
            </button>
          </div>

          {(localError || authError) && (
            <div className="mt-4 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed">
              {localError || authError}
            </div>
          )}

          {mode === 'google' ? (
            <div className="mt-6 space-y-4">
              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors shadow-sm"
              >
                <LogIn className="w-4 h-4" />
                {submitting ? 'Đang kết nối Google...' : 'Đăng nhập với Google'}
              </button>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2 font-semibold text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Cơ chế bảo mật & phân quyền</span>
                </div>
                <p className="leading-relaxed">
                  Tài khoản đăng nhập lần đầu sẽ tự động đối chiếu hồ sơ phân quyền do Quản trị viên khởi tạo trước. Người dùng mới mặc định không thể tự cấp quyền Quản trị (Admin).
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePasswordSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email công vụ
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="bacsi@anlaohospital.vn"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mật khẩu
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {submitting
                  ? 'Đang xử lý...'
                  : isRegister
                    ? 'Đăng ký tài khoản Bác sĩ'
                    : 'Đăng nhập'}
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => setIsRegister((r) => !r)}
                  className="text-sky-700 hover:underline font-medium"
                >
                  {isRegister ? 'Đã có tài khoản? Đăng nhập' : 'Đăng ký tài khoản nhân viên mới'}
                </button>
              </div>

              {!isRegister && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <p className="text-[11px] font-bold text-slate-700">
                    Chọn nhanh Email Demo theo chức năng:
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DEMO_ACCOUNT_PRESETS.map((preset) => (
                      <button
                        key={preset.role}
                        type="button"
                        onClick={() => {
                          setEmail(preset.email);
                          setLocalError(null);
                        }}
                        className={`text-left px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors ${
                          email.toLowerCase() === preset.email
                            ? 'bg-sky-50 border-sky-300 text-sky-900 font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-sky-200 hover:bg-sky-50/50'
                        }`}
                      >
                        <span className="block font-semibold truncate">{preset.roleTitle.split(' (')[0]}</span>
                        <span className="block font-mono-tabular text-[10px] text-slate-500 truncate">
                          {preset.email}
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-500 leading-relaxed">
                    Nhập mật khẩu do Quản trị viên cấp khi khởi tạo bộ tài khoản Demo trong mục Quản lý tài khoản.
                  </p>
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Lưu ý: Đăng nhập Email/Mật khẩu yêu cầu bật nhà cung cấp Email/Password trong Firebase Authentication Console. Nếu chưa bật, hãy dùng tab Tài khoản Google.
              </p>
            </form>
          )}

          <div className="mt-8 pt-5 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">Bệnh nhân kiểm tra đơn thuốc?</span>
            <Link
              to="/tra-cuu"
              className="inline-flex items-center gap-1.5 font-semibold text-sky-700 hover:text-sky-800 hover:underline"
            >
              <FileSearch className="w-3.5 h-3.5" />
              Tra cứu đơn thuốc
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

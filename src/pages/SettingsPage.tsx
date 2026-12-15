import React, { useState } from 'react';
import { CheckCircle2, DatabaseZap, KeyRound, Shield, Trash2, Users, Wifi } from 'lucide-react';
import { DemoAccountsModal } from '../components/DemoAccountsModal';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  testFirestoreConnection,
} from '../firebase/config';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { changeUserPassword, updateOwnProfile } from '../services/authService';
import { clearDemoHospitalData, seedDemoHospitalData } from '../services/demoSeedService';
import { ROLE_LABELS } from '../types';

export const SettingsPage: React.FC = () => {
  const { profile, firebaseUser } = useAuth();
  const { confirm } = useConfirm();
  const toast = useToast();

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const [notifEnabled, setNotifEnabled] = useState(profile?.notificationsEnabled ?? true);
  const [savingNotif, setSavingNotif] = useState(false);

  const [seeding, setSeeding] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [demoAccountsOpen, setDemoAccountsOpen] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connStatus, setConnStatus] = useState<{
    checked: boolean;
    ok: boolean;
    latencyMs?: number;
  }>({ checked: false, ok: false });

  if (!profile) return null;

  const handleTestConnection = async () => {
    setTestingConn(true);
    try {
      const res = await testFirestoreConnection();
      setConnStatus({ checked: true, ok: res.ok && !res.offline, latencyMs: res.latencyMs });
      if (res.ok && !res.offline) {
        toast.success(
          'Kết nối Firebase ổn định',
          `Project ${FIREBASE_PROJECT_ID} phản hồi trong ${res.latencyMs ?? 0} ms.`
        );
      } else {
        toast.error('Không thể kết nối Cloud Firestore', 'Máy khách đang ở trạng thái ngoại tuyến.');
      }
    } finally {
      setTestingConn(false);
    }
  };

  const isPasswordProvider = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'password')
  );

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 6) {
      toast.error('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (newPw !== confirmPw) {
      toast.error('Mật khẩu xác nhận không khớp.');
      return;
    }
    setChangingPw(true);
    try {
      await changeUserPassword(currentPw, newPw);
      toast.success('Đã đổi mật khẩu thành công');
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (err) {
      toast.error('Đổi mật khẩu thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setChangingPw(false);
    }
  };

  const handleToggleNotifications = async (checked: boolean) => {
    setNotifEnabled(checked);
    setSavingNotif(true);
    try {
      await updateOwnProfile(profile, {
        displayName: profile.displayName,
        phone: profile.phone,
        department: profile.department,
        notificationsEnabled: checked,
      });
      toast.success('Đã lưu cài đặt thông báo');
    } catch (err) {
      toast.error('Không thể lưu cài đặt', extractFriendlyFirebaseError(err));
    } finally {
      setSavingNotif(false);
    }
  };

  const handleSeedDemo = async () => {
    const ok = await confirm({
      title: 'Khởi tạo dữ liệu mẫu trình diễn (Demo)',
      message:
        'Hệ thống sẽ tạo 3 hồ sơ nhân sự mẫu, 8 thuốc và 5 đơn thuốc mẫu được gắn cờ isDemo=true. Dữ liệu thật hiện có hoàn toàn không bị ghi đè.',
      confirmLabel: 'Tạo dữ liệu mẫu',
    });
    if (!ok) return;

    setSeeding(true);
    try {
      const res = await seedDemoHospitalData(profile);
      toast.success('Khởi tạo dữ liệu mẫu thành công', `Đã thêm ${res.createdCount} bản ghi demo.`);
    } catch (err) {
      toast.error('Khởi tạo dữ liệu mẫu thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSeeding(false);
    }
  };

  const handleClearDemo = async () => {
    const ok = await confirm({
      title: 'Dọn dẹp dữ liệu mẫu (Demo)',
      message:
        'Chỉ các bản ghi gắn cờ isDemo=true mới bị xóa. Toàn bộ đơn thuốc và kho thuốc thật của bạn được giữ nguyên.',
      confirmLabel: 'Xóa dữ liệu demo',
      tone: 'danger',
    });
    if (!ok) return;

    setCleaning(true);
    try {
      const count = await clearDemoHospitalData(profile);
      toast.success('Đã dọn dẹp dữ liệu demo', `Đã xóa ${count} bản ghi mẫu.`);
    } catch (err) {
      toast.error('Dọn dẹp thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Cài đặt tài khoản & Hệ thống</h1>
        <p className="text-sm text-slate-500 mt-1">
          Quản lý bảo mật mật khẩu, thông báo và cấu hình môi trường Firebase theo phân quyền.
        </p>
      </div>

      {/* Account Info */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Shield className="w-4 h-4 text-sky-600" />
          Thông tin phiên tài khoản
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm pt-2">
          <div>
            <span className="text-xs text-slate-500 block">Email đăng nhập</span>
            <span className="font-medium text-slate-900">{profile.email}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Vai trò hệ thống</span>
            <span className="font-semibold text-sky-700">{ROLE_LABELS[profile.role]}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Firebase Project ID</span>
            <span className="font-mono-tabular text-xs text-slate-700">{FIREBASE_PROJECT_ID}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Firestore Database ID</span>
            <span className="font-mono-tabular text-xs text-slate-700">{FIRESTORE_DATABASE_ID}</span>
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 flex items-center gap-2">
            {connStatus.checked ? (
              connStatus.ok ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  Cloud Firestore trực tuyến ({connStatus.latencyMs ?? 0} ms)
                </span>
              ) : (
                <span className="font-medium text-rose-700">
                  Không kết nối được Cloud Firestore (Ngoại tuyến)
                </span>
              )
            ) : (
              <span>Kiểm tra độ trễ kết nối tới máy chủ Cloud Firestore.</span>
            )}
          </div>
          <button
            type="button"
            disabled={testingConn}
            onClick={handleTestConnection}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors disabled:opacity-60"
          >
            <Wifi className="w-3.5 h-3.5" />
            {testingConn ? 'Đang kiểm tra...' : 'Kiểm tra kết nối Firebase'}
          </button>
        </div>
      </div>

      {/* Notifications */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Thông báo cảnh báo nội bộ</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Hiển thị số lượng đơn chờ và cảnh báo thuốc sắp hết/hết hạn trên thanh tiêu đề.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 shrink-0">
          <input
            type="checkbox"
            disabled={savingNotif}
            checked={notifEnabled}
            onChange={(e) => handleToggleNotifications(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-sky-600"
          />
          <span>{notifEnabled ? 'Đang bật' : 'Đang tắt'}</span>
        </label>
      </div>

      {/* Change Password */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-base font-bold text-slate-900">
          <KeyRound className="w-4 h-4 text-sky-600" />
          Đổi mật khẩu
        </div>

        {!isPasswordProvider ? (
          <p className="text-sm text-slate-600 leading-relaxed">
            Bạn đang đăng nhập thông qua <strong>Google Sign-In</strong>. Để đổi mật khẩu hoặc thiết lập xác thực 2 lớp, vui lòng thực hiện trực tiếp tại cài đặt Bảo mật tài khoản Google của bạn.
          </p>
        ) : (
          <form onSubmit={handleChangePassword} className="space-y-3.5 max-w-md">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mật khẩu hiện tại</label>
              <input
                type="password"
                required
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mật khẩu mới</label>
              <input
                type="password"
                required
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Xác nhận mật khẩu mới</label>
              <input
                type="password"
                required
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={changingPw}
              className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg"
            >
              {changingPw ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
            </button>
          </form>
        )}
      </div>

      {/* Admin Demo Data Seeding */}
      {profile.role === 'admin' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <DatabaseZap className="w-4 h-4 text-sky-600" />
            Quản lý dữ liệu mẫu trình diễn (Dành riêng cho Admin)
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Chức năng này tạo bộ dữ liệu mô phỏng (gắn cờ <code className="font-mono-tabular">isDemo: true</code>) gồm 3 tài khoản mẫu, 8 danh mục thuốc với các mức cảnh báo tồn kho/hạn dùng, và 5 đơn thuốc mẫu qua các ngày để phục vụ kiểm thử và báo cáo đồ án mà không làm ảnh hưởng đến dữ liệu thực tế.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
            >
              <DatabaseZap className="w-4 h-4" />
              {seeding ? 'Đang khởi tạo...' : 'Khởi tạo dữ liệu mẫu'}
            </button>
            <button
              type="button"
              onClick={() => setDemoAccountsOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-lg"
            >
              <Users className="w-4 h-4" />
              Tạo tài khoản Demo (4 vai trò)
            </button>
            <button
              type="button"
              disabled={cleaning}
              onClick={handleClearDemo}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 disabled:opacity-60 rounded-lg"
            >
              <Trash2 className="w-4 h-4" />
              {cleaning ? 'Đang dọn dẹp...' : 'Xóa dữ liệu mẫu'}
            </button>
          </div>
          <DemoAccountsModal
            open={demoAccountsOpen}
            onClose={() => setDemoAccountsOpen(false)}
          />
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  DatabaseZap,
  KeyRound,
  Mail,
  Save,
  Shield,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  testFirestoreConnection,
} from '../firebase/config';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  changeUserPassword,
  requestOwnEmailChange,
  updateOwnProfile,
} from '../services/authService';
import { clearDemoHospitalData, seedDemoHospitalData } from '../services/demoSeedService';
import {
  DEFAULT_HOSPITAL_CONFIG,
  saveHospitalConfig,
  subscribeHospitalConfig,
} from '../services/hospitalConfigService';
import { ROLE_LABELS } from '../types';
import { UNCONFIGURED_FACILITY_CODE } from '../utils/format';

export const SettingsPage: React.FC = () => {
  const { profile, firebaseUser } = useAuth();
  const { confirm } = useConfirm();
  const toast = useToast();

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const [emailChangePw, setEmailChangePw] = useState('');
  const [newLoginEmail, setNewLoginEmail] = useState('');
  const [changingEmail, setChangingEmail] = useState(false);

  const [notifEnabled, setNotifEnabled] = useState(profile?.notificationsEnabled ?? true);
  const [savingNotif, setSavingNotif] = useState(false);

  const [facilityCode, setFacilityCode] = useState('');
  const [facilityName, setFacilityName] = useState(DEFAULT_HOSPITAL_CONFIG.facilityName);
  const [facilityAddress, setFacilityAddress] = useState(DEFAULT_HOSPITAL_CONFIG.facilityAddress);
  const [facilityPhone, setFacilityPhone] = useState(DEFAULT_HOSPITAL_CONFIG.facilityPhone);
  const [savingFacility, setSavingFacility] = useState(false);

  const [seeding, setSeeding] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connStatus, setConnStatus] = useState<{
    checked: boolean;
    ok: boolean;
    latencyMs?: number;
  }>({ checked: false, ok: false });

  useEffect(() => {
    const unsub = subscribeHospitalConfig((cfg) => {
      setFacilityCode(cfg.facilityCode || '');
      setFacilityName(cfg.facilityName);
      setFacilityAddress(cfg.facilityAddress);
      setFacilityPhone(cfg.facilityPhone || '');
    });
    return () => unsub();
  }, []);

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

  const handleSaveFacilityConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFacility(true);
    try {
      await saveHospitalConfig(profile, {
        facilityCode,
        facilityName,
        facilityAddress,
        facilityPhone,
      });
      toast.success(
        'Đã lưu cấu hình cơ sở khám chữa bệnh',
        facilityCode.trim()
          ? `Mã cơ sở mới (${facilityCode.trim().toUpperCase()}) sẽ áp dụng cho đơn thuốc tạo mới.`
          : 'Chưa cấu hình mã cơ sở — hệ thống tạm dùng 00000 ở 5 ký tự đầu.'
      );
    } catch (err) {
      toast.error('Lưu cấu hình cơ sở thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSavingFacility(false);
    }
  };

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

  const handleChangeOwnEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLoginEmail.trim() || !emailChangePw) {
      toast.error('Vui lòng nhập đầy đủ email mới và mật khẩu hiện tại.');
      return;
    }
    setChangingEmail(true);
    try {
      const targetEmail = await requestOwnEmailChange(profile, emailChangePw, newLoginEmail);
      toast.success(
        'Đã gửi liên kết xác minh tới email mới',
        `Vui lòng mở hộp thư ${targetEmail} và nhấn liên kết xác nhận để hoàn tất đổi email đăng nhập.`
      );
      setEmailChangePw('');
      setNewLoginEmail('');
    } catch (err) {
      toast.error('Yêu cầu đổi email thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setChangingEmail(false);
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
        'Hệ thống sẽ tạo 3 hồ sơ nhân sự mẫu, 3 hồ sơ bệnh nhân mẫu, 8 thuốc và 5 đơn thuốc mẫu theo TT 26/2025/TT-BYT (gắn cờ isDemo=true). Dữ liệu thật hiện có hoàn toàn không bị ghi đè.',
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
        'Chỉ các bản ghi gắn cờ isDemo=true mới bị xóa. Toàn bộ đơn thuốc, bệnh nhân và kho thuốc thật của bạn được giữ nguyên.',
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
          Quản lý cấu hình cơ sở khám chữa bệnh (Thông tư 26/2025/TT-BYT), bảo mật tài khoản và môi trường Firebase.
        </p>
      </div>

      {/* Account Info */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Shield className="w-4 h-4 text-sky-600" />
          Thông tin phiên tài khoản & Kết nối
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
          <div className="sm:col-span-2">
            <span className="text-xs text-slate-500 block">
              Mã cơ sở KCB áp dụng cho đơn thuốc (Thông tư 26/2025/TT-BYT)
            </span>
            <span className="font-mono-tabular text-xs font-semibold text-slate-800">
              {facilityCode
                ? `${facilityCode} (Đã cấu hình)`
                : `${UNCONFIGURED_FACILITY_CODE} (Chưa cấp mã cơ sở chính thức)`}
            </span>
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

      {/* Admin Hospital Facility Config (TT 26/2025/TT-BYT) */}
      {profile.role === 'admin' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Building2 className="w-4 h-4 text-sky-600" />
            Cấu hình Cơ sở khám chữa bệnh & Mã cơ sở (Thông tư 26/2025/TT-BYT)
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            5 ký tự đầu của mã đơn thuốc điện tử (<code className="font-mono-tabular">xxxxx-yyyyyyy-C</code>) tương ứng với mã cơ sở khám bệnh, chữa bệnh do cơ quan quản lý y tế cấp. Không tự nhập mã giả; khi chưa được cấp chính thức, để trống ô mã cơ sở để hệ thống dùng tiền tố tạm <code className="font-mono-tabular">{UNCONFIGURED_FACILITY_CODE}</code>.
          </p>

          <form onSubmit={handleSaveFacilityConfig} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mã cơ sở KCB (đúng 5 ký tự hoặc để trống)
                </label>
                <input
                  type="text"
                  maxLength={5}
                  value={facilityCode}
                  onChange={(e) =>
                    setFacilityCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }
                  placeholder="Để trống nếu chưa được cấp"
                  className="w-full px-3 py-2 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Điện thoại cơ sở
                </label>
                <input
                  type="tel"
                  value={facilityPhone}
                  onChange={(e) => setFacilityPhone(e.target.value)}
                  placeholder="VD: 0225 3825 888"
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên đơn vị khám chữa bệnh <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={facilityName}
                onChange={(e) => setFacilityName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Địa chỉ cơ sở <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={facilityAddress}
                onChange={(e) => setFacilityAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>

            <button
              type="submit"
              disabled={savingFacility}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
            >
              <Save className="w-4 h-4" />
              {savingFacility ? 'Đang lưu...' : 'Lưu thông tin cơ sở'}
            </button>
          </form>
        </div>
      )}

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

      {/* Change Own Login Email */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Mail className="w-4 h-4 text-sky-600" />
          Đổi email đăng nhập cá nhân
        </div>

        {!isPasswordProvider ? (
          <p className="text-sm text-slate-600 leading-relaxed">
            Bạn đang đăng nhập thông qua <strong>Google Sign-In</strong> ({profile.email}). Nếu cần chuyển sang địa chỉ email Google khác, vui lòng liên hệ Quản trị viên (Admin) thực hiện chức năng <strong>Đổi email</strong> trong mục Quản lý nhân sự.
          </p>
        ) : (
          <form onSubmit={handleChangeOwnEmail} className="space-y-3.5 max-w-md">
            <p className="text-xs text-slate-500 leading-relaxed">
              Hệ thống sẽ gửi một liên kết xác minh tới địa chỉ email mới. Sau khi bạn xác nhận liên kết và đăng nhập lại bằng email mới, hồ sơ nhân sự sẽ tự động đồng bộ.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email đăng nhập mới
              </label>
              <input
                type="email"
                required
                value={newLoginEmail}
                onChange={(e) => setNewLoginEmail(e.target.value)}
                placeholder="email.moi@anlaohospital.vn"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Xác nhận mật khẩu hiện tại
              </label>
              <input
                type="password"
                required
                value={emailChangePw}
                onChange={(e) => setEmailChangePw(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={changingEmail}
              className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
            >
              {changingEmail ? 'Đang gửi xác minh...' : 'Gửi yêu cầu đổi email'}
            </button>
          </form>
        )}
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
            Chức năng này tạo bộ dữ liệu mô phỏng (gắn cờ <code className="font-mono-tabular">isDemo: true</code>) gồm 3 tài khoản mẫu, 3 hồ sơ bệnh nhân mẫu, 8 danh mục thuốc và 5 đơn thuốc mẫu theo Phụ lục I Thông tư 26/2025/TT-BYT mà không làm ảnh hưởng đến dữ liệu thực tế.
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
              disabled={cleaning}
              onClick={handleClearDemo}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 disabled:opacity-60 rounded-lg"
            >
              <Trash2 className="w-4 h-4" />
              {cleaning ? 'Đang dọn dẹp...' : 'Xóa dữ liệu mẫu'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

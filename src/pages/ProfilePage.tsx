import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { AvatarUploader } from '../components/AvatarUploader';
import { AccountStatusText } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { updateOwnAvatar, updateOwnProfile } from '../services/authService';
import { HOSPITAL_DEPARTMENTS, ROLE_LABELS } from '../types';
import { formatDateTime } from '../utils/format';

export const ProfilePage: React.FC = () => {
  const { profile } = useAuth();
  const toast = useToast();

  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [department, setDepartment] = useState(profile?.department ?? HOSPITAL_DEPARTMENTS[0]);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    profile?.notificationsEnabled ?? true
  );
  const [saving, setSaving] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setPhone(profile.phone);
    setDepartment(profile.department);
    setNotificationsEnabled(profile.notificationsEnabled);
  }, [profile]);

  if (!profile) return null;

  const handleAvatarChange = async (nextAvatarUrl: string) => {
    setSavingAvatar(true);
    try {
      await updateOwnAvatar(profile, nextAvatarUrl);
      toast.success(
        nextAvatarUrl ? 'Đã cập nhật ảnh đại diện' : 'Đã khôi phục ảnh đại diện mặc định'
      );
    } catch (err) {
      toast.error('Cập nhật ảnh đại diện thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      toast.error('Họ tên không được để trống.');
      return;
    }
    setSaving(true);
    try {
      await updateOwnProfile(profile, {
        displayName,
        phone,
        department,
        notificationsEnabled,
      });
      toast.success('Đã cập nhật hồ sơ cá nhân');
    } catch (err) {
      toast.error('Cập nhật hồ sơ thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Hồ sơ cá nhân</h1>
        <p className="text-sm text-slate-500 mt-1">
          Quản lý ảnh đại diện, thông tin nhân sự và cấu hình liên hệ nội bộ Bệnh viện Đa khoa Quốc tế An Lão.
        </p>
      </div>

      {/* Identity & Avatar Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="space-y-1 pb-4 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-bold text-slate-900">{profile.displayName}</h2>
            <AccountStatusText
              isActive={profile.isActive}
              status={profile.status}
              isBlocked={profile.isBlocked}
              role={profile.role}
            />
          </div>
          <p className="text-sm text-sky-700 font-semibold">{ROLE_LABELS[profile.role]}</p>
          <p className="text-xs text-slate-500 font-mono-tabular">
            {profile.email} · Mã NV: {profile.staffCode || '—'} · Tham gia:{' '}
            {formatDateTime(profile.createdAt)}
          </p>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-slate-700 mb-3">Ảnh đại diện tài khoản</h3>
          <AvatarUploader
            value={profile.avatarUrl || ''}
            displayName={profile.displayName}
            onChange={handleAvatarChange}
            saving={savingAvatar}
          />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
          Cập nhật thông tin cá nhân
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Họ và tên hiển thị</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Số điện thoại nội bộ</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="09xx xxx xxx"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Khoa / Phòng công tác</label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {HOSPITAL_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
              {!HOSPITAL_DEPARTMENTS.includes(department) && (
                <option value={department}>{department}</option>
              )}
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-1">
          <input
            type="checkbox"
            checked={notificationsEnabled}
            onChange={(e) => setNotificationsEnabled(e.target.checked)}
            className="rounded border-slate-300 text-sky-600"
          />
          <span>Nhận cảnh báo tồn kho thấp và đơn thuốc chờ xử lý trên thanh thông báo</span>
        </label>

        <div className="pt-4 border-t border-slate-100 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Đang lưu...' : 'Lưu thông tin hồ sơ'}
          </button>
        </div>
      </form>
    </div>
  );
};

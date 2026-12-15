import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

export const AccessDeniedPage: React.FC = () => {
  return (
    <div className="max-w-lg mx-auto py-16 px-6 text-center">
      <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
        <ShieldAlert className="w-6 h-6" />
      </div>
      <h1 className="text-xl font-bold text-slate-900">Không có quyền truy cập (403)</h1>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">
        Vai trò tài khoản hiện tại của bạn không được cấp phép sử dụng chức năng này theo quy chế bảo mật Bệnh viện An Lão.
      </p>
      <Link
        to="/dashboard"
        className="inline-flex items-center justify-center mt-6 px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
      >
        Quay về Trang tổng quan
      </Link>
    </div>
  );
};

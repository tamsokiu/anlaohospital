import React from 'react';
import { Link } from 'react-router-dom';
import { FileQuestion } from 'lucide-react';

export const NotFoundPage: React.FC = () => {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center px-6 text-center">
      <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-4">
        <FileQuestion className="w-6 h-6" />
      </div>
      <h1 className="text-xl font-bold text-slate-900">Không tìm thấy trang (404)</h1>
      <p className="text-sm text-slate-600 mt-2 max-w-md">
        Đường dẫn bạn yêu cầu không tồn tại hoặc đã được thay đổi trong hệ thống.
      </p>
      <Link
        to="/dashboard"
        className="mt-6 px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
      >
        Về Trang tổng quan
      </Link>
    </div>
  );
};

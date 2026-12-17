import React, { useEffect, useMemo, useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import { DataTablePagination } from '../components/DataTablePagination';
import { EmptyState } from '../components/EmptyState';
import { TableSkeleton } from '../components/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { subscribeAuditLogs } from '../services/auditLogService';
import { ROLE_LABELS, type AuditLog, type AuditTargetType } from '../types';
import { formatDateTime } from '../utils/format';

export const AuditLogsPage: React.FC = () => {
  const { profile, authReady, serverVerified } = useAuth();
  const toast = useToast();

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [targetFilter, setTargetFilter] = useState<'all' | AuditTargetType>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    if (!authReady || !serverVerified || profile?.role !== 'admin') return;
    setLoading(true);
    const unsub = subscribeAuditLogs(
      (data) => {
        setLogs(data);
        setLoading(false);
      },
      (err) => {
        toast.error('Lỗi tải nhật ký hoạt động', extractFriendlyFirebaseError(err));
        setLoading(false);
      }
    );
    return () => unsub();
  }, [authReady, serverVerified, profile?.role, toast]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (targetFilter !== 'all' && log.targetType !== targetFilter) return false;
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.targetId.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [logs, search, targetFilter]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Nhật ký hoạt động (Audit Logs)</h1>
          <p className="text-sm text-slate-500 mt-1">
            Ghi nhận bất biến toàn bộ thao tác đăng nhập, kê đơn, cấp phát, kho thuốc và phân quyền.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 px-3 py-2 rounded-lg shrink-0">
          <ShieldCheck className="w-4 h-4 text-teal-600" />
          Chỉ xem · Bảo vệ chống sửa/xóa
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'prescription', label: 'Đơn thuốc' },
                { id: 'dispense', label: 'Cấp phát' },
                { id: 'medicine', label: 'Kho thuốc' },
                { id: 'user', label: 'Tài khoản' },
                { id: 'auth', label: 'Đăng nhập' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setTargetFilter(f.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  targetFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {f.label}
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
              placeholder="Tìm người thực hiện, hành động, mã đối tượng..."
              className="w-full sm:w-80 pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          {loading ? (
            <TableSkeleton rows={8} cols={5} />
          ) : paginated.length === 0 ? (
            <EmptyState
              title="Chưa có nhật ký hoạt động"
              description="Các sự kiện hệ thống sẽ tự động hiển thị theo thời gian thực khi có thao tác."
            />
          ) : (
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Người thực hiện</th>
                  <th className="py-3 px-4">Hành động</th>
                  <th className="py-3 px-4">Mã đối tượng</th>
                  <th className="py-3 px-4">Thời gian</th>
                  <th className="py-3 px-4">Nội dung thay đổi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/75">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{log.actorName}</div>
                      <div className="text-xs text-slate-500">{ROLE_LABELS[log.actorRole]}</div>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs font-semibold text-sky-700 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {log.targetId}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 leading-relaxed">{log.details}</td>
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
    </div>
  );
};

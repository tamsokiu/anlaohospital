import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpDown, Edit3, Eye, FileDown, FilePlus2, Printer, Search } from 'lucide-react';
import { DataTablePagination } from '../components/DataTablePagination';
import { EmptyState } from '../components/EmptyState';
import { TableSkeleton } from '../components/LoadingSpinner';
import { PrescriptionStatusText } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { useHospitalData } from '../hooks/useHospitalData';
import type { PrescriptionStatus, PrescriptionTypeCode } from '../types';
import { formatDateTime, formatNumber, toIsoDateInput } from '../utils/format';
import { PRESCRIPTION_TYPE_META } from '../utils/prescriptionClassification';

export const PrescriptionListPage: React.FC = () => {
  const { profile, effectiveRole } = useAuth();
  const { prescriptions, loading, error } = useHospitalData();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PrescriptionStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | PrescriptionTypeCode>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const canCreate = effectiveRole === 'doctor' || effectiveRole === 'admin';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = prescriptions.filter((rx) => {
      if (statusFilter !== 'all' && rx.status !== statusFilter) return false;
      if (typeFilter !== 'all' && (rx.prescriptionType || 'C') !== typeFilter) return false;
      if (dateFilter && toIsoDateInput(rx.prescribedAt) !== dateFilter) return false;
      if (!q) return true;
      return (
        rx.code.toLowerCase().includes(q) ||
        rx.patientCode.toLowerCase().includes(q) ||
        rx.patientName.toLowerCase().includes(q) ||
        rx.doctorName.toLowerCase().includes(q) ||
        rx.diagnosis.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const ta = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
      const tb = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
      return sortDir === 'desc' ? tb - ta : ta - tb;
    });
  }, [prescriptions, search, statusFilter, typeFilter, dateFilter, sortDir]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quản lý đơn thuốc</h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi đơn thuốc điện tử đồng bộ thời gian thực từ các khoa lâm sàng.
          </p>
        </div>
        {canCreate && (
          <Link
            to="/prescriptions/create"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            Tạo đơn thuốc mới
          </Link>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'pending', label: 'Chờ xử lý' },
                { id: 'processing', label: 'Đang xử lý' },
                { id: 'dispensed', label: 'Đã cấp phát' },
                { id: 'cancelled', label: 'Đã hủy' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as 'all' | PrescriptionTypeCode);
                setPage(1);
              }}
              aria-label="Lọc theo mẫu đơn thuốc"
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            >
              <option value="all">Tất cả mẫu đơn (C/N/H)</option>
              <option value="N">Đơn "N" · Gây nghiện</option>
              <option value="H">Đơn "H" · Hướng thần / TC</option>
              <option value="C">Đơn C · Thông thường</option>
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm mã đơn, mã BN, tên BN..."
                className="w-full sm:w-64 pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>

            <input
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo ngày kê đơn"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />

            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg whitespace-nowrap"
              >
                Xóa lọc ngày
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          {loading ? (
            <TableSkeleton rows={6} cols={7} />
          ) : paginated.length === 0 ? (
            <EmptyState
              title="Chưa có đơn thuốc phù hợp"
              description="Không tìm thấy đơn thuốc nào khớp với bộ lọc hiện tại."
              actionLabel={canCreate ? 'Tạo đơn thuốc mới' : undefined}
              onAction={canCreate ? () => navigate('/prescriptions/create') : undefined}
            />
          ) : (
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Mã đơn thuốc</th>
                  <th className="py-3 px-4 whitespace-nowrap">Bệnh nhân</th>
                  <th className="py-3 px-4 whitespace-nowrap">Bác sĩ & Khoa</th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Ngày kê
                      <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">SL thuốc</th>
                  <th className="py-3 px-4 whitespace-nowrap">Trạng thái</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((rx) => {
                  const canEdit =
                    rx.status === 'pending' &&
                    rx.doctorId === profile?.uid &&
                    (effectiveRole === 'doctor' || effectiveRole === 'admin');

                  return (
                    <tr key={rx.id} className="hover:bg-slate-50/75 transition-colors">
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                        <Link to={`/prescriptions/${rx.id}`} className="font-semibold text-sky-700 hover:underline">
                          {rx.code}
                        </Link>
                        <div className="mt-0.5 font-sans">
                          {(() => {
                            const rxType = rx.prescriptionType || 'C';
                            const meta = PRESCRIPTION_TYPE_META[rxType];
                            return (
                              <span
                                className={`inline-block text-[11px] font-semibold px-1.5 py-0.5 rounded border ${meta.badgeClass}`}
                              >
                                {meta.shortLabel}
                              </span>
                            );
                          })()}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{rx.patientName}</div>
                        <div className="text-xs text-slate-500 font-mono-tabular">
                          {rx.patientCode} · {rx.patientGender}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-900 font-medium">{rx.doctorName}</div>
                        <div className="text-xs text-slate-500">{rx.department}</div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                        {formatDateTime(rx.prescribedAt)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                        {rx.itemCount} loại ({formatNumber(rx.totalQuantity)})
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <PrescriptionStatusText status={rx.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/prescriptions/${rx.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                            title="Xem chi tiết & Xuất PDF"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Chi tiết
                          </Link>
                          {canEdit && (
                            <Link
                              to={`/prescriptions/create?edit=${rx.id}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100"
                              title="Chỉnh sửa đơn"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Sửa
                            </Link>
                          )}
                          <Link
                            to={`/prescriptions/${rx.id}?pdf=1`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100"
                            title="Xuất đơn thuốc ra file PDF"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            PDF
                          </Link>
                          <Link
                            to={`/prescriptions/${rx.id}?print=1`}
                            className="inline-flex items-center justify-center p-1.5 text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                            title="In đơn thuốc"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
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

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, RotateCcw, Search } from 'lucide-react';
import { DataTablePagination } from '../components/DataTablePagination';
import { EmptyState } from '../components/EmptyState';
import { TableSkeleton } from '../components/LoadingSpinner';
import { PrescriptionStatusText } from '../components/StatusText';
import { useHospitalData } from '../hooks/useHospitalData';
import type { PrescriptionStatus } from '../types';
import { formatDateTime, toIsoDateInput } from '../utils/format';

export const PrescriptionHistoryPage: React.FC = () => {
  const { prescriptions, loading } = useHospitalData();

  const [rxCode, setRxCode] = useState('');
  const [patientCode, setPatientCode] = useState('');
  const [patientName, setPatientName] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState<'all' | PrescriptionStatus>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const resetFilters = () => {
    setRxCode('');
    setPatientCode('');
    setPatientName('');
    setDoctorName('');
    setStartDate('');
    setEndDate('');
    setStatus('all');
    setPage(1);
  };

  const filtered = useMemo(() => {
    return prescriptions.filter((rx) => {
      if (rxCode.trim() && !rx.code.toLowerCase().includes(rxCode.trim().toLowerCase())) return false;
      if (patientCode.trim() && !rx.patientCode.toLowerCase().includes(patientCode.trim().toLowerCase()))
        return false;
      if (patientName.trim() && !rx.patientName.toLowerCase().includes(patientName.trim().toLowerCase()))
        return false;
      if (doctorName.trim() && !rx.doctorName.toLowerCase().includes(doctorName.trim().toLowerCase()))
        return false;
      if (status !== 'all' && rx.status !== status) return false;

      const isoDate = toIsoDateInput(rx.prescribedAt);
      if (startDate && isoDate && isoDate < startDate) return false;
      if (endDate && isoDate && isoDate > endDate) return false;
      return true;
    });
  }, [prescriptions, rxCode, patientCode, patientName, doctorName, startDate, endDate, status]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tra cứu lịch sử đơn thuốc</h1>
          <p className="text-sm text-slate-500 mt-1">
            Tìm kiếm chi tiết lịch sử kê đơn, tiếp nhận và cấp phát theo đa tiêu chí.
          </p>
        </div>
        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Đặt lại bộ lọc
        </button>
      </div>

      {/* Multi-Criteria Filter Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Mã đơn thuốc</label>
            <input
              type="text"
              value={rxCode}
              onChange={(e) => {
                setRxCode(e.target.value);
                setPage(1);
              }}
              placeholder="DT-..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Mã bệnh nhân</label>
            <input
              type="text"
              value={patientCode}
              onChange={(e) => {
                setPatientCode(e.target.value);
                setPage(1);
              }}
              placeholder="BN-..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tên bệnh nhân</label>
            <input
              type="text"
              value={patientName}
              onChange={(e) => {
                setPatientName(e.target.value);
                setPage(1);
              }}
              placeholder="Nhập họ tên..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Bác sĩ kê đơn</label>
            <input
              type="text"
              value={doctorName}
              onChange={(e) => {
                setDoctorName(e.target.value);
                setPage(1);
              }}
              placeholder="Tên bác sĩ..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Từ ngày</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Đến ngày</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Trạng thái</label>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as 'all' | PrescriptionStatus);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="pending">Chờ xử lý</option>
              <option value="processing">Đang xử lý</option>
              <option value="dispensed">Đã cấp phát</option>
              <option value="cancelled">Đã hủy</option>
            </select>
          </div>
          <div className="flex items-end">
            <div className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
              <Search className="w-4 h-4 text-sky-600 shrink-0" />
              <span>
                Tìm thấy <strong className="font-mono-tabular text-slate-900">{filtered.length}</strong> đơn
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : paginated.length === 0 ? (
            <EmptyState
              title="Không có kết quả tra cứu"
              description="Không có đơn thuốc nào khớp với điều kiện lọc bạn đã chọn."
              actionLabel="Đặt lại bộ lọc"
              onAction={resetFilters}
            />
          ) : (
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Mã đơn</th>
                  <th className="py-3 px-4">Bệnh nhân</th>
                  <th className="py-3 px-4">Bác sĩ & Khoa</th>
                  <th className="py-3 px-4">Ngày kê đơn</th>
                  <th className="py-3 px-4">Người cấp phát</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4 text-right">Xem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((rx) => (
                  <tr key={rx.id} className="hover:bg-slate-50/75">
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-sky-700 whitespace-nowrap">
                      {rx.code}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{rx.patientName}</div>
                      <div className="text-xs text-slate-500 font-mono-tabular">{rx.patientCode}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900">{rx.doctorName}</div>
                      <div className="text-xs text-slate-500">{rx.department}</div>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {formatDateTime(rx.prescribedAt)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {rx.dispensedByName ? (
                        <div>
                          <div className="font-medium text-slate-800">{rx.dispensedByName}</div>
                          <div className="font-mono-tabular text-slate-500">
                            {formatDateTime(rx.dispensedAt)}
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <PrescriptionStatusText status={rx.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Link
                        to={`/prescriptions/${rx.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Chi tiết
                      </Link>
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
    </div>
  );
};

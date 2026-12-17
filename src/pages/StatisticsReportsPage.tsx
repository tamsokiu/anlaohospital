import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import * as XLSX from 'xlsx';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useHospitalData } from '../hooks/useHospitalData';
import { subscribePrescriptionItemsForReports } from '../services/prescriptionService';
import {
  HOSPITAL_DEPARTMENTS,
  isApprovedActiveUser,
  PRESCRIPTION_STATUS_LABELS,
  type PrescriptionItem,
} from '../types';
import { formatDateOnly, formatNumber, toIsoDateInput } from '../utils/format';

const PIE_COLORS = ['#0D9488', '#D97706', '#0284C7', '#DC2626'];

export const StatisticsReportsPage: React.FC = () => {
  const { profile, authReady, accountState, serverVerified } = useAuth();
  const { prescriptions, dispenses, loading } = useHospitalData();
  const toast = useToast();
  const reportAreaRef = useRef<HTMLDivElement>(null);

  const [rxItems, setRxItems] = useState<PrescriptionItem[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [granularity, setGranularity] = useState<'day' | 'month' | 'year'>('month');
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    if (
      !authReady ||
      !serverVerified ||
      accountState !== 'active' ||
      !isApprovedActiveUser(profile) ||
      !profile
    ) {
      return;
    }
    const unsub = subscribePrescriptionItemsForReports(
      profile.role,
      profile.uid,
      setRxItems,
      () => {}
    );
    return () => unsub();
  }, [authReady, serverVerified, accountState, profile]);

  const filteredPrescriptions = useMemo(() => {
    return prescriptions.filter((rx) => {
      if (departmentFilter !== 'all' && rx.department !== departmentFilter) return false;
      const iso = toIsoDateInput(rx.prescribedAt);
      if (startDate && iso && iso < startDate) return false;
      if (endDate && iso && iso > endDate) return false;
      return true;
    });
  }, [prescriptions, departmentFilter, startDate, endDate]);

  const filteredRxIds = useMemo(
    () => new Set(filteredPrescriptions.map((r) => r.id)),
    [filteredPrescriptions]
  );

  const filteredDispenses = useMemo(
    () => dispenses.filter((d) => filteredRxIds.has(d.prescriptionId)),
    [dispenses, filteredRxIds]
  );

  const filteredItems = useMemo(
    () => rxItems.filter((it) => filteredRxIds.has(it.prescriptionId)),
    [rxItems, filteredRxIds]
  );

  const summary = useMemo(() => {
    const totalRx = filteredPrescriptions.length;
    const completedRx = filteredPrescriptions.filter((r) => r.status === 'dispensed').length;
    const pendingRx = filteredPrescriptions.filter(
      (r) => r.status === 'pending' || r.status === 'processing'
    ).length;
    const totalDispensedMedicines = filteredDispenses.reduce(
      (sum, d) => sum + d.totalDispensedQty,
      0
    );
    return { totalRx, completedRx, pendingRx, totalDispensedMedicines };
  }, [filteredPrescriptions, filteredDispenses]);

  const trendData = useMemo(() => {
    const map = new Map<string, { label: string; total: number; dispensed: number }>();
    for (const rx of filteredPrescriptions) {
      const dt = rx.prescribedAt?.toDate?.();
      if (!dt) continue;
      let key = '';
      if (granularity === 'day') {
        key = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
      } else if (granularity === 'month') {
        key = `${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
      } else {
        key = String(dt.getFullYear());
      }
      const entry = map.get(key) ?? { label: key, total: 0, dispensed: 0 };
      entry.total += 1;
      if (rx.status === 'dispensed') entry.dispensed += 1;
      map.set(key, entry);
    }
    return Array.from(map.values());
  }, [filteredPrescriptions, granularity]);

  const topMedicines = useMemo(() => {
    const map = new Map<string, { code: string; name: string; unit: string; prescribed: number; dispensed: number }>();
    for (const it of filteredItems) {
      const curr = map.get(it.medicineId) ?? {
        code: it.medicineCode,
        name: it.medicineName,
        unit: it.unit,
        prescribed: 0,
        dispensed: 0,
      };
      curr.prescribed += it.quantity;
      curr.dispensed += it.dispensedQuantity;
      map.set(it.medicineId, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => b.prescribed - a.prescribed)
      .slice(0, 10);
  }, [filteredItems]);

  const statusPie = useMemo(() => {
    const counts = {
      dispensed: filteredPrescriptions.filter((r) => r.status === 'dispensed').length,
      pending: filteredPrescriptions.filter((r) => r.status === 'pending').length,
      processing: filteredPrescriptions.filter((r) => r.status === 'processing').length,
      cancelled: filteredPrescriptions.filter((r) => r.status === 'cancelled').length,
    };
    return Object.entries(counts)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => ({
        key: k,
        name: PRESCRIPTION_STATUS_LABELS[k as keyof typeof PRESCRIPTION_STATUS_LABELS],
        value: v,
      }));
  }, [filteredPrescriptions]);

  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();

      const rxRows = filteredPrescriptions.map((r) => ({
        'Mã đơn': r.code,
        'Mã BN': r.patientCode,
        'Tên bệnh nhân': r.patientName,
        'Khoa/Phòng': r.department,
        'Bác sĩ': r.doctorName,
        'Ngày kê': formatDateOnly(r.prescribedAt),
        'Số loại thuốc': r.itemCount,
        'Tổng SL kê': r.totalQuantity,
        'Trạng thái': PRESCRIPTION_STATUS_LABELS[r.status],
      }));
      const ws1 = XLSX.utils.json_to_sheet(rxRows);
      XLSX.utils.book_append_sheet(wb, ws1, 'DonThuoc');

      const medRows = topMedicines.map((m) => ({
        'Mã thuốc': m.code,
        'Tên thuốc': m.name,
        'ĐVT': m.unit,
        'SL đã kê': m.prescribed,
        'SL đã cấp phát': m.dispensed,
      }));
      const ws2 = XLSX.utils.json_to_sheet(medRows);
      XLSX.utils.book_append_sheet(wb, ws2, 'ThuocSuDungNhieu');

      XLSX.writeFile(wb, `BaoCao_DonThuoc_AnLao_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success('Đã xuất file Excel báo cáo');
    } catch {
      toast.error('Xuất Excel thất bại');
    }
  };

  const handleExportPdf = async () => {
    if (!reportAreaRef.current) return;
    setExportingPdf(true);
    try {
      const canvas = await html2canvas(reportAreaRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, Math.min(pdfHeight, 285));
      pdf.save(`BaoCao_DonThuoc_AnLao_${new Date().toISOString().slice(0, 10)}.pdf`);
      toast.success('Đã xuất file PDF báo cáo');
    } catch {
      toast.error('Xuất PDF thất bại');
    } finally {
      setExportingPdf(false);
    }
  };

  if (loading) {
    return <LoadingSpinner label="Đang tổng hợp dữ liệu báo cáo..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Thống kê & Báo cáo</h1>
          <p className="text-sm text-slate-500 mt-1">
            Tổng hợp số liệu đơn thuốc, cấp phát và danh mục thuốc sử dụng nhiều từ Firestore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Xuất Excel
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            {exportingPdf ? 'Đang xuất PDF...' : 'Xuất PDF'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            In báo cáo
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 no-print">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Từ ngày</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Đến ngày</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Khoa / Phòng</label>
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toàn bệnh viện</option>
            {HOSPITAL_DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Kỳ thống kê</label>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'day', label: 'Ngày' },
                { id: 'month', label: 'Tháng' },
                { id: 'year', label: 'Năm' },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGranularity(g.id)}
                className={`py-1.5 text-xs font-semibold rounded-md ${
                  granularity === g.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Report Export Area */}
      <div ref={reportAreaRef} className="space-y-6 bg-white border border-slate-200 rounded-xl p-6">
        <div className="pb-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-sky-700 uppercase">Bệnh viện Đa khoa Quốc tế An Lão</p>
            <h2 className="text-lg font-bold text-slate-900">BÁO CÁO TỔNG HỢP KÊ ĐƠN & CẤP PHÁT THUỐC</h2>
          </div>
          <p className="text-xs text-slate-500 font-mono-tabular">
            Phạm vi: {departmentFilter === 'all' ? 'Toàn viện' : departmentFilter} · Ngày xuất:{' '}
            {formatDateOnly(new Date())}
          </p>
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-xs text-slate-500">Tổng số đơn thuốc</p>
            <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
              {formatNumber(summary.totalRx)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-xs text-slate-500">Đơn đã hoàn thành</p>
            <p className="text-2xl font-bold font-mono-tabular text-teal-700 mt-1">
              {formatNumber(summary.completedRx)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-xs text-slate-500">Đơn đang chờ / xử lý</p>
            <p className="text-2xl font-bold font-mono-tabular text-amber-600 mt-1">
              {formatNumber(summary.pendingRx)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-xs text-slate-500">Tổng ĐVT thuốc đã cấp</p>
            <p className="text-2xl font-bold font-mono-tabular text-sky-700 mt-1">
              {formatNumber(summary.totalDispensedMedicines)}
            </p>
          </div>
        </div>

        {/* Charts: Line, Bar, Pie */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 border border-slate-200 rounded-xl p-4">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Xu hướng đơn thuốc (Line Chart)</h3>
            {trendData.length === 0 ? (
              <EmptyState title="Chưa có dữ liệu" description="Thay đổi khoảng thời gian để xem xu hướng." />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="total" name="Tổng đơn" stroke="#0284C7" strokeWidth={2} />
                    <Line type="monotone" dataKey="dispensed" name="Đã cấp" stroke="#0D9488" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 border border-slate-200 rounded-xl p-4">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Tỷ trọng trạng thái (Pie Chart)</h3>
            {statusPie.length === 0 ? (
              <EmptyState title="Chưa có dữ liệu" description="Không có đơn thuốc trong bộ lọc." />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusPie}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                    >
                      {statusPie.map((entry, idx) => (
                        <Cell key={entry.key} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="lg:col-span-12 border border-slate-200 rounded-xl p-4">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              So sánh số lượng thuốc kê đơn & cấp phát (Bar Chart)
            </h3>
            {topMedicines.length === 0 ? (
              <EmptyState title="Chưa có dữ liệu thuốc" description="Chưa có chi tiết dòng thuốc trong kỳ lọc." />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topMedicines}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="prescribed" name="SL kê đơn" fill="#0284C7" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="dispensed" name="SL thực cấp" fill="#0D9488" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        {/* Top Medicines Table */}
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-3">Danh sách thuốc sử dụng nhiều nhất</h3>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Mã thuốc</th>
                  <th className="py-2.5 px-4">Tên thuốc</th>
                  <th className="py-2.5 px-4">ĐVT</th>
                  <th className="py-2.5 px-4 text-right">Số lượng kê</th>
                  <th className="py-2.5 px-4 text-right">Số lượng cấp phát</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topMedicines.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-slate-500">
                      Không có dữ liệu thuốc trong khoảng thời gian đã chọn.
                    </td>
                  </tr>
                ) : (
                  topMedicines.map((m) => (
                    <tr key={m.code}>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold text-sky-700">{m.code}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{m.name}</td>
                      <td className="py-2.5 px-4 text-slate-600">{m.unit}</td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">{formatNumber(m.prescribed)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-teal-700">
                        {formatNumber(m.dispensed)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { DatabaseZap, FilePlus2, Package } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useHospitalData } from '../hooks/useHospitalData';
import { subscribeAuditLogs } from '../services/auditLogService';
import { subscribePrescriptionItemsForReports } from '../services/prescriptionService';
import {
  isApprovedActiveUser,
  PRESCRIPTION_STATUS_LABELS,
  type AuditLog,
  type PrescriptionItem,
} from '../types';
import { formatDateTime, formatNumber, getMedicineAlertLevel } from '../utils/format';

const STATUS_COLORS: Record<string, string> = {
  pending: '#D97706',
  processing: '#0284C7',
  dispensed: '#0D9488',
  cancelled: '#DC2626',
};

export const DashboardPage: React.FC = () => {
  const { profile, effectiveRole, authReady, accountState, serverVerified } = useAuth();
  const { medicines, prescriptions, dispenses, loading } = useHospitalData();

  const [rxItems, setRxItems] = useState<PrescriptionItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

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

    let unsubItems: (() => void) | null = null;
    if (profile.role !== 'receptionist') {
      unsubItems = subscribePrescriptionItemsForReports(
        profile.role,
        profile.uid,
        setRxItems,
        () => {}
      );
    }

    let unsubLogs: (() => void) | null = null;
    if (profile.role === 'admin') {
      unsubLogs = subscribeAuditLogs(setAuditLogs, () => {});
    }

    return () => {
      if (unsubItems) unsubItems();
      if (unsubLogs) unsubLogs();
    };
  }, [authReady, serverVerified, accountState, profile]);

  const kpis = useMemo(() => {
    const totalRx = prescriptions.length;
    const pendingRx = prescriptions.filter((p) => p.status === 'pending').length;
    const processingRx = prescriptions.filter((p) => p.status === 'processing').length;
    const dispensedRx = prescriptions.filter((p) => p.status === 'dispensed').length;

    const totalMedicines = medicines.length;
    let lowStockMeds = 0;
    let expiringMeds = 0;

    for (const m of medicines) {
      const lvl = getMedicineAlertLevel(m);
      if (lvl === 'low_stock' || lvl === 'out_of_stock') lowStockMeds++;
      if (lvl === 'expiring_soon' || lvl === 'expired') expiringMeds++;
    }

    return {
      totalRx,
      pendingRx,
      processingRx,
      dispensedRx,
      totalMedicines,
      lowStockMeds,
      expiringMeds,
    };
  }, [prescriptions, medicines]);

  // Daily chart (last 10 days)
  const dailyData = useMemo(() => {
    const map = new Map<string, number>();
    const today = new Date();
    for (let i = 9; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      map.set(label, 0);
    }

    for (const rx of prescriptions) {
      const dt = rx.prescribedAt?.toDate?.();
      if (!dt) continue;
      const label = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
      if (map.has(label)) {
        map.set(label, (map.get(label) ?? 0) + 1);
      }
    }

    return Array.from(map.entries()).map(([day, count]) => ({ day, count }));
  }, [prescriptions]);

  // Monthly chart (last 6 months)
  const monthlyData = useMemo(() => {
    const map = new Map<string, number>();
    const today = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const key = `T${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`;
      map.set(key, 0);
    }

    for (const rx of prescriptions) {
      const dt = rx.prescribedAt?.toDate?.();
      if (!dt) continue;
      const key = `T${dt.getMonth() + 1}/${String(dt.getFullYear()).slice(-2)}`;
      if (map.has(key)) {
        map.set(key, (map.get(key) ?? 0) + 1);
      }
    }

    return Array.from(map.entries()).map(([month, count]) => ({ month, count }));
  }, [prescriptions]);

  // Status distribution
  const statusData = useMemo(() => {
    const counts: Record<string, number> = {
      pending: 0,
      processing: 0,
      dispensed: 0,
      cancelled: 0,
    };
    for (const rx of prescriptions) {
      counts[rx.status] = (counts[rx.status] ?? 0) + 1;
    }
    return Object.entries(counts)
      .filter(([, val]) => val > 0)
      .map(([key, value]) => ({
        key,
        name: PRESCRIPTION_STATUS_LABELS[key as keyof typeof PRESCRIPTION_STATUS_LABELS],
        value,
      }));
  }, [prescriptions]);

  // Top used medicines
  const topMedicinesData = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of rxItems) {
      const prev = map.get(item.medicineName) ?? 0;
      map.set(item.medicineName, prev + item.quantity);
    }
    return Array.from(map.entries())
      .map(([name, quantity]) => ({
        name: name.length > 22 ? `${name.slice(0, 20)}…` : name,
        quantity,
      }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 6);
  }, [rxItems]);

  // Recent Activity Table
  const recentActivities = useMemo(() => {
    if (profile?.role === 'admin' && auditLogs.length > 0) {
      return auditLogs.slice(0, 8).map((log) => ({
        id: log.id,
        actor: log.actorName,
        content: log.details,
        time: log.createdAt,
      }));
    }

    // Operational recent activity from prescriptions and dispenses (respecting RBAC)
    const rows: Array<{ id: string; actor: string; content: string; time: AuditLog['createdAt'] }> = [];
    for (const d of dispenses.slice(0, 5)) {
      rows.push({
        id: `d_${d.id}`,
        actor: d.pharmacistName,
        content: `Cấp phát đơn ${d.prescriptionCode} (${d.patientName}) - ${d.totalDispensedQty} ĐVT`,
        time: d.dispensedAt,
      });
    }
    for (const rx of prescriptions.slice(0, 5)) {
      rows.push({
        id: `rx_${rx.id}`,
        actor: rx.doctorName,
        content: `Kê đơn thuốc ${rx.code} (${rx.patientName}) · ${PRESCRIPTION_STATUS_LABELS[rx.status]}`,
        time: rx.createdAt,
      });
    }
    return rows
      .sort((a, b) => (b.time?.toMillis?.() ?? 0) - (a.time?.toMillis?.() ?? 0))
      .slice(0, 8);
  }, [profile?.role, auditLogs, dispenses, prescriptions]);

  if (loading) {
    return <LoadingSpinner label="Đang tổng hợp số liệu thời gian thực từ Firestore..." />;
  }

  const isEmptyDatabase = prescriptions.length === 0 && medicines.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tổng quan hoạt động đơn thuốc</h1>
          <p className="text-sm text-slate-500 mt-1">
            Số liệu đồng bộ trực tiếp từ Cloud Firestore · Bệnh viện Đa khoa Quốc tế An Lão
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {(effectiveRole === 'doctor' || effectiveRole === 'admin') && (
            <Link
              to="/prescriptions/create"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4" />
              Kê đơn mới
            </Link>
          )}
          <Link
            to="/medicines"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Package className="w-4 h-4" />
            Xem kho thuốc
          </Link>
        </div>
      </div>

      {isEmptyDatabase && profile?.role === 'admin' && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <DatabaseZap className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">Cơ sở dữ liệu hiện chưa có bản ghi</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Bạn có thể vào mục Cài đặt để khởi tạo bộ dữ liệu mẫu trình diễn (được gắn nhãn riêng, không ghi đè dữ liệu thật) hoặc bắt đầu thêm thuốc trực tiếp.
              </p>
            </div>
          </div>
          <Link
            to="/settings"
            className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg whitespace-nowrap shrink-0 text-center"
          >
            Khởi tạo dữ liệu mẫu
          </Link>
        </div>
      )}

      {/* 7 KPI Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Tổng đơn thuốc</p>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
            {formatNumber(kpis.totalRx)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Chờ xử lý</p>
          <p className="text-2xl font-bold font-mono-tabular text-amber-600 mt-1.5">
            {formatNumber(kpis.pendingRx)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Đang xử lý</p>
          <p className="text-2xl font-bold font-mono-tabular text-sky-600 mt-1.5">
            {formatNumber(kpis.processingRx)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Đã cấp phát</p>
          <p className="text-2xl font-bold font-mono-tabular text-teal-600 mt-1.5">
            {formatNumber(kpis.dispensedRx)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Thuốc trong kho</p>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
            {formatNumber(kpis.totalMedicines)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Thuốc sắp hết</p>
          <p className="text-2xl font-bold font-mono-tabular text-amber-600 mt-1.5">
            {formatNumber(kpis.lowStockMeds)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 sm:col-span-1">
          <p className="text-xs font-medium text-slate-500">Sắp hết hạn</p>
          <p className="text-2xl font-bold font-mono-tabular text-rose-600 mt-1.5">
            {formatNumber(kpis.expiringMeds)}
          </p>
        </div>
      </div>

      {/* 4 Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Daily Prescriptions */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">Số đơn thuốc theo ngày (10 ngày gần nhất)</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="count"
                  name="Số đơn"
                  stroke="#0284C7"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#0284C7' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Monthly Prescriptions */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">Số đơn thuốc theo tháng (6 tháng)</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="count" name="Số đơn" fill="#0284C7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 3: Status Ratio */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">Tỷ lệ trạng thái đơn thuốc</h2>
          {statusData.length === 0 ? (
            <EmptyState
              title="Chưa có dữ liệu trạng thái"
              description="Biểu đồ tỷ lệ trạng thái sẽ tự cập nhật khi có đơn thuốc."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                  >
                    {statusData.map((entry) => (
                      <Cell key={entry.key} fill={STATUS_COLORS[entry.key] || '#64748B'} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 4: Top Used Medicines */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">Thuốc được kê đơn nhiều nhất</h2>
          {topMedicinesData.length === 0 ? (
            <EmptyState
              title="Chưa có dữ liệu sử dụng thuốc"
              description="Thống kê top thuốc sẽ tự tổng hợp từ các dòng đơn thuốc."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topMedicinesData} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={130}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip />
                  <Bar dataKey="quantity" name="Số lượng kê" fill="#0D9488" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Activity Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Hoạt động gần đây</h2>
          {profile?.role === 'admin' && (
            <Link to="/audit-logs" className="text-xs font-semibold text-sky-700 hover:underline">
              Xem toàn bộ nhật ký
            </Link>
          )}
        </div>
        {recentActivities.length === 0 ? (
          <EmptyState
            title="Chưa có hoạt động gần đây"
            description="Mọi thao tác kê đơn, cấp phát và nhập xuất kho sẽ xuất hiện tại đây."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Người thực hiện</th>
                  <th className="py-3 px-4">Nội dung hoạt động</th>
                  <th className="py-3 px-4 text-right">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentActivities.map((act) => (
                  <tr key={act.id} className="hover:bg-slate-50/75">
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {act.actor}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{act.content}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(act.time)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

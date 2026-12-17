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
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Send,
  Stethoscope,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  mapSpecialtyToDepartment,
  subscribeAppointments,
} from '../services/appointmentService';
import {
  subscribeDoctorDirectory,
  type DoctorDirectoryEntry,
} from '../services/doctorDirectoryService';
import { subscribePatients } from '../services/patientService';
import {
  APPOINTMENT_STATUS_LABELS,
  type Appointment,
  type AppointmentStatus,
  type Patient,
} from '../types';
import { formatDateOnly, formatDateTime, formatNumber } from '../utils/format';

const APPOINTMENT_STATUS_COLORS: Record<AppointmentStatus, string> = {
  pending: '#D97706',
  checked_in: '#4F46E5',
  sent_to_doctor: '#0284C7',
  completed: '#0D9488',
  cancelled: '#E11D48',
};

const STATUS_TEXT_CLASSES: Record<AppointmentStatus, string> = {
  pending: 'text-amber-700',
  checked_in: 'text-indigo-700',
  sent_to_doctor: 'text-sky-700',
  completed: 'text-teal-700',
  cancelled: 'text-rose-700',
};

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export const ReceptionDashboardPage: React.FC = () => {
  const { profile } = useAuth();

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctorDirectory, setDoctorDirectory] = useState<DoctorDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubApts = subscribeAppointments(
      (list) => {
        setAppointments(list);
        setLoading(false);
      },
      (err) => {
        setError(extractFriendlyFirebaseError(err));
        setLoading(false);
      }
    );
    const unsubPats = subscribePatients(setPatients, () => {});
    const unsubDocs = subscribeDoctorDirectory(setDoctorDirectory);

    return () => {
      unsubApts();
      unsubPats();
      unsubDocs();
    };
  }, []);

  const kpis = useMemo(() => {
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    let todayTotal = 0;
    let todayOnline = 0;
    let todayWalkIn = 0;
    let pending = 0;
    let checkedIn = 0;
    let sentToDoctor = 0;
    let completed = 0;
    let handledByMe = 0;

    for (const apt of appointments) {
      if (apt.status === 'pending') pending++;
      else if (apt.status === 'checked_in') checkedIn++;
      else if (apt.status === 'sent_to_doctor') sentToDoctor++;
      else if (apt.status === 'completed') completed++;

      if (profile?.uid && apt.receivedBy === profile.uid) {
        handledByMe++;
      }

      const createdDate = apt.createdAt?.toDate?.();
      const isToday =
        (createdDate && isSameCalendarDay(createdDate, today)) ||
        apt.preferredDate === todayIso;
      if (isToday) {
        todayTotal++;
        if (apt.source === 'homepage') todayOnline++;
        else todayWalkIn++;
      }
    }

    let newPatientsToday = 0;
    for (const p of patients) {
      const createdDate = p.createdAt?.toDate?.();
      if (createdDate && isSameCalendarDay(createdDate, today)) {
        newPatientsToday++;
      }
    }

    return {
      todayTotal,
      todayOnline,
      todayWalkIn,
      pending,
      checkedIn,
      sentToDoctor,
      completed,
      handledByMe,
      totalPatients: patients.length,
      newPatientsToday,
    };
  }, [appointments, patients, profile?.uid]);

  // 10-day intake trend split by homepage vs walk-in
  const dailyTrendData = useMemo(() => {
    const map = new Map<string, { day: string; homepage: number; walkIn: number }>();
    const today = new Date();
    for (let i = 9; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      map.set(label, { day: label, homepage: 0, walkIn: 0 });
    }

    for (const apt of appointments) {
      const dt = apt.createdAt?.toDate?.();
      if (!dt) continue;
      const label = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const bucket = map.get(label);
      if (!bucket) continue;
      if (apt.source === 'homepage') bucket.homepage++;
      else bucket.walkIn++;
    }

    return Array.from(map.values());
  }, [appointments]);

  // Department volume chart
  const departmentVolumeData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const apt of appointments) {
      if (apt.status === 'cancelled') continue;
      const dept = apt.department || mapSpecialtyToDepartment(apt.specialty);
      counts.set(dept, (counts.get(dept) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({
        name: name.replace(/^Khoa\s+/i, ''),
        fullName: name,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [appointments]);

  // Status distribution donut
  const statusChartData = useMemo(() => {
    const counts: Record<AppointmentStatus, number> = {
      pending: 0,
      checked_in: 0,
      sent_to_doctor: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const apt of appointments) {
      counts[apt.status] = (counts[apt.status] ?? 0) + 1;
    }
    return (Object.entries(counts) as Array<[AppointmentStatus, number]>)
      .filter(([, value]) => value > 0)
      .map(([key, value]) => ({
        key,
        name: APPOINTMENT_STATUS_LABELS[key],
        value,
      }));
  }, [appointments]);

  // Live workload per clinical department (doctors online + waiting queue)
  const departmentLoadRows = useMemo(() => {
    const map = new Map<
      string,
      { department: string; pending: number; waiting: number; completed: number; doctors: number }
    >();

    const ensure = (dept: string) => {
      if (!map.has(dept)) {
        map.set(dept, { department: dept, pending: 0, waiting: 0, completed: 0, doctors: 0 });
      }
      return map.get(dept)!;
    };

    for (const doc of doctorDirectory) {
      ensure(doc.department).doctors++;
    }
    for (const apt of appointments) {
      if (apt.status === 'cancelled') continue;
      const dept = apt.department || mapSpecialtyToDepartment(apt.specialty);
      const row = ensure(dept);
      if (apt.status === 'pending' || apt.status === 'checked_in') row.pending++;
      else if (apt.status === 'sent_to_doctor') row.waiting++;
      else if (apt.status === 'completed') row.completed++;
    }

    return Array.from(map.values())
      .sort((a, b) => b.waiting + b.pending - (a.waiting + a.pending) || b.doctors - a.doctors)
      .slice(0, 8);
  }, [appointments, doctorDirectory]);

  const pendingHomepageBookings = useMemo(
    () => appointments.filter((a) => a.status === 'pending').slice(0, 6),
    [appointments]
  );

  const recentAppointments = useMemo(() => appointments.slice(0, 8), [appointments]);

  if (loading) {
    return <LoadingSpinner label="Đang tổng hợp số liệu tiếp nhận khám bệnh..." />;
  }

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tổng quan tiếp nhận khám bệnh</h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi phiếu đặt lịch từ Trang chủ, tiến độ tiếp đón và phân luồng chuyên khoa ·{' '}
            {profile?.displayName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/reception?new=1"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            Tiếp nhận bệnh nhân mới
          </Link>
          <Link
            to="/reception"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <UserCheck className="w-4 h-4 text-sky-600" />
            Mở quầy tiếp nhận
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Actionable Pending Alert Banner */}
      {kpis.pending > 0 && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CalendarClock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-950">
                Có {formatNumber(kpis.pending)} phiếu đặt lịch khám từ Trang chủ đang chờ tiếp nhận
              </p>
              <p className="text-xs text-amber-900/80 mt-0.5">
                Xác nhận thông tin người bệnh, lập hồ sơ chuẩn Thông tư 26 và phân luồng sang đúng khoa/bác sĩ phụ trách.
              </p>
            </div>
          </div>
          <Link
            to="/reception?status=pending"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-amber-950 bg-white hover:bg-amber-100/70 border border-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Xử lý phiếu chờ
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* 6 Actionable Operational KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <Link
          to="/reception"
          className="bg-white border border-slate-200 hover:border-sky-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Phiếu hôm nay</p>
            <Clock className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
            {formatNumber(kpis.todayTotal)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 truncate">
            {kpis.todayOnline} online · {kpis.todayWalkIn} trực tiếp
          </p>
        </Link>

        <Link
          to="/reception?status=pending"
          className="bg-white border border-slate-200 hover:border-amber-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Chờ tiếp nhận</p>
            <CalendarClock className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-amber-700 mt-1.5">
            {formatNumber(kpis.pending)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 truncate">Đặt lịch từ Trang chủ</p>
        </Link>

        <Link
          to="/reception?status=checked_in"
          className="bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Đã tiếp nhận</p>
            <ClipboardCheck className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-indigo-700 mt-1.5">
            {formatNumber(kpis.checkedIn)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 truncate">Chờ chuyển phòng khám</p>
        </Link>

        <Link
          to="/reception?status=sent_to_doctor"
          className="bg-white border border-slate-200 hover:border-sky-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Đã chuyển Bác sĩ</p>
            <Send className="w-4 h-4 text-sky-600 shrink-0" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-sky-700 mt-1.5">
            {formatNumber(kpis.sentToDoctor)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 truncate">Đang trong hàng đợi khám</p>
        </Link>

        <Link
          to="/reception?status=completed"
          className="bg-white border border-slate-200 hover:border-teal-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Đã khám xong</p>
            <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-teal-700 mt-1.5">
            {formatNumber(kpis.completed)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 truncate">
            Bạn đã xử lý {formatNumber(kpis.handledByMe)} ca
          </p>
        </Link>

        <Link
          to="/reception?new=1"
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Hồ sơ bệnh nhân</p>
            <Users className="w-4 h-4 text-slate-500 shrink-0" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
            {formatNumber(kpis.totalPatients)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 truncate">
            +{formatNumber(kpis.newPatientsToday)} hồ sơ mới hôm nay
          </p>
        </Link>
      </div>

      {/* Analytics Row: Daily Trend & Department Volume */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-bold text-slate-900">
              Lượt đăng ký &amp; tiếp nhận theo ngày (10 ngày gần nhất)
            </h2>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyTrendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="homepage"
                  name="Đặt lịch Trang chủ"
                  stroke="#0284C7"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#0284C7' }}
                />
                <Line
                  type="monotone"
                  dataKey="walkIn"
                  name="Tiếp nhận trực tiếp"
                  stroke="#0D9488"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#0D9488' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-bold text-slate-900">
              Phân luồng bệnh nhân theo chuyên khoa
            </h2>
          </div>
          {departmentVolumeData.length === 0 ? (
            <EmptyState
              title="Chưa có dữ liệu phân luồng khoa"
              description="Thống kê lưu lượng từng chuyên khoa sẽ tự cập nhật khi có phiếu đặt lịch hoặc tiếp nhận."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={departmentVolumeData}
                  layout="vertical"
                  margin={{ left: 8, right: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={135}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip />
                  <Bar dataKey="count" name="Số phiếu khám" fill="#0284C7" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Status Ratio & Clinical Department Queue Load */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">Tỷ lệ trạng thái phiếu khám</h2>
          {statusChartData.length === 0 ? (
            <EmptyState
              title="Chưa có phiếu khám nào"
              description="Biểu đồ tỷ lệ trạng thái sẽ hiển thị ngay khi có lượt đặt lịch hoặc tiếp nhận."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={54}
                    outerRadius={84}
                    paddingAngle={3}
                  >
                    {statusChartData.map((entry) => (
                      <Cell
                        key={entry.key}
                        fill={APPOINTMENT_STATUS_COLORS[entry.key] || '#64748B'}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Tình hình hàng đợi &amp; bác sĩ theo chuyên khoa
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hỗ trợ điều phối nhanh khi chuyển bệnh nhân vào phòng khám
              </p>
            </div>
            <Stethoscope className="w-4 h-4 text-sky-600 shrink-0" />
          </div>

          {departmentLoadRows.length === 0 ? (
            <EmptyState
              title="Chưa có dữ liệu khoa khám"
              description="Danh sách tình hình các chuyên khoa sẽ tự cập nhật từ hệ thống."
            />
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Chuyên khoa</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Bác sĩ hoạt động</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Chờ tiếp nhận</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Đang chờ khám</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Đã khám</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {departmentLoadRows.map((row) => (
                    <tr key={row.department} className="hover:bg-slate-50/75">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {row.department}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-700">
                        {formatNumber(row.doctors)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-amber-700">
                        {formatNumber(row.pending)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-sky-700">
                        {formatNumber(row.waiting)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular text-teal-700">
                        {formatNumber(row.completed)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Priority Queue & Recent Intake Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Pending Online Bookings Queue */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Phiếu đặt lịch chờ tiếp nhận ({formatNumber(kpis.pending)})
            </h2>
            <Link
              to="/reception?status=pending"
              className="text-xs font-semibold text-sky-700 hover:underline whitespace-nowrap"
            >
              Xem tất cả
            </Link>
          </div>

          {pendingHomepageBookings.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Tất cả phiếu đặt lịch trực tuyến đã được tiếp nhận.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingHomepageBookings.map((apt) => (
                <div
                  key={apt.id}
                  className="px-5 py-3.5 flex items-start justify-between gap-3 hover:bg-slate-50/75 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {apt.fullName}
                    </p>
                    <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
                      <span className="font-mono-tabular font-medium text-sky-700">
                        {apt.ticketCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{apt.phone}</span>
                      <span aria-hidden="true">·</span>
                      <span>{apt.department || mapSpecialtyToDepartment(apt.specialty)}</span>
                    </p>
                    {(apt.doctorName || apt.preferredDate) && (
                      <p className="text-[11px] text-slate-500">
                        {apt.doctorName ? `BS chọn: ${apt.doctorName}` : ''}
                        {apt.doctorName && apt.preferredDate ? ' · ' : ''}
                        {apt.preferredDate ? `Ngày hẹn: ${formatDateOnly(apt.preferredDate)}` : ''}
                      </p>
                    )}
                  </div>
                  <Link
                    to="/reception?status=pending"
                    className="px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg whitespace-nowrap shrink-0 transition-colors"
                  >
                    Tiếp nhận
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Appointments Activity Table */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Phiếu tiếp nhận gần đây</h2>
            <Link
              to="/reception"
              className="text-xs font-semibold text-sky-700 hover:underline whitespace-nowrap"
            >
              Quản lý toàn bộ phiếu
            </Link>
          </div>

          {recentAppointments.length === 0 ? (
            <EmptyState
              title="Chưa có lượt tiếp nhận nào"
              description="Các phiếu đặt lịch từ Trang chủ và bệnh nhân đến quầy trực tiếp sẽ hiển thị tại đây."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">Người bệnh</th>
                    <th className="py-3 px-4 whitespace-nowrap">Chuyên khoa</th>
                    <th className="py-3 px-4 whitespace-nowrap">Trạng thái</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {recentAppointments.map((apt) => (
                    <tr key={apt.id} className="hover:bg-slate-50/75">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{apt.fullName}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          <span className="font-mono-tabular">{apt.ticketCode}</span>
                          <span className="mx-1" aria-hidden="true">·</span>
                          <span>{apt.source === 'homepage' ? 'Trang chủ' : 'Trực tiếp'}</span>
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-800">
                          {apt.department || mapSpecialtyToDepartment(apt.specialty)}
                        </p>
                        {apt.doctorName && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            BS: {apt.doctorName}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`font-semibold ${STATUS_TEXT_CLASSES[apt.status]}`}>
                          {APPOINTMENT_STATUS_LABELS[apt.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-500 whitespace-nowrap">
                        {formatDateTime(apt.updatedAt || apt.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

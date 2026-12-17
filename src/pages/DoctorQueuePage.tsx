import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  FilePlus2,
  Globe,
  Phone,
  Search,
  Stethoscope,
  UserCheck,
  X,
} from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { TableSkeleton } from '../components/LoadingSpinner';
import { normalizeVietnameseSearch } from '../components/MedicineSearchPicker';
import { useAuth } from '../contexts/AuthContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { subscribeAppointments } from '../services/appointmentService';
import type { Appointment } from '../types';
import { formatDateOnly, formatDateTime, formatNumber } from '../utils/format';

export const DoctorQueuePage: React.FC = () => {
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<'waiting' | 'completed'>('waiting');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeAppointments(
      (list) => {
        setAppointments(list);
        setLoading(false);
      },
      (err) => {
        setError(extractFriendlyFirebaseError(err));
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const waitingList = useMemo(
    () => appointments.filter((a) => a.status === 'sent_to_doctor'),
    [appointments]
  );

  const completedList = useMemo(
    () => appointments.filter((a) => a.status === 'completed'),
    [appointments]
  );

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const a of appointments) {
      if (a.department) set.add(a.department);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [appointments]);

  const myDeptCount = useMemo(() => {
    if (!profile?.department) return 0;
    return waitingList.filter((a) => a.department === profile.department).length;
  }, [waitingList, profile?.department]);

  const displayed = useMemo(() => {
    const source = tab === 'waiting' ? waitingList : completedList;
    const nq = normalizeVietnameseSearch(search);
    const tokens = nq ? nq.split(/\s+/).filter(Boolean) : [];
    return source.filter((a) => {
      if (deptFilter !== 'all' && a.department !== deptFilter) return false;
      if (tokens.length === 0) return true;
      const hay = normalizeVietnameseSearch(
        `${a.ticketCode} ${a.fullName} ${a.patientCode} ${a.phone} ${a.department} ${a.note} ${a.receptionNote}`
      );
      return tokens.every((t) => hay.includes(t));
    });
  }, [tab, waitingList, completedList, deptFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bệnh nhân chờ khám</h1>
          <p className="text-sm text-slate-500 mt-1">
            Danh sách người bệnh đã được Quầy Tiếp nhận hoàn tất hồ sơ và chuyển sang để Bác sĩ khám, kê đơn thuốc.
          </p>
        </div>

        <Link
          to="/prescriptions/create"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="w-4 h-4 text-sky-600" />
          Kê đơn độc lập
        </Link>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Đang chờ khám toàn viện</p>
            <Clock className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-sky-700 mt-1">
            {formatNumber(waitingList.length)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">
              Chờ khám tại {profile?.department || 'khoa của bạn'}
            </p>
            <Stethoscope className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-amber-700 mt-1">
            {formatNumber(myDeptCount)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Đã khám &amp; kê đơn</p>
            <CheckCircle2 className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-teal-700 mt-1">
            {formatNumber(completedList.length)}
          </p>
        </div>
      </div>

      {/* Controls & Queue List */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setTab('waiting')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  tab === 'waiting' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Chờ khám ({waitingList.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('completed')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  tab === 'completed' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Đã khám &amp; Kê đơn ({completedList.length})
              </button>
            </div>

            {profile?.department && (
              <button
                type="button"
                onClick={() =>
                  setDeptFilter((prev) =>
                    prev === profile.department ? 'all' : profile.department
                  )
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  deptFilter === profile.department
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300'
                }`}
              >
                Khoa của tôi ({myDeptCount})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Lọc theo khoa"
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">Tất cả khoa khám</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên BN, mã BN, mã phiếu..."
                className="w-full sm:w-64 pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          {loading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : displayed.length === 0 ? (
            <EmptyState
              title={
                tab === 'waiting'
                  ? 'Hiện chưa có bệnh nhân nào đang chờ khám'
                  : 'Chưa có bệnh nhân nào hoàn tất khám từ quầy tiếp nhận'
              }
              description={
                tab === 'waiting'
                  ? 'Khi nhân viên tiếp nhận hoàn tất hồ sơ và chuyển bệnh nhân sang, danh sách sẽ hiển thị ngay tại đây.'
                  : 'Các ca khám đã kê đơn thuốc sẽ được lưu lại tại tab này.'
              }
            />
          ) : (
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Mã phiếu</th>
                  <th className="py-3 px-4 min-w-[210px]">Người bệnh</th>
                  <th className="py-3 px-4 whitespace-nowrap">Khoa phân luồng</th>
                  <th className="py-3 px-4 min-w-[230px]">Triệu chứng &amp; Ghi chú tiếp nhận</th>
                  <th className="py-3 px-4 whitespace-nowrap">Thời gian chuyển</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayed.map((apt) => (
                  <tr key={apt.id} className="hover:bg-slate-50/75 transition-colors">
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <div className="font-mono-tabular font-bold text-sky-700 text-xs">
                        {apt.ticketCode}
                      </div>
                      <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500">
                        {apt.source === 'homepage' ? (
                          <>
                            <Globe className="w-3 h-3 text-sky-600" />
                            Đặt lịch online
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3 h-3 text-teal-600" />
                            Tiếp nhận trực tiếp
                          </>
                        )}
                      </span>
                    </td>

                    <td className="py-3 px-4 align-top">
                      <div className="font-semibold text-slate-900">{apt.fullName}</div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 mt-0.5">
                        {apt.patientCode && (
                          <span className="font-mono-tabular font-semibold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded">
                            {apt.patientCode}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {apt.phone}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {apt.dob ? `NS: ${formatDateOnly(apt.dob)} · ` : ''}
                        {apt.gender}
                      </div>
                    </td>

                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 text-xs font-semibold rounded bg-sky-50 text-sky-800 border border-sky-200">
                        {apt.department}
                      </span>
                      {apt.receivedByName && (
                        <div className="text-[11px] text-slate-500 mt-1">
                          Tiếp nhận: {apt.receivedByName}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top text-xs text-slate-600 space-y-1">
                      {apt.note && <p className="leading-relaxed">{apt.note}</p>}
                      {apt.receptionNote && (
                        <p className="text-[11px] text-sky-900 bg-sky-50 border border-sky-100 rounded px-2 py-1">
                          <strong>Quầy tiếp nhận:</strong> {apt.receptionNote}
                        </p>
                      )}
                      {!apt.note && !apt.receptionNote && (
                        <span className="text-slate-400">Không có ghi chú ban đầu</span>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top whitespace-nowrap font-mono-tabular text-xs text-slate-500">
                      {formatDateTime(apt.forwardedAt || apt.createdAt)}
                    </td>

                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      {apt.status === 'sent_to_doctor' ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/prescriptions/create?appointmentId=${apt.id}`)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
                        >
                          <Stethoscope className="w-3.5 h-3.5" />
                          Khám &amp; Kê đơn
                        </button>
                      ) : apt.prescriptionId ? (
                        <Link
                          to={`/prescriptions/${apt.prescriptionId}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg font-mono-tabular"
                        >
                          {apt.prescriptionCode || 'Xem đơn thuốc'}
                        </Link>
                      ) : (
                        <span className="text-xs text-teal-700 font-semibold">Hoàn tất</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

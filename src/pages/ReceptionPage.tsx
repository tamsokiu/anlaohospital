import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Globe,
  Phone,
  Search,
  Send,
  UserCheck,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { DataTablePagination } from '../components/DataTablePagination';
import { EmptyState } from '../components/EmptyState';
import { TableSkeleton } from '../components/LoadingSpinner';
import { normalizeVietnameseSearch } from '../components/MedicineSearchPicker';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  cancelAppointment,
  createWalkInAppointment,
  forwardAppointmentToDoctor,
  mapSpecialtyToDepartment,
  processAppointmentIntake,
  subscribeAppointments,
} from '../services/appointmentService';
import {
  subscribeDoctorDirectory,
  type DoctorDirectoryEntry,
} from '../services/doctorDirectoryService';
import {
  createPatientRecord,
  subscribePatients,
  updatePatientRecord,
} from '../services/patientService';
import {
  APPOINTMENT_STATUS_LABELS,
  HOSPITAL_DEPARTMENTS,
  type Appointment,
  type AppointmentStatus,
  type Patient,
  type PatientGender,
} from '../types';
import { formatDateOnly, formatDateTime, formatNumber, generatePatientCode } from '../utils/format';
import { isChildUnder72Months, validatePatientForm } from '../utils/validation';

const STATUS_BADGE_CLASSES: Record<AppointmentStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  checked_in: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  sent_to_doctor: 'bg-sky-50 text-sky-700 border-sky-200',
  completed: 'bg-teal-50 text-teal-700 border-teal-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
};

const CLINICAL_DEPARTMENTS = HOSPITAL_DEPARTMENTS.filter(
  (d) => !['Khoa Dược', 'Quầy Tiếp nhận - CSKH', 'Phòng Kế hoạch Tổng hợp', 'Phòng Công nghệ thông tin'].includes(d)
);

export const ReceptionPage: React.FC = () => {
  const { profile } = useAuth();
  const { confirm } = useConfirm();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctorDirectory, setDoctorDirectory] = useState<DoctorDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const initialStatusParam = searchParams.get('status');
  const validStatuses: AppointmentStatus[] = [
    'pending',
    'checked_in',
    'sent_to_doctor',
    'completed',
    'cancelled',
  ];
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>(
    initialStatusParam && validStatuses.includes(initialStatusParam as AppointmentStatus)
      ? (initialStatusParam as AppointmentStatus)
      : 'all'
  );
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  // Intake Modal (used for both processing online booking and registering a new walk-in patient)
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [activeApt, setActiveApt] = useState<Appointment | null>(null);
  const [linkedPatientId, setLinkedPatientId] = useState('');
  const [patCode, setPatCode] = useState('');
  const [patName, setPatName] = useState('');
  const [patPhone, setPatPhone] = useState('');
  const [patDob, setPatDob] = useState('');
  const [patGender, setPatGender] = useState<PatientGender>('Nam');
  const [patIdNumber, setPatIdNumber] = useState('');
  const [patInsurance, setPatInsurance] = useState('');
  const [patWeight, setPatWeight] = useState('');
  const [patGuardian, setPatGuardian] = useState('');
  const [patAddress, setPatAddress] = useState('');
  const [routeDepartment, setRouteDepartment] = useState(CLINICAL_DEPARTMENTS[0] || 'Khoa Khám bệnh');
  const [assignedDoctorId, setAssignedDoctorId] = useState('');
  const [symptomNote, setSymptomNote] = useState('');
  const [receptionNote, setReceptionNote] = useState('');
  const [savingIntake, setSavingIntake] = useState(false);

  // Cancel modal
  const [cancellingApt, setCancellingApt] = useState<Appointment | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    setLoading(true);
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

  const departmentDoctors = useMemo(
    () => doctorDirectory.filter((d) => d.department === routeDepartment),
    [doctorDirectory, routeDepartment]
  );

  const selectedAssignedDoctor = useMemo(
    () => departmentDoctors.find((d) => d.uid === assignedDoctorId) || null,
    [departmentDoctors, assignedDoctorId]
  );

  const kpis = useMemo(() => {
    let pending = 0;
    let checkedIn = 0;
    let sentToDoctor = 0;
    let completed = 0;
    for (const a of appointments) {
      if (a.status === 'pending') pending++;
      else if (a.status === 'checked_in') checkedIn++;
      else if (a.status === 'sent_to_doctor') sentToDoctor++;
      else if (a.status === 'completed') completed++;
    }
    return { pending, checkedIn, sentToDoctor, completed };
  }, [appointments]);

  const filtered = useMemo(() => {
    const nq = normalizeVietnameseSearch(search);
    const tokens = nq ? nq.split(/\s+/).filter(Boolean) : [];
    return appointments.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (tokens.length === 0) return true;
      const hay = normalizeVietnameseSearch(
        `${a.ticketCode} ${a.fullName} ${a.phone} ${a.patientCode} ${a.specialty} ${a.department} ${a.note} ${a.receptionNote}`
      );
      return tokens.every((t) => hay.includes(t));
    });
  }, [appointments, statusFilter, search]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  // Suggest existing patients matching current intake phone or name
  const matchingExistingPatients = useMemo(() => {
    if (!intakeOpen) return [];
    const cleanPhone = patPhone.replace(/[\s.-]/g, '').trim();
    const cleanName = normalizeVietnameseSearch(patName);
    if (!cleanPhone && cleanName.length < 3) return [];
    return patients
      .filter((p) => {
        const pPhone = (p.phone || '').replace(/[\s.-]/g, '').trim();
        if (cleanPhone.length >= 7 && pPhone && pPhone.includes(cleanPhone)) return true;
        if (cleanName.length >= 3 && normalizeVietnameseSearch(p.fullName).includes(cleanName)) {
          return true;
        }
        return false;
      })
      .slice(0, 4);
  }, [intakeOpen, patPhone, patName, patients]);

  const applyExistingPatient = (p: Patient) => {
    setLinkedPatientId(p.id);
    setPatCode(p.patientCode);
    setPatName(p.fullName);
    setPatPhone(p.phone || patPhone);
    setPatDob(p.dob || '');
    setPatGender(p.gender);
    setPatIdNumber(p.idNumber || '');
    setPatInsurance(p.insuranceCode || '');
    setPatWeight(p.weight || '');
    setPatGuardian(p.guardianName || '');
    setPatAddress(p.address || '');
  };

  const openWalkInModal = () => {
    setActiveApt(null);
    setLinkedPatientId('');
    setPatCode(generatePatientCode());
    setPatName('');
    setPatPhone('');
    setPatDob('');
    setPatGender('Nam');
    setPatIdNumber('');
    setPatInsurance('');
    setPatWeight('');
    setPatGuardian('');
    setPatAddress('');
    setRouteDepartment(CLINICAL_DEPARTMENTS[0] || 'Khoa Khám bệnh');
    setAssignedDoctorId('');
    setSymptomNote('');
    setReceptionNote('');
    setIntakeOpen(true);
  };

  useEffect(() => {
    const statusParam = searchParams.get('status');
    const isNewParam = searchParams.get('new') === '1';
    if (
      statusParam &&
      (['pending', 'checked_in', 'sent_to_doctor', 'completed', 'cancelled'] as string[]).includes(
        statusParam
      )
    ) {
      setStatusFilter(statusParam as AppointmentStatus);
      setPage(1);
    }
    if (isNewParam) {
      openWalkInModal();
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('new');
      setSearchParams(nextParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const openProcessBookingModal = (apt: Appointment) => {
    setActiveApt(apt);
    const matchedPatient =
      (apt.patientId ? patients.find((p) => p.id === apt.patientId) : undefined) ||
      patients.find(
        (p) =>
          p.phone &&
          apt.phone &&
          p.phone.replace(/[\s.-]/g, '') === apt.phone.replace(/[\s.-]/g, '')
      );

    if (matchedPatient) {
      setLinkedPatientId(matchedPatient.id);
      setPatCode(matchedPatient.patientCode);
      setPatName(apt.fullName || matchedPatient.fullName);
      setPatPhone(apt.phone || matchedPatient.phone);
      setPatDob(apt.dob || matchedPatient.dob);
      setPatGender(apt.gender || matchedPatient.gender);
      setPatIdNumber(matchedPatient.idNumber || '');
      setPatInsurance(matchedPatient.insuranceCode || '');
      setPatWeight(matchedPatient.weight || '');
      setPatGuardian(matchedPatient.guardianName || '');
      setPatAddress(apt.address || matchedPatient.address);
    } else {
      setLinkedPatientId('');
      setPatCode(apt.patientCode || generatePatientCode());
      setPatName(apt.fullName);
      setPatPhone(apt.phone);
      setPatDob(apt.dob || '');
      setPatGender(apt.gender || 'Nam');
      setPatIdNumber('');
      setPatInsurance('');
      setPatWeight('');
      setPatGuardian('');
      setPatAddress(apt.address || '');
    }

    const mappedDept = apt.department || mapSpecialtyToDepartment(apt.specialty);
    const resolvedDept = CLINICAL_DEPARTMENTS.includes(mappedDept)
      ? mappedDept
      : CLINICAL_DEPARTMENTS[0] || 'Khoa Khám bệnh';
    setRouteDepartment(resolvedDept);
    const preAssignedValid =
      apt.doctorId &&
      doctorDirectory.some((d) => d.uid === apt.doctorId && d.department === resolvedDept);
    setAssignedDoctorId(preAssignedValid ? apt.doctorId : '');
    setSymptomNote(apt.note || '');
    setReceptionNote(apt.receptionNote || '');
    setIntakeOpen(true);
  };

  const handleSaveIntake = async (forwardToDoctor: boolean) => {
    if (!profile) return;

    const validationErr = validatePatientForm({
      patientCode: patCode,
      fullName: patName,
      dob: patDob,
      gender: patGender,
      address: patAddress,
      weight: patWeight,
      guardianName: patGuardian,
    });
    if (validationErr) {
      toast.error('Hồ sơ bệnh nhân chưa đầy đủ', validationErr);
      return;
    }

    setSavingIntake(true);
    try {
      let finalPatientId = linkedPatientId;
      let finalPatientCode = patCode.trim().toUpperCase();

      if (finalPatientId) {
        await updatePatientRecord(profile, finalPatientId, {
          fullName: patName,
          idNumber: patIdNumber,
          dob: patDob,
          gender: patGender,
          weight: patWeight,
          insuranceCode: patInsurance,
          address: patAddress,
          phone: patPhone,
          guardianName: patGuardian,
        });
      } else {
        const createdPatient = await createPatientRecord(profile, {
          patientCode: finalPatientCode,
          fullName: patName,
          idNumber: patIdNumber,
          dob: patDob,
          gender: patGender,
          weight: patWeight,
          insuranceCode: patInsurance,
          address: patAddress,
          phone: patPhone,
          guardianName: patGuardian,
        });
        finalPatientId = createdPatient.id;
        finalPatientCode = createdPatient.patientCode;
      }

      if (activeApt) {
        await processAppointmentIntake(profile, activeApt, {
          fullName: patName,
          phone: patPhone,
          dob: patDob,
          gender: patGender,
          address: patAddress,
          department: routeDepartment,
          doctorId: selectedAssignedDoctor?.uid || '',
          doctorName: selectedAssignedDoctor?.displayName || '',
          note: symptomNote,
          receptionNote,
          patientId: finalPatientId,
          patientCode: finalPatientCode,
          forwardToDoctor,
        });
        toast.success(
          forwardToDoctor ? 'Đã tiếp nhận & chuyển sang Bác sĩ' : 'Đã lưu tiếp nhận bệnh nhân',
          `${patName} (${finalPatientCode}) → ${routeDepartment}${selectedAssignedDoctor ? ` · BS ${selectedAssignedDoctor.displayName}` : ''}`
        );
      } else {
        const res = await createWalkInAppointment(profile, {
          fullName: patName,
          phone: patPhone,
          dob: patDob,
          gender: patGender,
          address: patAddress,
          department: routeDepartment,
          doctorId: selectedAssignedDoctor?.uid || '',
          doctorName: selectedAssignedDoctor?.displayName || '',
          note: symptomNote,
          receptionNote,
          patientId: finalPatientId,
          patientCode: finalPatientCode,
          forwardImmediately: forwardToDoctor,
        });
        toast.success(
          forwardToDoctor
            ? 'Đã tiếp nhận & chuyển bệnh nhân mới sang Bác sĩ'
            : 'Đã tiếp nhận bệnh nhân mới',
          `Mã phiếu ${res.ticketCode} · ${patName} (${finalPatientCode}) → ${routeDepartment}${selectedAssignedDoctor ? ` · BS ${selectedAssignedDoctor.displayName}` : ''}`
        );
      }

      setIntakeOpen(false);
    } catch (err) {
      toast.error('Lưu tiếp nhận thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSavingIntake(false);
    }
  };

  const handleQuickForward = async (apt: Appointment) => {
    if (!profile) return;
    if (!apt.patientId) {
      openProcessBookingModal(apt);
      return;
    }
    const ok = await confirm({
      title: 'Chuyển bệnh nhân sang Bác sĩ khám',
      message: `Chuyển bệnh nhân ${apt.fullName} (${apt.patientCode}) sang ${apt.department || mapSpecialtyToDepartment(apt.specialty)} để bác sĩ khám và kê đơn thuốc?`,
      confirmLabel: 'Chuyển sang Bác sĩ',
    });
    if (!ok) return;

    try {
      await forwardAppointmentToDoctor(profile, apt);
      toast.success('Đã chuyển sang hàng đợi Bác sĩ', `${apt.fullName} (${apt.ticketCode})`);
    } catch (err) {
      toast.error('Không thể chuyển phiếu', extractFriendlyFirebaseError(err));
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !cancellingApt) return;
    setCancelling(true);
    try {
      await cancelAppointment(
        profile,
        cancellingApt,
        cancelReason.trim() || 'Người bệnh không đến / Hủy theo yêu cầu'
      );
      toast.success('Đã hủy phiếu đặt lịch', cancellingApt.ticketCode);
      setCancellingApt(null);
      setCancelReason('');
    } catch (err) {
      toast.error('Không thể hủy phiếu', extractFriendlyFirebaseError(err));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Tiếp nhận phiếu đặt lịch &amp; Bệnh nhân mới
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tiếp nhận phiếu đăng ký từ Trang chủ, lập hồ sơ người bệnh mới và chuyển sang Bác sĩ khám, kê đơn thuốc.
          </p>
        </div>

        <button
          type="button"
          onClick={openWalkInModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          Tiếp nhận bệnh nhân mới (trực tiếp)
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            setStatusFilter('pending');
            setPage(1);
          }}
          className="text-left bg-white border border-slate-200 hover:border-amber-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Chờ tiếp nhận (Trang chủ)</p>
            <CalendarClock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-amber-700 mt-1">
            {formatNumber(kpis.pending)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Phiếu đặt lịch trực tuyến mới</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('checked_in');
            setPage(1);
          }}
          className="text-left bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Đã tiếp nhận</p>
            <ClipboardCheck className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-indigo-700 mt-1">
            {formatNumber(kpis.checkedIn)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Chờ chuyển sang phòng khám</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('sent_to_doctor');
            setPage(1);
          }}
          className="text-left bg-white border border-slate-200 hover:border-sky-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Đã chuyển Bác sĩ</p>
            <Send className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-sky-700 mt-1">
            {formatNumber(kpis.sentToDoctor)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Đang nằm trong hàng đợi khám</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('completed');
            setPage(1);
          }}
          className="text-left bg-white border border-slate-200 hover:border-teal-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Đã khám &amp; Kê đơn</p>
            <CheckCircle2 className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-teal-700 mt-1">
            {formatNumber(kpis.completed)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Hoàn tất khám bệnh</p>
        </button>
      </div>

      {/* Filters & Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: `Tất cả (${appointments.length})` },
                { id: 'pending', label: `Chờ tiếp nhận (${kpis.pending})` },
                { id: 'checked_in', label: `Đã tiếp nhận (${kpis.checkedIn})` },
                { id: 'sent_to_doctor', label: `Đã chuyển BS (${kpis.sentToDoctor})` },
                { id: 'completed', label: `Đã khám xong (${kpis.completed})` },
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

          <div className="relative flex-1 xl:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm mã phiếu, họ tên, SĐT, mã BN, khoa..."
              className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label="Xóa tìm kiếm"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          {loading ? (
            <TableSkeleton rows={6} cols={7} />
          ) : paginated.length === 0 ? (
            <EmptyState
              title="Chưa có phiếu đặt lịch / tiếp nhận nào"
              description="Các phiếu đặt lịch khám từ Trang chủ bệnh viện sẽ xuất hiện ngay tại đây, hoặc bạn có thể tiếp nhận bệnh nhân đến trực tiếp."
              actionLabel="Tiếp nhận bệnh nhân mới"
              onAction={openWalkInModal}
            />
          ) : (
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Mã phiếu &amp; Nguồn</th>
                  <th className="py-3 px-4 min-w-[200px]">Người bệnh</th>
                  <th className="py-3 px-4 whitespace-nowrap">Khoa khám</th>
                  <th className="py-3 px-4 min-w-[200px]">Triệu chứng / Ghi chú</th>
                  <th className="py-3 px-4 whitespace-nowrap">Thời gian</th>
                  <th className="py-3 px-4 whitespace-nowrap">Trạng thái</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((apt) => (
                  <tr key={apt.id} className="hover:bg-slate-50/75 transition-colors">
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <div className="font-mono-tabular font-bold text-sky-700 text-xs">
                        {apt.ticketCode}
                      </div>
                      <span
                        className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium rounded ${
                          apt.source === 'homepage'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {apt.source === 'homepage' ? (
                          <>
                            <Globe className="w-3 h-3" />
                            Trang chủ
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3 h-3" />
                            Trực tiếp
                          </>
                        )}
                      </span>
                    </td>

                    <td className="py-3 px-4 align-top">
                      <div className="font-semibold text-slate-900">{apt.fullName}</div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {apt.phone}
                        </span>
                        {apt.patientCode && (
                          <span className="font-mono-tabular font-semibold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded">
                            {apt.patientCode}
                          </span>
                        )}
                      </div>
                      {apt.dob && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          NS: {formatDateOnly(apt.dob)} · {apt.gender}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top">
                      <div className="text-xs font-semibold text-slate-800">
                        {apt.department || mapSpecialtyToDepartment(apt.specialty)}
                      </div>
                      {apt.doctorName && apt.status !== 'completed' && (
                        <div className="text-[11px] font-medium text-sky-700 mt-0.5">
                          BS phụ trách: {apt.doctorName}
                        </div>
                      )}
                      {apt.specialty && apt.specialty !== apt.department && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{apt.specialty}</div>
                      )}
                      {apt.preferredDate && (
                        <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                          Ngày hẹn: {formatDateOnly(apt.preferredDate)}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top text-xs text-slate-600 space-y-1">
                      {apt.note ? (
                        <p className="line-clamp-2">{apt.note}</p>
                      ) : (
                        <span className="text-slate-400">Chưa ghi triệu chứng</span>
                      )}
                      {apt.receptionNote && (
                        <p className="text-[11px] text-sky-800 bg-sky-50 border border-sky-100 rounded px-2 py-1">
                          <strong>Tiếp nhận:</strong> {apt.receptionNote}
                        </p>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top whitespace-nowrap text-xs text-slate-500 font-mono-tabular">
                      <div>{formatDateTime(apt.createdAt)}</div>
                      {apt.receivedByName && (
                        <div className="text-[11px] text-slate-400 font-sans mt-0.5">
                          TN: {apt.receivedByName}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 text-xs font-semibold rounded border ${
                          STATUS_BADGE_CLASSES[apt.status]
                        }`}
                      >
                        {APPOINTMENT_STATUS_LABELS[apt.status]}
                      </span>
                      {apt.status === 'completed' && apt.doctorName && (
                        <div className="text-[11px] text-slate-500 mt-1">
                          BS: {apt.doctorName}
                          {apt.prescriptionCode ? ` · ${apt.prescriptionCode}` : ''}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {apt.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openProcessBookingModal(apt)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md transition-colors"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Tiếp nhận
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCancellingApt(apt);
                                setCancelReason('');
                              }}
                              className="p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md"
                              title="Hủy phiếu"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        {apt.status === 'checked_in' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleQuickForward(apt)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md transition-colors"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Chuyển Bác sĩ
                            </button>
                            <button
                              type="button"
                              onClick={() => openProcessBookingModal(apt)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
                            >
                              Sửa hồ sơ
                            </button>
                          </>
                        )}

                        {apt.status === 'sent_to_doctor' && (
                          <button
                            type="button"
                            onClick={() => openProcessBookingModal(apt)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
                          >
                            Cập nhật
                          </button>
                        )}
                      </div>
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

      {/* Patient Intake & Forward Modal */}
      {intakeOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-3xl w-full p-6 my-8 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {activeApt
                    ? `Tiếp nhận phiếu đặt lịch ${activeApt.ticketCode}`
                    : 'Tiếp nhận bệnh nhân mới đến khám trực tiếp'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kiểm tra/lập hồ sơ bệnh nhân chuẩn Thông tư 26/2025/TT-BYT, phân luồng chuyên khoa và chuyển sang Bác sĩ khám.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIntakeOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Matching Existing Patients Suggestion */}
            {matchingExistingPatients.length > 0 && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sky-900">
                    Tìm thấy hồ sơ bệnh nhân trùng SĐT / Họ tên trong hệ thống:
                  </span>
                  {linkedPatientId && (
                    <button
                      type="button"
                      onClick={() => {
                        setLinkedPatientId('');
                        setPatCode(generatePatientCode());
                      }}
                      className="text-[11px] font-semibold text-rose-600 hover:underline"
                    >
                      Tạo mã BN mới thay thế
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {matchingExistingPatients.map((p) => {
                    const isSelected = linkedPatientId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyExistingPatient(p)}
                        className={`text-left px-3 py-1.5 rounded-lg border text-xs transition-colors ${
                          isSelected
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-sky-400'
                        }`}
                      >
                        <span className="font-semibold">{p.fullName}</span>{' '}
                        <span className="font-mono-tabular opacity-80">({p.patientCode})</span>
                        {p.phone ? ` · ${p.phone}` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mã bệnh nhân <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={patCode}
                    onChange={(e) => setPatCode(e.target.value.toUpperCase())}
                    disabled={Boolean(linkedPatientId)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Họ và tên người bệnh <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={patName}
                    onChange={(e) => setPatName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={patPhone}
                    onChange={(e) => setPatPhone(e.target.value)}
                    placeholder="0912345678"
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày sinh <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={patDob}
                    onChange={(e) => setPatDob(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Giới tính <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={patGender}
                    onChange={(e) => setPatGender(e.target.value as PatientGender)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Nam">Nam</option>
                    <option value="Nữ">Nữ</option>
                    <option value="Khác">Khác</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số CCCD / ĐDCN
                  </label>
                  <input
                    type="text"
                    value={patIdNumber}
                    onChange={(e) => setPatIdNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mã số thẻ BHYT
                  </label>
                  <input
                    type="text"
                    value={patInsurance}
                    onChange={(e) => setPatInsurance(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cân nặng {isChildUnder72Months(patDob) && <span className="text-rose-600">*</span>}
                  </label>
                  <input
                    type="text"
                    value={patWeight}
                    onChange={(e) => setPatWeight(e.target.value)}
                    placeholder="VD: 58 kg"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Địa chỉ cư trú hiện tại <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={patAddress}
                    onChange={(e) => setPatAddress(e.target.value)}
                    placeholder="Thôn / Tổ dân phố, Xã/Phường, Hải Phòng"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Người đưa trẻ đến khám (&lt; 72 tháng){' '}
                    {isChildUnder72Months(patDob) && <span className="text-rose-600">*</span>}
                  </label>
                  <input
                    type="text"
                    value={patGuardian}
                    onChange={(e) => setPatGuardian(e.target.value)}
                    placeholder="Họ tên bố/mẹ hoặc người giám hộ"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Clinical Routing Section */}
              <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chuyển sang Khoa khám bệnh <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={routeDepartment}
                    onChange={(e) => {
                      const nextDept = e.target.value;
                      setRouteDepartment(nextDept);
                      if (
                        assignedDoctorId &&
                        !doctorDirectory.some(
                          (d) => d.uid === assignedDoctorId && d.department === nextDept
                        )
                      ) {
                        setAssignedDoctorId('');
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-sky-300 rounded-lg bg-sky-50/40 font-medium text-slate-900"
                  >
                    {CLINICAL_DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chỉ định Bác sĩ tại {routeDepartment} (tùy chọn)
                  </label>
                  <select
                    value={assignedDoctorId}
                    onChange={(e) => setAssignedDoctorId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    <option value="">
                      Tất cả bác sĩ thuộc {routeDepartment} (chuyển theo khoa)
                    </option>
                    {departmentDoctors.map((doc) => (
                      <option key={doc.uid} value={doc.uid}>
                        {doc.displayName}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {selectedAssignedDoctor
                      ? `Phiếu khám sẽ chỉ hiển thị trên tài khoản BS ${selectedAssignedDoctor.displayName} (${routeDepartment}).`
                      : `Phiếu khám sẽ chỉ hiển thị trên tài khoản các bác sĩ thuộc ${routeDepartment}.`}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ghi chú tiếp nhận / Dấu hiệu sinh tồn sơ bộ
                  </label>
                  <input
                    type="text"
                    value={receptionNote}
                    onChange={(e) => setReceptionNote(e.target.value)}
                    placeholder="VD: HA 120/80, nhiệt độ 37.5°C, ưu tiên phòng khám 2..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lý do khám / Triệu chứng ban đầu của người bệnh
                  </label>
                  <textarea
                    rows={2}
                    value={symptomNote}
                    onChange={(e) => setSymptomNote(e.target.value)}
                    placeholder="Triệu chứng người bệnh mô tả khi đặt lịch hoặc đến quầy..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIntakeOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={savingIntake}
                  onClick={() => handleSaveIntake(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 disabled:opacity-60 rounded-lg"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Lưu đã tiếp nhận
                </button>
                <button
                  type="button"
                  disabled={savingIntake}
                  onClick={() => handleSaveIntake(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
                >
                  <Send className="w-3.5 h-3.5" />
                  {savingIntake ? 'Đang xử lý...' : 'Tiếp nhận & Chuyển sang Bác sĩ'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Modal */}
      {cancellingApt && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                Hủy phiếu {cancellingApt.ticketCode}
              </h3>
              <button
                type="button"
                onClick={() => setCancellingApt(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmCancel} className="space-y-4">
              <p className="text-xs text-slate-600">
                Xác nhận hủy phiếu đặt lịch của người bệnh{' '}
                <strong className="text-slate-900">{cancellingApt.fullName}</strong> (SĐT:{' '}
                <span className="font-mono-tabular">{cancellingApt.phone}</span>)?
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lý do hủy phiếu <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="VD: Người bệnh gọi báo hủy lịch / không liên hệ được..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancellingApt(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={cancelling}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg"
                >
                  {cancelling ? 'Đang hủy...' : 'Xác nhận hủy phiếu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

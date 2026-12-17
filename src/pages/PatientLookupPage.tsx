import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Timestamp } from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSearch,
  HelpCircle,
  KeyRound,
  Loader,
  LogOut,
  Phone,
  Pill,
  Printer,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  UserRound,
  X,
  XCircle,
} from 'lucide-react';
import { PrescriptionPrintView } from '../components/PrescriptionPrintView';
import {
  isValidVNPhone,
  normalizeLookupCode,
  normalizePhoneVN,
} from '../services/patientLookupIndexSync';
import {
  getPatientPrescriptionBySession,
  lookupPatientPrescription,
  PatientLookupApiError,
  revokePatientLookupSession,
  type PatientLookupItem,
  type PatientLookupPrescription,
  type PatientLookupResult,
} from '../services/patientLookupService';
import type { Prescription, PrescriptionItem, PrescriptionStatus } from '../types';
import { formatDateOnly, formatDateTime } from '../utils/format';
import { PRESCRIPTION_TYPE_META } from '../utils/prescriptionClassification';
import { exportPrescriptionElementToPdf } from '../utils/prescriptionPdf';

const PATIENT_STATUS_META: Record<
  PrescriptionStatus,
  { label: string; textClass: string; dotClass: string; surfaceClass: string; icon: React.ReactNode }
> = {
  pending: {
    label: 'Chờ xử lý',
    textClass: 'text-amber-800',
    dotClass: 'bg-amber-500',
    surfaceClass: 'bg-amber-50 border-amber-200',
    icon: <Clock className="w-4 h-4 text-amber-600 shrink-0" />,
  },
  processing: {
    label: 'Đang tiếp nhận',
    textClass: 'text-sky-800',
    dotClass: 'bg-sky-600',
    surfaceClass: 'bg-sky-50 border-sky-200',
    icon: <Loader className="w-4 h-4 text-sky-600 shrink-0" />,
  },
  dispensed: {
    label: 'Đã cấp phát',
    textClass: 'text-teal-800',
    dotClass: 'bg-teal-600',
    surfaceClass: 'bg-teal-50 border-teal-200',
    icon: <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />,
  },
  cancelled: {
    label: 'Đã hủy',
    textClass: 'text-rose-800',
    dotClass: 'bg-rose-600',
    surfaceClass: 'bg-rose-50 border-rose-200',
    icon: <XCircle className="w-4 h-4 text-rose-600 shrink-0" />,
  },
};

function getFriendlyLookupError(err: unknown): string {
  if (err instanceof PatientLookupApiError && err.message) {
    return err.message;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Thông tin tra cứu không chính xác hoặc đơn thuốc không khả dụng. Vui lòng kiểm tra lại.';
}

function formatCountdown(secondsLeft: number): string {
  const clamped = Math.max(0, secondsLeft);
  const mm = String(Math.floor(clamped / 60)).padStart(2, '0');
  const ss = String(clamped % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function buildUsageInstructions(item: PatientLookupItem): string {
  const parts: string[] = [];
  if (item.route?.trim()) parts.push(`Đường dùng: ${item.route.trim()}`);
  if (item.timing?.trim()) parts.push(item.timing.trim());
  if (item.durationDays?.trim()) parts.push(`Thời gian: ${item.durationDays.trim()}`);
  return parts.length > 0 ? parts.join(' · ') : 'Theo chỉ dẫn của bác sĩ';
}

function toPrintablePrescription(p: PatientLookupPrescription, lookupCodeUsed: string): Prescription {
  const prescribedDate = p.prescribedAtIso ? new Date(p.prescribedAtIso) : new Date();
  const dispensedDate = p.dispensedAtIso ? new Date(p.dispensedAtIso) : undefined;
  const nowTs = Timestamp.now();

  return {
    id: p.id || p.code,
    code: p.code,
    lookupCode: lookupCodeUsed,
    prescriptionType: p.prescriptionType || 'C',
    facilityCode: p.facilityCode || '',
    facilityName: p.facilityName || 'Bệnh viện Đa khoa Quốc tế An Lão',
    facilityAddress:
      !p.facilityAddress || p.facilityAddress.includes('189 Hoàng Thiết Tâm')
        ? 'Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng'
        : p.facilityAddress,
    facilityPhone: p.facilityPhone || '0225 3825 888',
    patientCode: p.patientCode,
    patientName: p.patientName,
    patientIdNumber: p.patientIdNumber || '',
    patientDob: p.patientDob || '',
    patientWeight: p.patientWeight || '',
    patientGender:
      p.patientGender === 'Nam' || p.patientGender === 'Nữ' || p.patientGender === 'Khác'
        ? p.patientGender
        : 'Nam',
    patientInsuranceCode: p.patientInsuranceCode || '',
    patientAddress: p.patientAddress || '',
    patientPhone: p.contactPhone || '',
    guardianName: p.guardianName || '',
    diagnosis: p.diagnosis,
    doctorId: '',
    doctorCode: p.doctorCode || '',
    doctorName: p.doctorName,
    department: p.department,
    prescribedAt: Timestamp.fromDate(prescribedDate),
    status: p.status,
    itemCount: 0,
    totalQuantity: 0,
    notes: p.notes || '',
    dietAdvice: p.dietAdvice || '',
    lifestyleAdvice: p.lifestyleAdvice || '',
    followUpAdvice: p.followUpAdvice || '',
    purchaseDeadline: p.purchaseDeadline || '',
    contactPhone: p.contactPhone || p.facilityPhone || '',
    treatmentBatch: p.treatmentBatch || '',
    batchDateRange: p.batchDateRange || '',
    acceptedBy: '',
    acceptedByName: p.acceptedByName || '',
    dispensedBy: '',
    dispensedByName: p.dispensedByName || '',
    dispensedAt: dispensedDate ? Timestamp.fromDate(dispensedDate) : undefined,
    pharmacistNote: p.pharmacistNote || '',
    isDemo: false,
    createdAt: nowTs,
    updatedAt: nowTs,
  };
}

function toPrintableItems(items: PatientLookupItem[], prescriptionId: string): PrescriptionItem[] {
  const nowTs = Timestamp.now();
  return items.map((item, idx) => ({
    id: item.id || `item_${idx}`,
    prescriptionId,
    doctorId: '',
    medicineId: item.medicineId || '',
    medicineCode: item.medicineCode || '',
    medicineName: item.medicineName,
    concentration: item.concentration,
    unit: item.unit,
    dosage: item.dosage,
    frequency: item.frequency,
    route: item.route || '',
    timing: item.timing || '',
    durationDays: item.durationDays || '',
    quantity: item.quantity,
    dispensedQuantity: item.dispensedQuantity,
    note: item.note || '',
    isDemo: false,
    createdAt: nowTs,
    updatedAt: nowTs,
  }));
}

export const PatientLookupPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialCode = searchParams.get('code') || '';
  const [lookupCode, setLookupCode] = useState(initialCode);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [result, setResult] = useState<PatientLookupResult | null>(null);
  const [sessionSecondsLeft, setSessionSecondsLeft] = useState<number>(0);

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [showA4Modal, setShowA4Modal] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  const [logoError, setLogoError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const a4SheetRef = useRef<HTMLDivElement | null>(null);

  // Live countdown timer for verified lookup session
  useEffect(() => {
    if (!result?.expiresAtIso) {
      setSessionSecondsLeft(0);
      return;
    }

    const expiresMs = new Date(result.expiresAtIso).getTime();
    const updateTick = () => {
      const remaining = Math.floor((expiresMs - Date.now()) / 1000);
      if (remaining <= 0) {
        setSessionSecondsLeft(0);
        setResult(null);
        setShowA4Modal(false);
        setError(
          'Phiên tra cứu đã hết thời gian hiệu lực để bảo vệ thông tin y tế. Vui lòng tra cứu lại nếu cần xem tiếp.'
        );
      } else {
        setSessionSecondsLeft(remaining);
      }
    };

    updateTick();
    const timer = window.setInterval(updateTick, 1000);
    return () => window.clearInterval(timer);
  }, [result?.expiresAtIso]);

  const printableData = useMemo(() => {
    if (!result) return null;
    const rx = toPrintablePrescription(result.prescription, normalizeLookupCode(lookupCode));
    const items = toPrintableItems(result.items, rx.id);
    return { rx, items };
  }, [result, lookupCode]);

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const cleanCode = normalizeLookupCode(lookupCode);
    const cleanPhone = phoneNumber.trim();
    const normalizedPhone = normalizePhoneVN(cleanPhone);

    if (!cleanCode) {
      setError('Vui lòng nhập Mã tra cứu đơn thuốc.');
      return;
    }
    if (cleanCode.startsWith('BN-')) {
      setError(
        'Vui lòng nhập Mã tra cứu đơn thuốc (hoặc Mã đơn thuốc trên phiếu), không dùng Mã bệnh nhân (BN-...).'
      );
      return;
    }
    if (cleanCode.length < 6 || cleanCode.length > 40 || !/^[A-Z0-9-]+$/.test(cleanCode)) {
      setError('Mã tra cứu đơn thuốc không đúng định dạng (6–40 ký tự chữ, số hoặc dấu gạch ngang).');
      return;
    }
    if (!cleanPhone) {
      setError('Vui lòng nhập Số điện thoại đã đăng ký trong đơn thuốc.');
      return;
    }
    if (!isValidVNPhone(normalizedPhone)) {
      setError('Số điện thoại không hợp lệ. Vui lòng nhập số điện thoại Việt Nam gồm 10–11 chữ số.');
      return;
    }

    setLoading(true);
    try {
      const data = await lookupPatientPrescription({
        lookupCode: cleanCode,
        phoneNumber: normalizedPhone,
        website: honeypot,
      });
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(getFriendlyLookupError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshSession = async () => {
    if (!result?.sessionToken) return;
    setError(null);
    setRefreshing(true);
    try {
      const fresh = await getPatientPrescriptionBySession(result.sessionToken);
      setResult((prev) => ({
        ...fresh,
        sessionToken: prev?.sessionToken,
        expiresAtIso: fresh.expiresAtIso || prev?.expiresAtIso,
      }));
      setInfoMessage('Đã cập nhật trạng thái đơn thuốc mới nhất từ hệ thống.');
    } catch (err) {
      setError(getFriendlyLookupError(err));
    } finally {
      setRefreshing(false);
    }
  };

  const handleEndSession = async () => {
    const token = result?.sessionToken;
    setResult(null);
    setShowA4Modal(false);
    setError(null);
    setInfoMessage(null);
    if (token) {
      await revokePatientLookupSession(token);
    }
  };

  const handlePrintPrescription = () => {
    window.print();
  };

  const handleExportPdf = async () => {
    if (!a4SheetRef.current || !result) return;
    setExportingPdf(true);
    setError(null);
    try {
      await exportPrescriptionElementToPdf(a4SheetRef.current, result.prescription.code);
    } catch {
      setError(
        'Không thể tạo tệp PDF lúc này. Bạn có thể sử dụng chức năng In đơn thuốc và chọn Lưu dưới dạng PDF.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const statusMeta = result ? PATIENT_STATUS_META[result.prescription.status] : null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50/70 via-white to-slate-50 flex flex-col">
      {/* Top Hospital Header (hidden when printing A4 prescription) */}
      <header className="no-print bg-white/95 backdrop-blur-sm border-b border-sky-100 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 min-w-0 group">
            {!logoError ? (
              <img
                src="/assets/aistudio/759253931_122100941169407927_8151425816160383474_n_c454896d.jpg"
                alt="Logo Bệnh viện Đa khoa Quốc tế An Lão"
                onError={() => setLogoError(true)}
                className="w-10 h-10 rounded-full border border-sky-200 p-0.5 object-contain shrink-0 bg-white"
              />
            ) : (
              <div className="w-10 h-10 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
                <Stethoscope className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 group-hover:text-sky-700 transition-colors truncate">
                AN LAO HOSPITAL
              </p>
              <p className="text-xs font-medium text-sky-700 truncate">
                Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng · Cổng tra cứu Bệnh nhân
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-sky-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Trang chủ
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-sky-700 bg-slate-100 hover:bg-sky-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Đăng nhập nhân sự</span>
              <span className="sm:hidden">Nhân sự</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="no-print flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
        {/* Hero / Lookup Form Card */}
        <section className="bg-white border border-sky-100 rounded-2xl shadow-sm overflow-hidden">
          <div className="bg-gradient-to-r from-sky-700 to-blue-600 px-6 sm:px-8 py-6 text-white">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <FileSearch className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                    TRA CỨU ĐƠN THUỐC
                  </h1>
                  <p className="text-xs sm:text-sm text-sky-100 mt-1">
                    Nhập Mã tra cứu đơn thuốc và Số điện thoại đã đăng ký trong đơn thuốc để kiểm tra thông tin, trạng thái cấp phát và hướng dẫn sử dụng.
                  </p>
                </div>
              </div>

              {!result && (
                <button
                  type="button"
                  onClick={() => setShowGuide((v) => !v)}
                  className="inline-flex items-center gap-1.5 self-start sm:self-center px-3 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white transition-colors shrink-0"
                >
                  <HelpCircle className="w-4 h-4" />
                  {showGuide ? 'Ẩn hướng dẫn' : 'Cách lấy mã tra cứu'}
                </button>
              )}
            </div>
          </div>

          {!result && (
            <div className="p-6 sm:p-8 space-y-5">
              <form onSubmit={handleLookupSubmit} className="space-y-5">
                {/* Hidden anti-automation honeypot */}
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="patient-lookup-website">Website</label>
                  <input
                    id="patient-lookup-website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="patient-lookup-code"
                      className="block text-sm font-semibold text-slate-800 mb-2"
                    >
                      Mã tra cứu đơn thuốc
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-sky-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="patient-lookup-code"
                        type="text"
                        required
                        autoComplete="off"
                        value={lookupCode}
                        onChange={(e) => setLookupCode(e.target.value)}
                        placeholder="VD: AB12CD34 hoặc 00000-XXXXXXX-C"
                        className="w-full pl-10 pr-4 py-3 text-sm sm:text-base font-mono-tabular uppercase border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/25 focus:border-sky-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="patient-registered-phone"
                      className="block text-sm font-semibold text-slate-800 mb-2"
                    >
                      Số điện thoại đăng ký trong đơn thuốc
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-sky-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="patient-registered-phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        placeholder="VD: 09xx xxx xxx"
                        className="w-full pl-10 pr-4 py-3 text-sm sm:text-base font-mono-tabular border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/25 focus:border-sky-600"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>
                      Hệ thống chỉ hiển thị đơn thuốc khi cả Mã tra cứu và Số điện thoại trùng khớp chính xác.
                    </span>
                  </p>
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-7 py-3 text-sm font-bold tracking-wide text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-2 shrink-0"
                  >
                    <FileSearch className="w-4 h-4" />
                    {loading ? 'ĐANG TRA CỨU...' : 'TRA CỨU'}
                  </button>
                </div>
              </form>

              {error && (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-900 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Security limitation notice (basic 2-factor verification without OTP) */}
              <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p>
                  <strong>Lưu ý bảo mật:</strong> Tra cứu bằng Mã tra cứu kết hợp Số điện thoại là cơ chế xác minh cơ bản, không tương đương xác thực SMS OTP. Vui lòng giữ bí mật mã tra cứu trên đơn thuốc giấy và bấm <strong>Thoát phiên</strong> sau khi xem xong trên thiết bị dùng chung.
                </p>
              </div>

              {/* Guide Card */}
              {showGuide && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 sm:p-5 space-y-2.5">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-sky-600 shrink-0" />
                    Hướng dẫn lấy mã tra cứu đơn thuốc
                  </h2>
                  <ul className="text-xs sm:text-sm text-slate-600 space-y-1.5 list-disc pl-5">
                    <li>
                      Xem góc trên bên phải của <strong>Đơn thuốc giấy</strong> hoặc <strong>Phiếu khám bệnh</strong>: nhập mục <strong>Mã tra cứu BN</strong> (8 ký tự) hoặc <strong>Mã đơn thuốc</strong> (14 ký tự, dạng <span className="font-mono-tabular">xxxxx-xxxxxxx-C</span>) — không sử dụng Mã bệnh nhân (<span className="font-mono-tabular">BN-...</span>).
                    </li>
                    <li>
                      Nhập đúng <strong>Số điện thoại đã đăng ký</strong> khi khám bệnh (chấp nhận định dạng <span className="font-mono-tabular">09xxxxxxxx</span> hoặc <span className="font-mono-tabular">+849xxxxxxxx</span>).
                    </li>
                    <li>
                      Nếu quên mã tra cứu hoặc cần cập nhật số điện thoại, vui lòng liên hệ quầy Tiếp đón hoặc Khoa Dược Bệnh viện Đa khoa Quốc tế An Lão để được hỗ trợ.
                    </li>
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        {/* VERIFIED PRESCRIPTION RESULT */}
        {result && statusMeta && (
          <div className="space-y-6">
            {/* Active Session & Quick Action Toolbar */}
            <div className="bg-white border border-sky-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Tra cứu đơn thuốc thành công
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Phiên xem tự đóng sau:{' '}
                    <span className="font-mono-tabular font-bold text-sky-700">
                      {formatCountdown(sessionSecondsLeft)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowA4Modal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors"
                >
                  <Eye className="w-4 h-4" />
                  Xem đơn thuốc
                </button>
                <button
                  type="button"
                  onClick={handlePrintPrescription}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  In đơn thuốc
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <Download className="w-4 h-4" />
                  {exportingPdf ? 'Đang xuất PDF...' : 'Lưu PDF'}
                </button>
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={handleRefreshSession}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
                <button
                  type="button"
                  onClick={handleEndSession}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Thoát phiên
                </button>
              </div>
            </div>

            {infoMessage && (
              <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs sm:text-sm text-sky-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sky-700 shrink-0" />
                <span>{infoMessage}</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-900 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* 1. Patient Info & 2. Prescription Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Patient Information Card */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                  <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                    <UserRound className="w-4 h-4" />
                  </div>
                  <h2 className="text-base font-bold text-slate-900">Thông tin bệnh nhân</h2>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Họ tên bệnh nhân</dt>
                    <dd className="font-bold text-slate-900 text-base mt-0.5">
                      {result.prescription.patientName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Mã bệnh nhân</dt>
                    <dd className="font-mono-tabular font-semibold text-slate-800 mt-0.5">
                      {result.prescription.patientCode || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Ngày sinh</dt>
                    <dd className="font-mono-tabular font-medium text-slate-800 mt-0.5">
                      {result.prescription.patientDob
                        ? formatDateOnly(result.prescription.patientDob)
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Giới tính</dt>
                    <dd className="font-medium text-slate-800 mt-0.5">
                      {result.prescription.patientGender || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Khoa khám bệnh</dt>
                    <dd className="font-medium text-slate-800 mt-0.5">
                      {result.prescription.department || '—'}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Prescription Info Card */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                      <Stethoscope className="w-4 h-4" />
                    </div>
                    <h2 className="text-base font-bold text-slate-900">Thông tin đơn thuốc</h2>
                  </div>

                  {/* Color-coded Prescription Status */}
                  <div
                    className={`inline-flex items-center gap-2 px-3 py-1 rounded-md border text-xs font-bold ${statusMeta.surfaceClass} ${statusMeta.textClass}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${statusMeta.dotClass}`} />
                    {statusMeta.icon}
                    <span>{statusMeta.label}</span>
                  </div>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Mã đơn thuốc</dt>
                    <dd className="flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="font-mono-tabular font-bold text-sky-800">
                        {result.prescription.code}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                          PRESCRIPTION_TYPE_META[result.prescription.prescriptionType || 'C'].badgeClass
                        }`}
                      >
                        {PRESCRIPTION_TYPE_META[result.prescription.prescriptionType || 'C'].shortLabel}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Ngày kê đơn</dt>
                    <dd className="font-mono-tabular font-medium text-slate-800 mt-0.5">
                      {result.prescription.prescribedAtIso
                        ? formatDateTime(new Date(result.prescription.prescribedAtIso))
                        : '—'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Bác sĩ kê đơn</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">
                      {result.prescription.doctorName || '—'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Chẩn đoán</dt>
                    <dd className="font-medium text-slate-900 mt-0.5 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                      {result.prescription.diagnosis || '—'}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>

            {/* 3. Prescribed Medicines Table */}
            <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-5 sm:px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Pill className="w-5 h-5 text-sky-600 shrink-0" />
                  <h2 className="text-base font-bold text-slate-900">
                    Danh sách thuốc trong đơn ({result.items.length})
                  </h2>
                </div>
                {result.prescription.dispensedAtIso && (
                  <span className="text-xs font-medium text-teal-700 font-mono-tabular">
                    Cấp phát lúc: {formatDateTime(new Date(result.prescription.dispensedAtIso))}
                  </span>
                )}
              </div>

              {/* Desktop / Tablet Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-sky-50/70 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-bold w-10 text-center">STT</th>
                      <th className="px-4 py-3 font-bold">Tên thuốc &amp; Mã thuốc</th>
                      <th className="px-4 py-3 font-bold">Hàm lượng</th>
                      <th className="px-4 py-3 font-bold">Đơn vị</th>
                      <th className="px-4 py-3 font-bold">Liều dùng</th>
                      <th className="px-4 py-3 font-bold">Tần suất sử dụng</th>
                      <th className="px-4 py-3 font-bold text-right">Số lượng kê</th>
                      <th className="px-4 py-3 font-bold">Hướng dẫn sử dụng &amp; Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.items.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                          Không có dữ liệu thuốc trong đơn.
                        </td>
                      </tr>
                    ) : (
                      result.items.map((item, idx) => (
                        <tr key={item.id || `${item.medicineName}-${idx}`} className="hover:bg-sky-50/30">
                          <td className="px-4 py-3.5 text-center font-mono-tabular text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-bold text-slate-900 text-sm">{item.medicineName}</p>
                            <p className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                              Mã: {item.medicineCode || '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-slate-700 font-medium">
                            {item.concentration || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">{item.unit || '—'}</td>
                          <td className="px-4 py-3.5 text-slate-800 font-medium">
                            {item.dosage || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">{item.frequency || '—'}</td>
                          <td className="px-4 py-3.5 text-right font-mono-tabular font-bold text-sky-800 whitespace-nowrap">
                            {item.quantity} {item.unit}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700 space-y-1">
                            <p>{buildUsageInstructions(item)}</p>
                            {item.note?.trim() && (
                              <p className="text-slate-500 italic">Ghi chú: {item.note.trim()}</p>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-slate-200">
                {result.items.length === 0 ? (
                  <p className="p-6 text-center text-sm text-slate-500">
                    Không có dữ liệu thuốc trong đơn.
                  </p>
                ) : (
                  result.items.map((item, idx) => (
                    <div key={item.id || `m-${idx}`} className="p-4 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900 text-sm">
                            {idx + 1}. {item.medicineName}
                          </p>
                          <p className="font-mono-tabular text-slate-500 mt-0.5">
                            Mã: {item.medicineCode || '—'} · Hàm lượng: {item.concentration || '—'}
                          </p>
                        </div>
                        <span className="font-mono-tabular font-bold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-1 rounded shrink-0">
                          {item.quantity} {item.unit}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-slate-700 pt-1">
                        <p>
                          <span className="text-slate-500">Liều dùng: </span>
                          <strong>{item.dosage || '—'}</strong>
                        </p>
                        <p>
                          <span className="text-slate-500">Tần suất: </span>
                          <strong>{item.frequency || '—'}</strong>
                        </p>
                      </div>
                      <p className="text-slate-700">
                        <span className="text-slate-500">Hướng dẫn: </span>
                        {buildUsageInstructions(item)}
                      </p>
                      {item.note?.trim() && (
                        <p className="text-slate-500 italic">Ghi chú: {item.note.trim()}</p>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Doctor & Pharmacist Advice Footer */}
              {(result.prescription.dietAdvice ||
                result.prescription.lifestyleAdvice ||
                result.prescription.followUpAdvice ||
                result.prescription.purchaseDeadline ||
                result.prescription.notes ||
                result.prescription.pharmacistNote) && (
                <div className="px-5 sm:px-6 py-4 bg-sky-50/50 border-t border-slate-200 space-y-1.5 text-xs sm:text-sm text-slate-700">
                  <p className="font-bold text-slate-900">Lời dặn &amp; Lưu ý sử dụng thuốc</p>
                  {result.prescription.dietAdvice && (
                    <p>
                      <span className="font-semibold">Chế độ dinh dưỡng: </span>
                      {result.prescription.dietAdvice}
                    </p>
                  )}
                  {result.prescription.lifestyleAdvice && (
                    <p>
                      <span className="font-semibold">Chế độ sinh hoạt: </span>
                      {result.prescription.lifestyleAdvice}
                    </p>
                  )}
                  {result.prescription.followUpAdvice && (
                    <p>
                      <span className="font-semibold">Lịch hẹn tái khám: </span>
                      {result.prescription.followUpAdvice}
                    </p>
                  )}
                  {result.prescription.purchaseDeadline && (
                    <p>
                      <span className="font-semibold">Thời hạn mua thuốc: </span>
                      {result.prescription.purchaseDeadline}
                    </p>
                  )}
                  {result.prescription.notes && (
                    <p>
                      <span className="font-semibold">Lời dặn bác sĩ: </span>
                      {result.prescription.notes}
                    </p>
                  )}
                  {result.prescription.pharmacistNote && (
                    <p className="text-teal-900">
                      <span className="font-semibold">Ghi chú Khoa Dược: </span>
                      {result.prescription.pharmacistNote}
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Official A4 Prescription View (Phụ lục I – Thông tư 26/2025/TT-BYT).
          Kept mounted when verified so both one-click PDF export and window.print() work cleanly. */}
      {result && printableData && (
        <div
          className={
            showA4Modal
              ? 'fixed inset-0 z-50 bg-slate-900/65 overflow-y-auto p-3 sm:p-6 print:static print:inset-auto print:bg-transparent print:p-0 print:overflow-visible'
              : 'fixed left-[-99999px] top-0 pointer-events-none print:static print:left-0 print:pointer-events-auto'
          }
          aria-hidden={!showA4Modal}
        >
          {showA4Modal && (
            <div className="no-print max-w-[210mm] mx-auto mb-3 bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {PRESCRIPTION_TYPE_META[printableData.rx.prescriptionType || 'C'].officialHeader} –{' '}
                  {PRESCRIPTION_TYPE_META[printableData.rx.prescriptionType || 'C'].appendixLabel}
                </p>
                <p className="text-xs text-slate-500 font-mono-tabular">
                  Mã đơn: {printableData.rx.code}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintPrescription}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  In đơn thuốc
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingPdf ? 'Đang tạo PDF...' : 'Lưu PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowA4Modal(false)}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  Đóng
                </button>
              </div>
            </div>
          )}

          <PrescriptionPrintView
            ref={a4SheetRef}
            prescription={printableData.rx}
            items={printableData.items}
          />
        </div>
      )}
    </div>
  );
};

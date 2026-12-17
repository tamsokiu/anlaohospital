import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  ClipboardCheck,
  Copy,
  Edit3,
  ExternalLink,
  FileDown,
  KeyRound,
  Printer,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import {
  PrescriptionPrintView,
  type PrescriptionPaperSize,
} from '../components/PrescriptionPrintView';
import { PrescriptionStatusText } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  getRegisteredLookupPhones,
  syncPrescriptionLookupIndex,
} from '../services/patientLookupIndexSync';
import { cancelPrescription, getPrescriptionWithItems } from '../services/prescriptionService';
import type { Prescription, PrescriptionItem } from '../types';
import { formatDateTime } from '../utils/format';
import { PRESCRIPTION_TYPE_META } from '../utils/prescriptionClassification';
import { exportPrescriptionElementToPdf } from '../utils/prescriptionPdf';

export const PrescriptionDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile, effectiveRole } = useAuth();
  const { confirm } = useConfirm();
  const toast = useToast();

  const sheetRef = useRef<HTMLDivElement>(null);
  const autoPdfTriggeredRef = useRef(false);
  const [prescription, setPrescription] = useState<Prescription | null>(null);
  const [items, setItems] = useState<PrescriptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [syncingLookup, setSyncingLookup] = useState(false);
  const [copiedField, setCopiedField] = useState<'lookup' | 'code' | null>(null);
  const [paperSize, setPaperSize] = useState<PrescriptionPaperSize>(
    searchParams.get('size') === 'a5' ? 'a5' : 'a4'
  );

  const canSyncLookup =
    effectiveRole === 'admin' || effectiveRole === 'doctor' || effectiveRole === 'pharmacist';

  const loadData = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await getPrescriptionWithItems(id);
      if (!res) {
        toast.error('Không tìm thấy đơn thuốc');
        navigate('/prescriptions');
        return;
      }
      setPrescription(res.prescription);
      setItems(res.items);

      // Keep patientLookupIndex mirror up-to-date when staff inspect a prescription
      if (canSyncLookup) {
        void syncPrescriptionLookupIndex(res.prescription, res.items);
      }
    } catch (err) {
      toast.error('Lỗi tải chi tiết đơn thuốc', extractFriendlyFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    autoPdfTriggeredRef.current = false;
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleCopyText = async (value: string, field: 'lookup' | 'code') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField((cur) => (cur === field ? null : cur)), 1800);
    } catch {
      toast.info('Mã tra cứu', value);
    }
  };

  const handleManualSyncLookup = async () => {
    if (!prescription) return;
    setSyncingLookup(true);
    try {
      const result = await syncPrescriptionLookupIndex(prescription, items);
      if (result.synced) {
        toast.success(
          'Đã đồng bộ dữ liệu tra cứu bệnh nhân',
          `Đơn ${prescription.code} đã sẵn sàng tra cứu trên cổng Bệnh nhân.`
        );
      } else {
        toast.warning(
          'Chưa thể đồng bộ tra cứu',
          result.error || 'Vui lòng kiểm tra lại số điện thoại đăng ký trong đơn thuốc.'
        );
      }
    } finally {
      setSyncingLookup(false);
    }
  };

  const handleExportPdf = useCallback(async () => {
    if (!sheetRef.current || !prescription) return;
    setExportingPdf(true);
    try {
      await exportPrescriptionElementToPdf(sheetRef.current, prescription.code, {
        paperSize,
      });
      const suffix = paperSize === 'a5' ? '_A5' : '';
      toast.success(
        'Xuất file PDF thành công',
        `Đã tải xuống Don_Thuoc_${prescription.code}${suffix}.pdf`
      );
    } catch (err) {
      toast.error(
        'Không thể xuất file PDF',
        err instanceof Error
          ? err.message
          : 'Vui lòng thử lại hoặc sử dụng chức năng In đơn thuốc.'
      );
    } finally {
      setExportingPdf(false);
    }
  }, [paperSize, prescription, toast]);

  useEffect(() => {
    if (!loading && prescription && searchParams.get('print') === '1') {
      const timer = window.setTimeout(() => window.print(), 300);
      return () => window.clearTimeout(timer);
    }
  }, [loading, prescription, searchParams]);

  useEffect(() => {
    if (
      !loading &&
      prescription &&
      searchParams.get('pdf') === '1' &&
      !autoPdfTriggeredRef.current
    ) {
      autoPdfTriggeredRef.current = true;
      const timer = window.setTimeout(() => {
        void handleExportPdf().finally(() => {
          const next = new URLSearchParams(searchParams);
          next.delete('pdf');
          setSearchParams(next, { replace: true });
        });
      }, 350);
      return () => window.clearTimeout(timer);
    }
  }, [loading, prescription, searchParams, setSearchParams, handleExportPdf]);

  if (loading || !prescription) {
    return <LoadingSpinner label="Đang tải chi tiết đơn thuốc..." />;
  }

  const canEdit =
    prescription.status === 'pending' &&
    prescription.doctorId === profile?.uid &&
    (effectiveRole === 'doctor' || effectiveRole === 'admin');

  const canDispense =
    (prescription.status === 'pending' || prescription.status === 'processing') &&
    (effectiveRole === 'pharmacist' || effectiveRole === 'admin');

  const canCancel =
    (prescription.status === 'pending' || prescription.status === 'processing') &&
    ((effectiveRole === 'doctor' &&
      prescription.doctorId === profile?.uid &&
      prescription.status === 'pending') ||
      effectiveRole === 'pharmacist' ||
      effectiveRole === 'admin');

  const handleCancel = async () => {
    if (!profile) return;
    const ok = await confirm({
      title: 'Xác nhận hủy đơn thuốc',
      message: `Bạn có chắc chắn muốn hủy đơn thuốc ${prescription.code} của bệnh nhân ${prescription.patientName}? Thao tác này không thể hoàn tác.`,
      confirmLabel: 'Xác nhận hủy đơn',
      tone: 'danger',
    });
    if (!ok) return;

    setCancelling(true);
    try {
      await cancelPrescription(profile, prescription, 'Hủy đơn theo xác nhận nghiệp vụ');
      toast.success('Đã hủy đơn thuốc', prescription.code);
      await loadData();
    } catch (err) {
      const msg = extractFriendlyFirebaseError(err);
      toast.error('Không thể hủy đơn thuốc', msg);
      if (msg.includes('đã cấp phát') || msg.includes('đã bị hủy')) {
        await loadData().catch(() => {});
      }
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Action Toolbar (Hidden when printing) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/prescriptions')}
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            aria-label="Quay lại danh sách"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold text-slate-900 font-mono-tabular">
                {prescription.code}
              </h1>
              <span
                className={`text-xs font-bold px-2 py-0.5 rounded border ${
                  PRESCRIPTION_TYPE_META[prescription.prescriptionType || 'C'].badgeClass
                }`}
              >
                {PRESCRIPTION_TYPE_META[prescription.prescriptionType || 'C'].shortLabel}
              </span>
              <PrescriptionStatusText status={prescription.status} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {PRESCRIPTION_TYPE_META[prescription.prescriptionType || 'C'].appendixLabel} · Tạo lúc{' '}
              {formatDateTime(prescription.createdAt)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <Link
              to={`/prescriptions/create?edit=${prescription.id}`}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 whitespace-nowrap"
            >
              <Edit3 className="w-4 h-4" />
              Chỉnh sửa đơn
            </Link>
          )}
          {canDispense && (
            <Link
              to={`/dispensing?rx=${prescription.id}`}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg whitespace-nowrap"
            >
              <ClipboardCheck className="w-4 h-4" />
              Tiếp nhận & Cấp phát
            </Link>
          )}
          {canCancel && (
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap"
            >
              <XCircle className="w-4 h-4" />
              Hủy đơn
            </button>
          )}

          {/* Paper Size Switcher (A4 / A5) */}
          <div
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
            role="group"
            aria-label="Chọn khổ giấy đơn thuốc"
          >
            <button
              type="button"
              onClick={() => setPaperSize('a4')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                paperSize === 'a4'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Khổ A4
            </button>
            <button
              type="button"
              onClick={() => setPaperSize('a5')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                paperSize === 'a5'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Khổ A5
            </button>
          </div>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg disabled:opacity-50 whitespace-nowrap transition-colors"
          >
            <FileDown className="w-4 h-4" />
            {exportingPdf
              ? 'Đang tạo PDF...'
              : `Xuất PDF (${paperSize.toUpperCase()})`}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            In đơn thuốc
          </button>
        </div>
      </div>

      {/* Patient Lookup Info Bar (Screen Only) */}
      {(() => {
        const registeredPhones = getRegisteredLookupPhones({
          patientPhone: prescription.patientPhone,
          contactPhone: prescription.contactPhone,
        });
        const lookupDisplayCode = prescription.lookupCode || prescription.code;
        return (
          <div className="bg-sky-50/70 border border-sky-200 rounded-xl px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0 mt-0.5">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="text-xs text-slate-700 space-y-1 min-w-0">
                <p className="font-bold text-slate-900">Thông tin tra cứu dành cho bệnh nhân</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {prescription.lookupCode && (
                    <span className="inline-flex items-center gap-1.5">
                      Mã tra cứu BN:{' '}
                      <strong className="font-mono-tabular text-sky-800">
                        {prescription.lookupCode}
                      </strong>
                      <button
                        type="button"
                        onClick={() => handleCopyText(prescription.lookupCode, 'lookup')}
                        className="text-sky-700 hover:text-sky-900 p-0.5"
                        title="Sao chép mã tra cứu"
                      >
                        {copiedField === 'lookup' ? (
                          <Check className="w-3.5 h-3.5 text-teal-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    Mã đơn thuốc:{' '}
                    <strong className="font-mono-tabular text-slate-900">
                      {prescription.code}
                    </strong>
                    <button
                      type="button"
                      onClick={() => handleCopyText(prescription.code, 'code')}
                      className="text-slate-600 hover:text-slate-900 p-0.5"
                      title="Sao chép mã đơn thuốc"
                    >
                      {copiedField === 'code' ? (
                        <Check className="w-3.5 h-3.5 text-teal-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </span>
                  <span>
                    SĐT tra cứu:{' '}
                    {registeredPhones.length > 0 ? (
                      <strong className="font-mono-tabular text-slate-900">
                        {registeredPhones.join(' / ')}
                      </strong>
                    ) : (
                      <strong className="text-amber-700">
                        Chưa có SĐT hợp lệ (cần cập nhật SĐT 10–11 số để tra cứu)
                      </strong>
                    )}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canSyncLookup && (
                <button
                  type="button"
                  disabled={syncingLookup}
                  onClick={handleManualSyncLookup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-white hover:bg-sky-100 border border-sky-200 rounded-lg disabled:opacity-60 whitespace-nowrap transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingLookup ? 'animate-spin' : ''}`} />
                  {syncingLookup ? 'Đang đồng bộ...' : 'Đồng bộ tra cứu'}
                </button>
              )}
              <Link
                to={`/tra-cuu-don-thuoc?code=${encodeURIComponent(lookupDisplayCode)}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg whitespace-nowrap transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Mở cổng tra cứu
              </Link>
            </div>
          </div>
        );
      })()}

      {/* Printable & PDF Official TT 26/2025/TT-BYT Sheet */}
      <PrescriptionPrintView
        ref={sheetRef}
        prescription={prescription}
        items={items}
        paperSize={paperSize}
      />

      {/* Processing Timeline (Screen Only) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 no-print">
        <h3 className="text-sm font-bold text-slate-900 mb-4">Tiến trình xử lý đơn thuốc</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
            <p className="font-semibold text-slate-800">1. Kê đơn bác sĩ</p>
            <p className="text-slate-600 mt-1">{prescription.doctorName}</p>
            <p className="font-mono-tabular text-slate-500 mt-0.5">
              {formatDateTime(prescription.prescribedAt)}
            </p>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
            <p className="font-semibold text-slate-800">2. Tiếp nhận Khoa Dược</p>
            <p className="text-slate-600 mt-1">
              {prescription.acceptedByName || 'Chưa tiếp nhận'}
            </p>
            <p className="font-mono-tabular text-slate-500 mt-0.5">
              {prescription.acceptedAt ? formatDateTime(prescription.acceptedAt) : '—'}
            </p>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
            <p className="font-semibold text-slate-800">3. Hoàn tất cấp phát</p>
            <p className="text-slate-600 mt-1">
              {prescription.dispensedByName || 'Chưa cấp phát'}
            </p>
            <p className="font-mono-tabular text-slate-500 mt-0.5">
              {prescription.dispensedAt ? formatDateTime(prescription.dispensedAt) : '—'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

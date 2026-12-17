import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, Eye, PackageCheck, Search } from 'lucide-react';
import { DataTablePagination } from '../components/DataTablePagination';
import { EmptyState } from '../components/EmptyState';
import { LoadingSpinner, TableSkeleton } from '../components/LoadingSpinner';
import { PrescriptionStatusText } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { useHospitalData } from '../hooks/useHospitalData';
import {
  acceptPrescription,
  dispensePrescriptionTransaction,
  getPrescriptionWithItems,
} from '../services/prescriptionService';
import type { Prescription, PrescriptionItem } from '../types';
import { formatDateTime } from '../utils/format';
import { PRESCRIPTION_TYPE_META } from '../utils/prescriptionClassification';

export const DispensingManagementPage: React.FC = () => {
  const { profile } = useAuth();
  const { prescriptions, medicines, loading } = useHospitalData();
  const { confirm } = useConfirm();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<'pending' | 'processing' | 'dispensed'>('pending');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [selectedRx, setSelectedRx] = useState<Prescription | null>(null);
  const [selectedItems, setSelectedItems] = useState<PrescriptionItem[]>([]);
  const [actualQuantities, setActualQuantities] = useState<Record<string, number>>({});
  const [pharmacistNote, setPharmacistNote] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const activePanelRequestRef = useRef(0);

  const medById = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);

  const openPrescriptionPanel = async (rxId: string) => {
    const requestSeq = ++activePanelRequestRef.current;
    setDetailLoading(true);
    try {
      const res = await getPrescriptionWithItems(rxId);
      if (requestSeq !== activePanelRequestRef.current) return;
      if (!res) {
        toast.error('Không tìm thấy đơn thuốc.');
        return;
      }
      setSelectedRx(res.prescription);
      setSelectedItems(res.items);
      const qtyInit: Record<string, number> = {};
      res.items.forEach((it) => {
        qtyInit[it.id] =
          res.prescription.status === 'dispensed' ? it.dispensedQuantity : it.quantity;
      });
      setActualQuantities(qtyInit);
      setPharmacistNote(res.prescription.pharmacistNote || '');

      if (res.prescription.status === 'pending' || res.prescription.status === 'processing' || res.prescription.status === 'dispensed') {
        setTab(res.prescription.status);
      }
    } catch (err) {
      if (requestSeq === activePanelRequestRef.current) {
        toast.error('Lỗi tải chi tiết đơn thuốc', extractFriendlyFirebaseError(err));
      }
    } finally {
      if (requestSeq === activePanelRequestRef.current) {
        setDetailLoading(false);
      }
    }
  };

  const rxParam = searchParams.get('rx');
  useEffect(() => {
    if (rxParam) {
      openPrescriptionPanel(rxParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rxParam]);

  const counts = useMemo(() => {
    return {
      pending: prescriptions.filter((p) => p.status === 'pending').length,
      processing: prescriptions.filter((p) => p.status === 'processing').length,
      dispensed: prescriptions.filter((p) => p.status === 'dispensed').length,
    };
  }, [prescriptions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prescriptions.filter((p) => {
      if (p.status !== tab) return false;
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.patientName.toLowerCase().includes(q)
      );
    });
  }, [prescriptions, tab, search]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const handleAccept = async (rx: Prescription) => {
    if (!profile) return;
    const ok = await confirm({
      title: 'Xác nhận tiếp nhận đơn thuốc',
      message: `Tiếp nhận đơn ${rx.code} của bệnh nhân ${rx.patientName} vào quy trình chuẩn bị thuốc?`,
      confirmLabel: 'Tiếp nhận đơn',
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      await acceptPrescription(profile, rx);
      toast.success('Đã tiếp nhận đơn thuốc', rx.code);
      setTab('processing');
      await openPrescriptionPanel(rx.id);
    } catch (err) {
      const msg = extractFriendlyFirebaseError(err);
      toast.error('Tiếp nhận thất bại', msg);
      if (
        msg.includes('đã được tiếp nhận') ||
        msg.includes('đã được cấp phát') ||
        msg.includes('đã bị hủy')
      ) {
        try {
          await openPrescriptionPanel(rx.id);
        } catch {
          // ignore secondary refresh error
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteDispense = async () => {
    if (!profile || !selectedRx) return;

    if (selectedRx.status === 'dispensed') {
      toast.error('Đơn thuốc đã được cấp phát trước đó.');
      return;
    }
    if (selectedRx.status === 'cancelled') {
      toast.error('Đơn thuốc đã bị hủy, không thể cấp phát.');
      return;
    }
    if (selectedItems.length === 0) {
      toast.error('Đơn thuốc không có dòng thuốc nào để cấp phát.');
      return;
    }

    for (const item of selectedItems) {
      const actual = actualQuantities[item.id] ?? 0;
      const med = medById.get(item.medicineId);
      if (!Number.isInteger(actual) || actual < 0) {
        toast.error('Số lượng không hợp lệ', `Thuốc ${item.medicineName}: số lượng cấp phải là số nguyên >= 0.`);
        return;
      }
      if (actual > item.quantity) {
        toast.error(
          'Vượt quá số lượng kê đơn',
          `Thuốc ${item.medicineName}: không thể cấp (${actual}) nhiều hơn bác sĩ kê (${item.quantity}).`
        );
        return;
      }
      if (!med) {
        toast.error(
          'Không tìm thấy thuốc trong kho',
          `Thuốc ${item.medicineName} (${item.medicineCode}) không còn tồn tại trong danh mục kho.`
        );
        return;
      }
      if (actual > med.stockQuantity) {
        toast.error(
          'Không đủ tồn kho',
          `Thuốc ${med.name}: tồn kho chỉ còn ${med.stockQuantity} ${med.unit}, không thể cấp ${actual} ${med.unit}.`
        );
        return;
      }
    }

    const ok = await confirm({
      title: 'Xác nhận hoàn tất cấp phát & Trừ kho',
      message: `Hệ thống sẽ ghi nhận phiếu cấp phát cho đơn ${selectedRx.code} và trừ trực tiếp số lượng tồn kho tương ứng bằng giao dịch đồng bộ (Transaction). Tiếp tục?`,
      confirmLabel: 'Xác nhận cấp phát',
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      await dispensePrescriptionTransaction(
        profile,
        selectedRx.id,
        selectedItems.map((it) => ({
          itemId: it.id,
          actualDispensedQty: actualQuantities[it.id] ?? 0,
        })),
        pharmacistNote
      );
      toast.success('Đã hoàn tất cấp phát thuốc', `Đơn ${selectedRx.code} đã cập nhật tồn kho.`);
      setTab('dispensed');
      await openPrescriptionPanel(selectedRx.id);
    } catch (err) {
      const msg = extractFriendlyFirebaseError(err);
      toast.error('Cấp phát thất bại', msg);
      if (
        msg.includes('đã được cấp phát') ||
        msg.includes('đã bị hủy') ||
        msg.includes('không đủ tồn kho') ||
        msg.includes('đã được tiếp nhận')
      ) {
        try {
          await openPrescriptionPanel(selectedRx.id);
        } catch {
          // ignore secondary refresh error
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Tiếp nhận & Cấp phát thuốc</h1>
        <p className="text-sm text-slate-500 mt-1">
          Quy trình tiếp nhận đơn, kiểm tra tồn kho thực tế và ghi nhận cấp phát đồng bộ qua Firestore Transaction.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Queue Table */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setTab('pending');
                  setPage(1);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  tab === 'pending' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Chờ tiếp nhận ({counts.pending})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('processing');
                  setPage(1);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  tab === 'processing' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Đang xử lý ({counts.processing})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('dispensed');
                  setPage(1);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  tab === 'dispensed' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Đã cấp phát ({counts.dispensed})
              </button>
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
                placeholder="Tìm theo mã đơn thuốc hoặc mã bệnh nhân..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            {loading ? (
              <TableSkeleton rows={5} cols={4} />
            ) : paginated.length === 0 ? (
              <EmptyState
                title="Danh sách trống"
                description="Không có đơn thuốc nào trong trạng thái này."
              />
            ) : (
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Mã đơn</th>
                    <th className="py-3 px-4">Bệnh nhân</th>
                    <th className="py-3 px-4">Thời gian kê</th>
                    <th className="py-3 px-4 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginated.map((rx) => {
                    const isSelected = selectedRx?.id === rx.id;
                    return (
                      <tr
                        key={rx.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono-tabular font-semibold text-sky-700 whitespace-nowrap">
                          <div>{rx.code}</div>
                          {(rx.prescriptionType === 'N' || rx.prescriptionType === 'H') && (
                            <span
                              className={`inline-block mt-0.5 font-sans text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                PRESCRIPTION_TYPE_META[rx.prescriptionType].badgeClass
                              }`}
                            >
                              {PRESCRIPTION_TYPE_META[rx.prescriptionType].shortLabel}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{rx.patientName}</div>
                          <div className="text-xs text-slate-500 font-mono-tabular">
                            {rx.patientCode} · {rx.itemCount} thuốc
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 font-mono-tabular whitespace-nowrap">
                          {formatDateTime(rx.prescribedAt)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              if (rxParam === rx.id) {
                                openPrescriptionPanel(rx.id);
                              } else {
                                setSearchParams({ rx: rx.id });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Xử lý
                          </button>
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

        {/* Right Dispensing Detail Panel */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          {detailLoading ? (
            <LoadingSpinner label="Đang tải chi tiết đơn thuốc..." />
          ) : !selectedRx ? (
            <EmptyState
              icon={<ClipboardCheck className="w-5 h-5" />}
              title="Chọn một đơn thuốc để xử lý"
              description="Nhấn nút Xử lý ở danh sách bên trái để kiểm tra thuốc, xác nhận tiếp nhận hoặc ghi nhận cấp phát."
            />
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <p className="text-xs text-slate-500">Đơn thuốc đang chọn</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900 font-mono-tabular">
                      {selectedRx.code}
                    </h2>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                        PRESCRIPTION_TYPE_META[selectedRx.prescriptionType || 'C'].badgeClass
                      }`}
                    >
                      {PRESCRIPTION_TYPE_META[selectedRx.prescriptionType || 'C'].shortLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {selectedRx.patientName} ({selectedRx.patientCode}) · {selectedRx.department}
                  </p>
                </div>
                <PrescriptionStatusText status={selectedRx.status} />
              </div>

              {(selectedRx.prescriptionType === 'N' || selectedRx.prescriptionType === 'H') && (
                <div
                  className={`p-3 rounded-lg border text-xs space-y-1 ${
                    PRESCRIPTION_TYPE_META[selectedRx.prescriptionType].bannerClass
                  }`}
                >
                  <p className="font-bold">
                    Kiểm soát đặc biệt: {PRESCRIPTION_TYPE_META[selectedRx.prescriptionType].officialHeader}
                  </p>
                  <p>
                    Đối chiếu CCCD/ĐDCN người bệnh:{' '}
                    <strong className="font-mono-tabular">
                      {selectedRx.patientIdNumber || 'Chưa ghi nhận'}
                    </strong>
                    {selectedRx.receiverName
                      ? ` · Người lĩnh thay: ${selectedRx.receiverName} (${selectedRx.receiverIdNumber || '—'})`
                      : ''}
                  </p>
                  {selectedRx.treatmentBatch && (
                    <p>
                      Đợt điều trị: <strong>{selectedRx.treatmentBatch}</strong>
                      {selectedRx.batchDateRange ? ` (${selectedRx.batchDateRange})` : ''}
                    </p>
                  )}
                </div>
              )}

              <div className="text-xs space-y-1 text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <p>
                  <strong className="text-slate-800">Bác sĩ kê:</strong> {selectedRx.doctorName}
                </p>
                <p>
                  <strong className="text-slate-800">Chẩn đoán:</strong> {selectedRx.diagnosis}
                </p>
                {selectedRx.notes && (
                  <p>
                    <strong className="text-slate-800">Lời dặn:</strong> {selectedRx.notes}
                  </p>
                )}
              </div>

              {/* Items with actual dispense quantity input */}
              <div className="space-y-3">
                <p className="text-xs font-bold text-slate-700">
                  Danh mục thuốc cần cấp ({selectedItems.length})
                </p>
                {selectedItems.map((item) => {
                  const liveMed = medById.get(item.medicineId);
                  const stock = liveMed?.stockQuantity ?? 0;
                  const actual = actualQuantities[item.id] ?? 0;
                  const isShortage = selectedRx.status !== 'dispensed' && actual > stock;

                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-lg border text-xs space-y-2 ${
                        isShortage ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">{item.medicineName}</p>
                          <p className="text-slate-500 font-mono-tabular">
                            {item.medicineCode} · {item.concentration} · {item.dosage}
                          </p>
                        </div>
                        <span className="font-mono-tabular font-semibold text-slate-700 shrink-0">
                          Tồn: {stock} {item.unit}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-1">
                        <span className="text-slate-600 font-mono-tabular">
                          SL bác sĩ kê: <strong>{item.quantity}</strong> {item.unit}
                        </span>

                        {selectedRx.status === 'dispensed' ? (
                          <span className="font-mono-tabular font-semibold text-teal-700">
                            Đã cấp: {item.dispensedQuantity} {item.unit}
                          </span>
                        ) : (
                          <label className="inline-flex items-center gap-2">
                            <span className="text-slate-600 font-medium">SL thực cấp:</span>
                            <input
                              type="number"
                              min={0}
                              max={item.quantity}
                              value={actual}
                              onChange={(e) =>
                                setActualQuantities((prev) => ({
                                  ...prev,
                                  [item.id]: Number(e.target.value),
                                }))
                              }
                              className="w-20 px-2 py-1 text-right font-mono-tabular font-semibold border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                            />
                          </label>
                        )}
                      </div>
                      {isShortage && (
                        <p className="text-[11px] text-rose-700 font-medium">
                          Cảnh báo: Số lượng cấp vượt quá tồn kho hiện có ({stock} {item.unit}).
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú cấp phát (Khoa Dược)
                </label>
                <textarea
                  rows={2}
                  disabled={selectedRx.status === 'dispensed' || selectedRx.status === 'cancelled'}
                  value={pharmacistNote}
                  onChange={(e) => setPharmacistNote(e.target.value)}
                  placeholder="Ghi nhận tình trạng bàn giao thuốc cho người bệnh..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              {selectedRx.status === 'dispensed' ? (
                <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <CheckCircle2 className="w-4 h-4 text-teal-600" />
                    <span>Đã hoàn tất cấp phát</span>
                  </div>
                  <p>Người cấp phát: {selectedRx.dispensedByName}</p>
                  <p className="font-mono-tabular">
                    Thời gian: {formatDateTime(selectedRx.dispensedAt)}
                  </p>
                  <Link
                    to={`/prescriptions/${selectedRx.id}`}
                    className="inline-block mt-1 font-semibold text-teal-700 hover:underline"
                  >
                    Xem phiếu in đơn thuốc
                  </Link>
                </div>
              ) : selectedRx.status === 'cancelled' ? (
                <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  Đơn thuốc này đã bị hủy.
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  {selectedRx.status === 'pending' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleAccept(selectedRx)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ClipboardCheck className="w-4 h-4" />
                      Xác nhận tiếp nhận
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleCompleteDispense}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <PackageCheck className="w-4 h-4" />
                    {submitting ? 'Đang xử lý...' : 'Hoàn tất cấp phát & Trừ kho'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

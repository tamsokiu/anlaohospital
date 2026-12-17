import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Calendar,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { DataTablePagination } from '../components/DataTablePagination';
import { EmptyState } from '../components/EmptyState';
import { TableSkeleton } from '../components/LoadingSpinner';
import {
  MedicineLineCombobox,
  normalizeVietnameseSearch,
} from '../components/MedicineSearchPicker';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { useHospitalData } from '../hooks/useHospitalData';
import {
  fetchLegacyStockMovements,
  recordStockMovement,
  subscribeAllStockMovements,
} from '../services/medicineService';
import type { StockMovement, StockMovementType } from '../types';
import { formatDateTime, formatNumber } from '../utils/format';

const MOVEMENT_TYPE_META: Record<
  StockMovementType,
  { label: string; badgeClass: string; shortLabel: string }
> = {
  import: {
    label: 'Nhập kho',
    shortLabel: 'Nhập kho',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  export: {
    label: 'Xuất kho nội bộ',
    shortLabel: 'Xuất kho',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  dispense: {
    label: 'Cấp phát theo đơn',
    shortLabel: 'Cấp phát đơn',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  adjustment: {
    label: 'Kiểm kê điều chỉnh',
    shortLabel: 'Kiểm kê',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

function getMovementMillis(mov: StockMovement): number {
  const ts = mov.createdAt;
  if (ts && typeof ts.toMillis === 'function') return ts.toMillis();
  return 0;
}

function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const StockHistoryPage: React.FC = () => {
  const { profile, effectiveRole } = useAuth();
  const { medicines } = useHospitalData();
  const toast = useToast();

  const [liveMovements, setLiveMovements] = useState<StockMovement[]>([]);
  const [legacyMovements, setLegacyMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [typeFilter, setTypeFilter] = useState<'all' | StockMovementType>('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Quick Record Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMedId, setModalMedId] = useState('');
  const [modalType, setModalType] = useState<'import' | 'export' | 'adjustment'>('import');
  const [modalQty, setModalQty] = useState(50);
  const [modalRef, setModalRef] = useState('');
  const [modalNote, setModalNote] = useState('');
  const [saving, setSaving] = useState(false);

  const canRecordMovement = effectiveRole === 'admin' || effectiveRole === 'pharmacist';

  const medById = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  const activeMedicines = useMemo(
    () => medicines.filter((m) => m.isActive),
    [medicines]
  );

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);

    let liveReady = false;
    let legacyReady = false;
    const maybeStopLoading = () => {
      if (mounted && liveReady && legacyReady) {
        setLoading(false);
      }
    };

    const unsub = subscribeAllStockMovements(
      (list) => {
        if (!mounted) return;
        setLiveMovements(list);
        liveReady = true;
        maybeStopLoading();
      },
      (err) => {
        if (!mounted) return;
        setError(extractFriendlyFirebaseError(err));
        liveReady = true;
        maybeStopLoading();
      }
    );

    fetchLegacyStockMovements()
      .then((list) => {
        if (!mounted) return;
        setLegacyMovements(list);
      })
      .finally(() => {
        legacyReady = true;
        maybeStopLoading();
      });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  // Merge live top-level ledger + legacy subcollection movements without duplicates
  const allMovements = useMemo(() => {
    const map = new Map<string, StockMovement>();
    for (const m of legacyMovements) {
      if (m?.id) map.set(m.id, m);
    }
    for (const m of liveMovements) {
      if (m?.id) map.set(m.id, m);
    }
    return Array.from(map.values()).sort((a, b) => getMovementMillis(b) - getMovementMillis(a));
  }, [liveMovements, legacyMovements]);

  const filtered = useMemo(() => {
    const nQuery = normalizeVietnameseSearch(search);
    const tokens = nQuery ? nQuery.split(/\s+/).filter(Boolean) : [];

    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    return allMovements.filter((mov) => {
      if (typeFilter !== 'all' && mov.type !== typeFilter) return false;

      if (fromMs !== null || toMs !== null) {
        const ms = getMovementMillis(mov);
        if (ms === 0) return false;
        if (fromMs !== null && ms < fromMs) return false;
        if (toMs !== null && ms > toMs) return false;
      }

      if (tokens.length === 0) return true;
      const haystack = normalizeVietnameseSearch(
        `${mov.medicineCode} ${mov.medicineName} ${mov.referenceId} ${mov.actorName} ${mov.note}`
      );
      return tokens.every((t) => haystack.includes(t));
    });
  }, [allMovements, typeFilter, search, dateFrom, dateTo]);

  const summary = useMemo(() => {
    let importUnits = 0;
    let importCount = 0;
    let exportUnits = 0;
    let exportCount = 0;
    let dispenseUnits = 0;
    let dispenseCount = 0;
    let adjustCount = 0;

    for (const m of filtered) {
      if (m.type === 'import') {
        importCount++;
        importUnits += Math.max(0, m.quantityChange);
      } else if (m.type === 'export') {
        exportCount++;
        exportUnits += Math.abs(m.quantityChange);
      } else if (m.type === 'dispense') {
        dispenseCount++;
        dispenseUnits += Math.abs(m.quantityChange);
      } else if (m.type === 'adjustment') {
        adjustCount++;
      }
    }

    return {
      totalCount: filtered.length,
      importUnits,
      importCount,
      exportUnits,
      exportCount,
      dispenseUnits,
      dispenseCount,
      adjustCount,
    };
  }, [filtered]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const applyDatePreset = (preset: 'all' | 'today' | '7d' | '30d') => {
    setPage(1);
    if (preset === 'all') {
      setDateFrom('');
      setDateTo('');
      return;
    }
    const now = new Date();
    const endIso = toIsoDateLocal(now);
    const start = new Date(now);
    if (preset === '7d') start.setDate(now.getDate() - 6);
    if (preset === '30d') start.setDate(now.getDate() - 29);
    setDateFrom(toIsoDateLocal(start));
    setDateTo(endIso);
  };

  const handleExportExcel = () => {
    if (filtered.length === 0) {
      toast.warning('Không có dữ liệu để xuất Excel');
      return;
    }

    const rows = filtered.map((m, idx) => {
      const med = medById.get(m.medicineId);
      const typeInfo = MOVEMENT_TYPE_META[m.type];
      return {
        STT: idx + 1,
        'Thời gian': formatDateTime(m.createdAt),
        'Mã thuốc': m.medicineCode,
        'Tên thuốc': m.medicineName,
        'ĐVT': med?.unit || '',
        'Loại nghiệp vụ': typeInfo?.label || m.type,
        'Thay đổi': m.quantityChange,
        'Tồn trước': m.previousStock,
        'Tồn sau': m.newStock,
        'Mã phiếu / Đơn': m.referenceId || '',
        'Người thực hiện': m.actorName,
        'Ghi chú': m.note,
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'LichSuNhapXuatKho');
    const stamp = toIsoDateLocal(new Date());
    XLSX.writeFile(workbook, `Lich_su_nhap_xuat_kho_thuoc_${stamp}.xlsx`);
    toast.success('Đã xuất file Excel', `${filtered.length} dòng lịch sử kho thuốc`);
  };

  const selectedModalMed = modalMedId ? medById.get(modalMedId) : undefined;

  const handleOpenRecordModal = (defaultType: 'import' | 'export' = 'import') => {
    setModalType(defaultType);
    setModalMedId('');
    setModalQty(defaultType === 'import' ? 50 : 10);
    setModalRef('');
    setModalNote('');
    setModalOpen(true);
  };

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!modalMedId || !selectedModalMed) {
      toast.error('Vui lòng chọn thuốc trong kho');
      return;
    }
    if (!Number.isFinite(modalQty) || modalQty <= 0) {
      toast.error('Số lượng phải là số nguyên dương lớn hơn 0');
      return;
    }

    setSaving(true);
    try {
      const defaultNote =
        modalType === 'import'
          ? 'Nhập kho thuốc'
          : modalType === 'export'
            ? 'Xuất kho nội bộ'
            : 'Kiểm kê điều chỉnh tồn kho';
      await recordStockMovement(
        profile,
        selectedModalMed.id,
        modalType,
        modalQty,
        modalNote.trim() || defaultNote,
        modalRef.trim()
      );
      toast.success(
        'Đã ghi nhận biến động kho',
        `${selectedModalMed.name} (${MOVEMENT_TYPE_META[modalType].shortLabel})`
      );
      setModalOpen(false);
    } catch (err) {
      toast.error('Ghi nhận biến động thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            to="/medicines"
            className="mt-0.5 p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 shrink-0"
            aria-label="Quay lại kho thuốc"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Lịch sử nhập / xuất kho thuốc</h1>
            <p className="text-sm text-slate-500 mt-1">
              Sổ cái theo dõi toàn bộ phiếu nhập kho, xuất kho nội bộ, cấp phát đơn thuốc và kiểm kê tồn kho.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-teal-600" />
            Xuất Excel
          </button>

          {canRecordMovement && (
            <button
              type="button"
              onClick={() => handleOpenRecordModal('import')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Ghi nhận nhập / xuất
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Tổng lượt biến động</p>
            <ClipboardList className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
            {formatNumber(summary.totalCount)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.adjustCount > 0
              ? `Gồm ${summary.adjustCount} lượt kiểm kê`
              : 'Theo bộ lọc hiện tại'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Tổng nhập kho</p>
            <ArrowDownToLine className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-teal-700 mt-1">
            +{formatNumber(summary.importUnits)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
            {formatNumber(summary.importCount)} phiếu nhập
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Xuất kho nội bộ</p>
            <ArrowUpFromLine className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-amber-700 mt-1">
            -{formatNumber(summary.exportUnits)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
            {formatNumber(summary.exportCount)} phiếu xuất
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Xuất cấp phát đơn</p>
            <Download className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-sky-700 mt-1">
            -{formatNumber(summary.dispenseUnits)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
            {formatNumber(summary.dispenseCount)} lượt trừ kho theo đơn
          </p>
        </div>
      </div>

      {/* Filter Panel & Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Type Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'import', label: 'Nhập kho' },
                { id: 'export', label: 'Xuất kho' },
                { id: 'dispense', label: 'Cấp phát đơn' },
                { id: 'adjustment', label: 'Kiểm kê' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setTypeFilter(tab.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search box */}
          <div className="relative flex-1 xl:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm tên thuốc, mã thuốc, mã phiếu, dược sĩ, ghi chú..."
              className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setPage(1);
                }}
                aria-label="Xóa từ khóa"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Date Range Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              Khoảng thời gian:
            </span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="Từ ngày"
              className="px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-sky-600"
            />
            <span className="text-xs text-slate-400">đến</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="Đến ngày"
              className="px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-sky-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'today', label: 'Hôm nay' },
                { id: '7d', label: '7 ngày' },
                { id: '30d', label: '30 ngày' },
                { id: 'all', label: 'Toàn bộ' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyDatePreset(preset.id)}
                className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-50 hover:bg-sky-50 hover:text-sky-700 border border-slate-200 rounded-md transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          {loading ? (
            <TableSkeleton rows={7} cols={8} />
          ) : paginated.length === 0 ? (
            <EmptyState
              title="Chưa có lịch sử nhập / xuất kho phù hợp"
              description="Các giao dịch nhập kho, xuất kho nội bộ, cấp phát đơn thuốc và kiểm kê sẽ được ghi nhận tự động tại đây."
              actionLabel={canRecordMovement ? 'Ghi nhận nhập / xuất kho' : undefined}
              onAction={canRecordMovement ? () => handleOpenRecordModal('import') : undefined}
            />
          ) : (
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Thời gian</th>
                  <th className="py-3 px-4 min-w-[220px]">Thuốc</th>
                  <th className="py-3 px-4 whitespace-nowrap">Loại nghiệp vụ</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Biến động</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Tồn trước → sau</th>
                  <th className="py-3 px-4 whitespace-nowrap">Mã phiếu / Đơn</th>
                  <th className="py-3 px-4 whitespace-nowrap">Người thực hiện</th>
                  <th className="py-3 px-4 min-w-[200px]">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((mov) => {
                  const med = medById.get(mov.medicineId);
                  const meta = MOVEMENT_TYPE_META[mov.type] ?? {
                    label: mov.type,
                    shortLabel: mov.type,
                    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                  };
                  return (
                    <tr key={mov.id} className="hover:bg-slate-50/75 transition-colors">
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-500 whitespace-nowrap align-top">
                        {formatDateTime(mov.createdAt)}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <Link
                          to={`/medicines/${mov.medicineId}`}
                          className="font-semibold text-slate-900 hover:text-sky-700 hover:underline block"
                        >
                          {mov.medicineName}
                        </Link>
                        <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                          {mov.medicineCode}
                          {med?.concentration ? ` · ${med.concentration}` : ''}
                          {med?.unit ? ` · ĐVT: ${med.unit}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap align-top">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded border ${meta.badgeClass}`}
                        >
                          {mov.type === 'import' && <ArrowDownToLine className="w-3 h-3" />}
                          {mov.type === 'export' && <ArrowUpFromLine className="w-3 h-3" />}
                          {mov.type === 'adjustment' && <SlidersHorizontal className="w-3 h-3" />}
                          {meta.shortLabel}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-tabular font-bold whitespace-nowrap align-top ${
                          mov.quantityChange > 0
                            ? 'text-teal-700'
                            : mov.quantityChange < 0
                              ? 'text-rose-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {mov.quantityChange > 0
                          ? `+${formatNumber(mov.quantityChange)}`
                          : formatNumber(mov.quantityChange)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-700 whitespace-nowrap align-top">
                        {formatNumber(mov.previousStock)} →{' '}
                        <strong className="text-slate-900">{formatNumber(mov.newStock)}</strong>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 whitespace-nowrap align-top">
                        {mov.referenceId ? (
                          <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                            {mov.referenceId}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-800 whitespace-nowrap align-top">
                        {mov.actorName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 leading-relaxed align-top">
                        {mov.note || '—'}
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

      {/* Record Stock Movement Modal */}
      {modalOpen && canRecordMovement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Ghi nhận phiếu nhập / xuất kho thuốc
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tồn kho thuốc và sổ lịch sử sẽ được cập nhật đồng bộ ngay lập tức.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitMovement} className="mt-4 space-y-4">
              {/* Type Selector */}
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setModalType('import')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                    modalType === 'import' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  Nhập kho
                </button>
                <button
                  type="button"
                  onClick={() => setModalType('export')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                    modalType === 'export' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5" />
                  Xuất kho
                </button>
                <button
                  type="button"
                  onClick={() => setModalType('adjustment')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                    modalType === 'adjustment'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Kiểm kê
                </button>
              </div>

              {/* Searchable Medicine Picker */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chọn thuốc trong kho <span className="text-rose-600">*</span>
                </label>
                <MedicineLineCombobox
                  medicines={activeMedicines}
                  value={modalMedId}
                  onChange={setModalMedId}
                  placeholder="Tìm theo tên thuốc, mã thuốc, hoạt chất hoặc công dụng..."
                />
                {selectedModalMed && (
                  <p className="text-xs text-slate-600 mt-1.5 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                    Tồn hiện tại:{' '}
                    <strong className="font-mono-tabular text-sky-700">
                      {formatNumber(selectedModalMed.stockQuantity)} {selectedModalMed.unit}
                    </strong>
                    {' · '}Mã: <span className="font-mono-tabular">{selectedModalMed.code}</span>
                    {selectedModalMed.location ? ` · Vị trí: ${selectedModalMed.location}` : ''}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {modalType === 'adjustment'
                      ? `Số tồn thực tế sau kiểm kê${selectedModalMed ? ` (${selectedModalMed.unit})` : ''}`
                      : `Số lượng${selectedModalMed ? ` (${selectedModalMed.unit})` : ''}`}{' '}
                    <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={modalQty}
                    onChange={(e) => setModalQty(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số chứng từ / Mã phiếu
                  </label>
                  <input
                    type="text"
                    value={modalRef}
                    onChange={(e) => setModalRef(e.target.value)}
                    placeholder={modalType === 'import' ? 'VD: PNK-2026-01' : 'VD: PXK-2026-01'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lý do / Ghi chú nghiệp vụ <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  placeholder="VD: Nhập hàng từ công ty dược phẩm, xuất bổ sung tủ trực Khoa Cấp cứu, hoặc kiểm kê cuối tháng..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Đang ghi nhận...' : 'Xác nhận lưu phiếu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

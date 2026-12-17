import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Edit3,
  Eye,
  PackagePlus,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { DataTablePagination } from '../components/DataTablePagination';
import { EmptyState } from '../components/EmptyState';
import { TableSkeleton } from '../components/LoadingSpinner';
import { MedicineAlertText } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { CONTROLLED_MEDICINES_NH } from '../data/controlledMedicinesNH';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { useHospitalData } from '../hooks/useHospitalData';
import {
  createMedicine,
  deleteMedicine,
  recordStockMovement,
  seedControlledMedicinesNH,
  seedHospitalCatalog100,
  updateMedicineDetails,
  type MedicineFormInput,
} from '../services/medicineService';
import type { Medicine, MedicineAlertLevel, PrescriptionTypeCode } from '../types';
import { formatDateOnly, formatNumber, getMedicineAlertLevel } from '../utils/format';
import { classifyMedicineLegalGroup } from '../utils/prescriptionClassification';
import { validateMedicineForm } from '../utils/validation';

const EMPTY_MED_FORM: MedicineFormInput = {
  code: '',
  name: '',
  activeIngredient: '',
  concentration: '',
  unit: 'Viên',
  category: 'Kháng sinh',
  legalClassification: 'C',
  stockQuantity: 0,
  minThreshold: 50,
  expiryDate: '',
  manufacturer: '',
  batchNumber: '',
  location: '',
  description: '',
  isActive: true,
};

export const MedicineInventoryPage: React.FC = () => {
  const { profile, effectiveRole } = useAuth();
  const { medicines, loading, error } = useHospitalData();
  const { confirm } = useConfirm();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [alertFilter, setAlertFilter] = useState<'all' | MedicineAlertLevel>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [legalFilter, setLegalFilter] = useState<'all' | PrescriptionTypeCode>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [seedingCatalog, setSeedingCatalog] = useState(false);
  const [seedingControlled, setSeedingControlled] = useState(false);

  // Add/Edit modal
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<Medicine | null>(null);
  const [medForm, setMedForm] = useState<MedicineFormInput>(EMPTY_MED_FORM);
  const [savingMed, setSavingMed] = useState(false);

  // Stock Movement modal
  const [stockModalMed, setStockModalMed] = useState<Medicine | null>(null);
  const [stockType, setStockType] = useState<'import' | 'export' | 'adjustment'>('import');
  const [stockQty, setStockQty] = useState(10);
  const [stockRef, setStockRef] = useState('');
  const [stockNote, setStockNote] = useState('');
  const [savingStock, setSavingStock] = useState(false);

  const isAdminRole = effectiveRole === 'admin';
  const canAdjustStock = effectiveRole === 'admin' || effectiveRole === 'pharmacist';

  const categories = useMemo(() => {
    const set = new Set<string>();
    medicines.forEach((m) => {
      if (m.category) set.add(m.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [medicines]);

  const stats = useMemo(() => {
    let totalUnits = 0;
    let lowOrOut = 0;
    let expiringOrExpired = 0;
    for (const m of medicines) {
      totalUnits += m.stockQuantity;
      const lvl = getMedicineAlertLevel(m);
      if (lvl === 'low_stock' || lvl === 'out_of_stock') lowOrOut++;
      if (lvl === 'expiring_soon' || lvl === 'expired') expiringOrExpired++;
    }
    return {
      totalCount: medicines.length,
      totalUnits,
      lowOrOut,
      expiringOrExpired,
    };
  }, [medicines]);

  const missingControlledCount = useMemo(() => {
    const existingIds = new Set(medicines.map((m) => m.id));
    const existingCodes = new Set(medicines.map((m) => m.code.trim().toUpperCase()));
    return CONTROLLED_MEDICINES_NH.filter(
      (c) => !existingIds.has(c.id) && !existingCodes.has(c.code.toUpperCase())
    ).length;
  }, [medicines]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medicines.filter((m) => {
      const level = getMedicineAlertLevel(m);
      if (alertFilter !== 'all' && level !== alertFilter) return false;
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (legalFilter !== 'all' && classifyMedicineLegalGroup(m).type !== legalFilter) return false;
      if (!q) return true;
      return (
        m.code.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.activeIngredient.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [medicines, search, alertFilter, categoryFilter, legalFilter]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const openCreateModal = () => {
    setEditingMed(null);
    setMedForm({
      ...EMPTY_MED_FORM,
      expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    });
    setMedModalOpen(true);
  };

  const openEditModal = (m: Medicine) => {
    setEditingMed(m);
    const legal = classifyMedicineLegalGroup(m);
    setMedForm({
      code: m.code,
      name: m.name,
      activeIngredient: m.activeIngredient,
      concentration: m.concentration,
      unit: m.unit,
      category: m.category,
      legalClassification: legal.type,
      stockQuantity: m.stockQuantity,
      minThreshold: m.minThreshold,
      expiryDate: m.expiryDate,
      manufacturer: m.manufacturer,
      batchNumber: m.batchNumber,
      location: m.location,
      description: m.description,
      isActive: m.isActive,
    });
    setMedModalOpen(true);
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    const msg = validateMedicineForm(medForm);
    if (msg) {
      toast.error('Dữ liệu thuốc chưa hợp lệ', msg);
      return;
    }

    setSavingMed(true);
    try {
      if (editingMed) {
        const { stockQuantity: _ignored, ...details } = medForm;
        await updateMedicineDetails(profile, editingMed.id, details);
        toast.success('Đã cập nhật thông tin thuốc', `${medForm.code} - ${medForm.name}`);
      } else {
        await createMedicine(profile, medForm);
        toast.success('Đã thêm thuốc mới vào kho', `${medForm.code} - ${medForm.name}`);
      }
      setMedModalOpen(false);
    } catch (err) {
      toast.error('Lưu thuốc thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSavingMed(false);
    }
  };

  const handleSaveStockMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !stockModalMed) return;
    if (!Number.isFinite(stockQty) || stockQty <= 0) {
      toast.error('Số lượng phải lớn hơn 0');
      return;
    }

    setSavingStock(true);
    try {
      await recordStockMovement(
        profile,
        stockModalMed.id,
        stockType,
        stockQty,
        stockNote || (stockType === 'import' ? 'Nhập kho định kỳ' : 'Xuất kho nội bộ'),
        stockRef
      );
      toast.success('Đã cập nhật tồn kho', `${stockModalMed.name}`);
      setStockModalMed(null);
      setStockNote('');
      setStockRef('');
    } catch (err) {
      toast.error('Cập nhật tồn kho thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSavingStock(false);
    }
  };

  const handleDeleteMed = async (m: Medicine) => {
    if (!profile) return;
    const ok = await confirm({
      title: 'Xác nhận xóa thuốc khỏi danh mục',
      message: `Xóa thuốc ${m.name} (${m.code}) khỏi hệ thống? Thao tác này không thể hoàn tác.`,
      confirmLabel: 'Xóa thuốc',
      tone: 'danger',
    });
    if (!ok) return;

    try {
      await deleteMedicine(profile, m);
      toast.success('Đã xóa thuốc', m.name);
    } catch (err) {
      toast.error('Không thể xóa thuốc', extractFriendlyFirebaseError(err));
    }
  };

  const handleSeedCatalog100 = async () => {
    if (!profile) return;
    const ok = await confirm({
      title: 'Nạp danh mục 100 thuốc thiết yếu bệnh viện',
      message:
        'Hệ thống sẽ thêm danh mục 100 loại thuốc cần thiết trong bệnh viện (Kháng sinh, Tim mạch, Nội tiết, Tiêu hóa, Hô hấp, Cấp cứu...) kèm chức năng điều trị của từng loại vào Firestore. Các thuốc đã tồn tại sẽ được bỏ qua tự động.',
      confirmLabel: 'Nạp 100 thuốc vào kho',
    });
    if (!ok) return;

    setSeedingCatalog(true);
    try {
      const res = await seedHospitalCatalog100(profile);
      if (res.addedCount === 0) {
        toast.info('Danh mục đã đầy đủ', 'Tất cả 100 loại thuốc thiết yếu đã có sẵn trong kho.');
      } else {
        toast.success(
          `Đã nạp ${res.addedCount} loại thuốc mới`,
          `Bộ danh mục ${res.totalCatalog} thuốc bệnh viện kèm chức năng đã sẵn sàng.`
        );
      }
    } catch (err) {
      toast.error('Nạp danh mục thuốc thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSeedingCatalog(false);
    }
  };

  const handleSeedControlledNH = async () => {
    if (!profile) return;
    const ok = await confirm({
      title: 'Nạp danh mục thuốc Gây nghiện (N) & Hướng thần / Tiền chất (H)',
      message:
        'Hệ thống sẽ bổ sung 15 loại thuốc kiểm soát đặc biệt (6 thuốc Gây nghiện nhóm N như Morphine, Fentanyl, Pethidine, Codein và 9 thuốc Hướng thần / Tiền chất nhóm H như Diazepam, Alprazolam, Zolpidem, Phenobarbital, Midazolam, Clonazepam, Tramadol, Ephedrine, Pseudoephedrin) vào kho Firestore. Các thuốc đã tồn tại sẽ được bỏ qua tự động.',
      confirmLabel: 'Nạp thuốc N & H vào kho',
    });
    if (!ok) return;

    setSeedingControlled(true);
    try {
      const res = await seedControlledMedicinesNH(profile);
      if (res.addedCount === 0) {
        toast.info('Danh mục N & H đã đầy đủ', 'Toàn bộ 15 loại thuốc gây nghiện và hướng thần/tiền chất đã có trong kho.');
      } else {
        toast.success(
          `Đã nạp ${res.addedCount} thuốc kiểm soát đặc biệt (N & H)`,
          'Bác sĩ đã có thể kê đơn và hệ thống sẽ tự động nhận diện Mẫu Đơn "N" hoặc Đơn "H".'
        );
      }
    } catch (err) {
      toast.error('Nạp thuốc N & H thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSeedingControlled(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quản lý kho thuốc</h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi danh mục thuốc, phân loại pháp lý (C / N / H), tồn kho và hạn sử dụng theo thời gian thực.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {(canAdjustStock || effectiveRole === 'manager') && (
            <Link
              to="/medicines/history"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <ArrowLeftRight className="w-4 h-4 text-sky-600" />
              Lịch sử nhập/xuất kho
            </Link>
          )}
          {canAdjustStock && (
            <button
              type="button"
              disabled={seedingControlled}
              onClick={handleSeedControlledNH}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <ShieldAlert className="w-4 h-4" />
              {seedingControlled
                ? 'Đang nạp thuốc N & H...'
                : missingControlledCount > 0
                  ? `Nạp thuốc N & H (+${missingControlledCount})`
                  : 'Thuốc N & H (Đầy đủ)'}
            </button>
          )}
          {isAdminRole && (
            <>
              <button
                type="button"
                disabled={seedingCatalog}
                onClick={handleSeedCatalog100}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <PackagePlus className="w-4 h-4" />
                {seedingCatalog ? 'Đang nạp danh mục...' : 'Nạp danh mục chuẩn BV'}
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Thêm thuốc mới
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Inventory Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Tổng đầu mục thuốc</p>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
            {formatNumber(stats.totalCount)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Tổng đơn vị tồn kho</p>
          <p className="text-2xl font-bold font-mono-tabular text-sky-700 mt-1">
            {formatNumber(stats.totalUnits)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Sắp hết / Hết hàng</p>
          <p className="text-2xl font-bold font-mono-tabular text-amber-700 mt-1">
            {formatNumber(stats.lowOrOut)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Sắp hết hạn / Hết hạn</p>
          <p className="text-2xl font-bold font-mono-tabular text-rose-700 mt-1">
            {formatNumber(stats.expiringOrExpired)}
          </p>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'ok', label: 'Ổn định' },
                { id: 'low_stock', label: 'Sắp hết' },
                { id: 'out_of_stock', label: 'Hết hàng' },
                { id: 'expiring_soon', label: 'Sắp hết hạn' },
                { id: 'expired', label: 'Đã hết hạn' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setAlertFilter(f.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  alertFilter === f.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={legalFilter}
              onChange={(e) => {
                setLegalFilter(e.target.value as 'all' | PrescriptionTypeCode);
                setPage(1);
              }}
              aria-label="Lọc theo phân loại pháp lý"
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            >
              <option value="all">Tất cả phân loại (C / N / H)</option>
              <option value="N">Nhóm N · Thuốc gây nghiện</option>
              <option value="H">Nhóm H · Hướng thần / Tiền chất</option>
              <option value="C">Nhóm C · Thuốc thông thường</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo nhóm thuốc"
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
            >
              <option value="all">Tất cả nhóm thuốc</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm mã, tên, hoạt chất, chức năng..."
                className="w-full sm:w-72 pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          {loading ? (
            <TableSkeleton rows={6} cols={7} />
          ) : paginated.length === 0 ? (
            <EmptyState
              title="Không có thuốc phù hợp"
              description="Thử thay đổi bộ lọc cảnh báo hoặc thêm mới danh mục thuốc."
              actionLabel={isAdminRole ? 'Thêm thuốc mới' : undefined}
              onAction={isAdminRole ? openCreateModal : undefined}
            />
          ) : (
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Mã thuốc</th>
                  <th className="py-3 px-4 min-w-[260px]">Tên thuốc, Hoạt chất &amp; Chức năng</th>
                  <th className="py-3 px-4 whitespace-nowrap">Hàm lượng</th>
                  <th className="py-3 px-4 whitespace-nowrap">ĐVT</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Tồn kho</th>
                  <th className="py-3 px-4 whitespace-nowrap">Hạn sử dụng</th>
                  <th className="py-3 px-4 whitespace-nowrap">Trạng thái</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((med) => {
                  const level = getMedicineAlertLevel(med);
                  const legal = classifyMedicineLegalGroup(med);
                  return (
                    <tr key={med.id} className="hover:bg-slate-50/75 transition-colors">
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-sky-700 whitespace-nowrap align-top">
                        <Link to={`/medicines/${med.id}`} className="hover:underline">
                          {med.code}
                        </Link>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">{med.name}</span>
                          {legal.type === 'N' && (
                            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-300">
                              {legal.shortTag}
                            </span>
                          )}
                          {legal.type === 'H' && (
                            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-300">
                              {legal.shortTag}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {med.activeIngredient || med.category}
                          {med.category ? ` · ${med.category}` : ''}
                        </div>
                        {med.description && (
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-2">
                            {med.description}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                        {med.concentration}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{med.unit}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-bold text-slate-900 whitespace-nowrap">
                        {formatNumber(med.stockQuantity)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                        {formatDateOnly(med.expiryDate)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <MedicineAlertText level={level} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/medicines/${med.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                            title="Chi tiết & Lịch sử kho"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Chi tiết
                          </Link>
                          {canAdjustStock && (
                            <button
                              type="button"
                              onClick={() => {
                                setStockModalMed(med);
                                setStockType('import');
                                setStockQty(50);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100"
                              title="Nhập / Xuất kho"
                            >
                              <ArrowDownToLine className="w-3.5 h-3.5" />
                              Nhập/Xuất
                            </button>
                          )}
                          {isAdminRole && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(med)}
                                className="p-1.5 text-sky-700 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100"
                                title="Sửa thông tin thuốc"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMed(med)}
                                className="p-1.5 text-rose-600 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100"
                                title="Xóa thuốc"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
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

      {/* Add/Edit Medicine Modal */}
      {medModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-2xl w-full p-6 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900">
                {editingMed ? `Chỉnh sửa thuốc: ${editingMed.code}` : 'Thêm thuốc mới vào kho'}
              </h2>
              <button
                type="button"
                onClick={() => setMedModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMedicine} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mã thuốc <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={medForm.code}
                    onChange={(e) => setMedForm({ ...medForm, code: e.target.value })}
                    placeholder="VD: TH-AMOX500"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên thuốc <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={medForm.name}
                    onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hoạt chất chính
                  </label>
                  <input
                    type="text"
                    value={medForm.activeIngredient}
                    onChange={(e) => setMedForm({ ...medForm, activeIngredient: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nhóm thuốc <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={medForm.category}
                    onChange={(e) => setMedForm({ ...medForm, category: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phân loại pháp lý (Thông tư 26/2025/TT-BYT) <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={medForm.legalClassification || 'C'}
                    onChange={(e) =>
                      setMedForm({
                        ...medForm,
                        legalClassification: e.target.value as PrescriptionTypeCode,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="C">Nhóm C — Thuốc kê đơn thông thường (Phụ lục I)</option>
                    <option value="N">Nhóm N — Thuốc gây nghiện (Đơn thuốc "N" – Phụ lục II)</option>
                    <option value="H">
                      Nhóm H — Thuốc hướng thần / Thuốc tiền chất (Đơn thuốc "H" – Phụ lục III)
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hàm lượng <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={medForm.concentration}
                    onChange={(e) => setMedForm({ ...medForm, concentration: e.target.value })}
                    placeholder="VD: 500mg"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Đơn vị tính <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={medForm.unit}
                    onChange={(e) => setMedForm({ ...medForm, unit: e.target.value })}
                    placeholder="Viên, Ống, Gói, Chai..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                {!editingMed && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Số lượng tồn ban đầu <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={medForm.stockQuantity}
                      onChange={(e) => setMedForm({ ...medForm, stockQuantity: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngưỡng cảnh báo sắp hết
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={medForm.minThreshold}
                    onChange={(e) => setMedForm({ ...medForm, minThreshold: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hạn sử dụng <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={medForm.expiryDate}
                    onChange={(e) => setMedForm({ ...medForm, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số lô (Batch)
                  </label>
                  <input
                    type="text"
                    value={medForm.batchNumber}
                    onChange={(e) => setMedForm({ ...medForm, batchNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nhà sản xuất
                  </label>
                  <input
                    type="text"
                    value={medForm.manufacturer}
                    onChange={(e) => setMedForm({ ...medForm, manufacturer: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Vị trí lưu kho
                  </label>
                  <input
                    type="text"
                    value={medForm.location}
                    onChange={(e) => setMedForm({ ...medForm, location: e.target.value })}
                    placeholder="Kệ A1 - Tủ 2"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chức năng điều trị &amp; Chỉ dẫn bảo quản
                </label>
                <textarea
                  rows={2}
                  value={medForm.description}
                  onChange={(e) => setMedForm({ ...medForm, description: e.target.value })}
                  placeholder="VD: Chức năng: Kháng sinh phổ rộng điều trị nhiễm khuẩn hô hấp và tiết niệu."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setMedModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingMed}
                  className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
                >
                  {savingMed ? 'Đang lưu...' : editingMed ? 'Lưu cập nhật' : 'Thêm thuốc'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock In/Out Modal */}
      {stockModalMed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">Biến động tồn kho</h2>
                <p className="text-xs text-slate-500">
                  {stockModalMed.name} ({stockModalMed.code}) · Tồn hiện tại:{' '}
                  <strong className="font-mono-tabular text-slate-900">
                    {stockModalMed.stockQuantity} {stockModalMed.unit}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStockModalMed(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStockMovement} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setStockType('import')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md ${
                    stockType === 'import' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  Nhập kho
                </button>
                <button
                  type="button"
                  onClick={() => setStockType('export')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md ${
                    stockType === 'export' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5" />
                  Xuất kho
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Số lượng ({stockModalMed.unit}) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={stockQty}
                  onChange={(e) => setStockQty(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Số chứng từ / Mã phiếu
                </label>
                <input
                  type="text"
                  value={stockRef}
                  onChange={(e) => setStockRef(e.target.value)}
                  placeholder="VD: PNK-2026-01"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lý do / Ghi chú biến động <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={stockNote}
                  onChange={(e) => setStockNote(e.target.value)}
                  placeholder="Nhập từ nhà cung cấp hoặc xuất bổ sung tủ trực..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStockModalMed(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingStock}
                  className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
                >
                  {savingStock ? 'Đang ghi nhận...' : 'Xác nhận cập nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

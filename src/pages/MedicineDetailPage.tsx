import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowLeft, ArrowUpFromLine } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { MedicineAlertText } from '../components/StatusText';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  getMedicineById,
  recordStockMovement,
  subscribeStockMovements,
} from '../services/medicineService';
import type { Medicine, StockMovement } from '../types';
import { formatDateOnly, formatDateTime, formatNumber, getMedicineAlertLevel } from '../utils/format';

export const MedicineDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile, effectiveRole } = useAuth();
  const toast = useToast();

  const [medicine, setMedicine] = useState<Medicine | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);

  const [moveType, setMoveType] = useState<'import' | 'export'>('import');
  const [moveQty, setMoveQty] = useState(20);
  const [moveNote, setMoveNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canAdjustStock = effectiveRole === 'admin' || effectiveRole === 'pharmacist';

  const loadMedicine = async () => {
    if (!id) return;
    try {
      const m = await getMedicineById(id);
      if (!m) {
        toast.error('Không tìm thấy thông tin thuốc');
        navigate('/medicines');
        return;
      }
      setMedicine(m);
    } catch (err) {
      toast.error('Lỗi tải dữ liệu thuốc', extractFriendlyFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    loadMedicine();

    const unsub = subscribeStockMovements(
      id,
      (list) => setMovements(list),
      (err) => toast.error('Không thể tải lịch sử biến động kho', extractFriendlyFirebaseError(err))
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !medicine) return;
    setSubmitting(true);
    try {
      await recordStockMovement(
        profile,
        medicine.id,
        moveType,
        moveQty,
        moveNote || (moveType === 'import' ? 'Nhập bổ sung kho' : 'Xuất kho nội bộ')
      );
      toast.success('Đã ghi nhận biến động tồn kho');
      setMoveNote('');
      await loadMedicine();
    } catch (err) {
      toast.error('Thao tác thất bại', extractFriendlyFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !medicine) {
    return <LoadingSpinner label="Đang tải chi tiết thuốc..." />;
  }

  const level = getMedicineAlertLevel(medicine);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/medicines')}
          className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          aria-label="Quay lại kho thuốc"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{medicine.name}</h1>
            <MedicineAlertText level={level} />
          </div>
          <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
            Mã thuốc: {medicine.code} · Nhóm: {medicine.category} · Lô: {medicine.batchNumber || '—'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Specifications */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
            Thông số dược phẩm & Bảo quản
          </h2>

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="block text-xs text-slate-500">Hoạt chất</span>
              <span className="font-medium text-slate-900">{medicine.activeIngredient || '—'}</span>
            </div>
            <div>
              <span className="block text-xs text-slate-500">Hàm lượng & ĐVT</span>
              <span className="font-mono-tabular font-medium text-slate-900">
                {medicine.concentration} / {medicine.unit}
              </span>
            </div>
            <div>
              <span className="block text-xs text-slate-500">Tồn kho hiện tại</span>
              <span className="text-xl font-bold font-mono-tabular text-sky-700">
                {formatNumber(medicine.stockQuantity)} {medicine.unit}
              </span>
            </div>
            <div>
              <span className="block text-xs text-slate-500">Ngưỡng cảnh báo tối thiểu</span>
              <span className="font-mono-tabular font-semibold text-slate-800">
                {formatNumber(medicine.minThreshold)} {medicine.unit}
              </span>
            </div>
            <div>
              <span className="block text-xs text-slate-500">Hạn sử dụng</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {formatDateOnly(medicine.expiryDate)}
              </span>
            </div>
            <div>
              <span className="block text-xs text-slate-500">Vị trí lưu kho</span>
              <span className="font-medium text-slate-900">{medicine.location || 'Chưa phân kệ'}</span>
            </div>
            <div className="col-span-2">
              <span className="block text-xs text-slate-500">Nhà sản xuất</span>
              <span className="font-medium text-slate-900">{medicine.manufacturer || '—'}</span>
            </div>
            <div className="col-span-2">
              <span className="block text-xs text-slate-500">Mô tả & Ghi chú</span>
              <p className="text-slate-700 mt-0.5 leading-relaxed">{medicine.description || 'Không có ghi chú.'}</p>
            </div>
          </div>
        </div>

        {/* Stock Adjust Form */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
            Cập nhật nhập / xuất kho nhanh
          </h2>
          {canAdjustStock ? (
            <form onSubmit={handleMovement} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMoveType('import')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md ${
                    moveType === 'import' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  Nhập kho
                </button>
                <button
                  type="button"
                  onClick={() => setMoveType('export')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md ${
                    moveType === 'export' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5" />
                  Xuất kho
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Số lượng ({medicine.unit})
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={moveQty}
                  onChange={(e) => setMoveQty(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú nghiệp vụ
                </label>
                <textarea
                  rows={2}
                  required
                  value={moveNote}
                  onChange={(e) => setMoveNote(e.target.value)}
                  placeholder="Lý do nhập/xuất kho..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
              >
                {submitting ? 'Đang xử lý...' : 'Ghi nhận biến động'}
              </button>
            </form>
          ) : (
            <p className="text-sm text-slate-500 mt-4">
              Chỉ Quản trị viên hoặc Nhân viên dược được phép thực hiện nhập/xuất tồn kho.
            </p>
          )}
        </div>
      </div>

      {/* Movement History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Lịch sử biến động tồn kho</h2>
        </div>
        {movements.length === 0 ? (
          <EmptyState
            title="Chưa có biến động nào được ghi nhận"
            description="Lịch sử nhập kho, xuất kho và cấp phát theo đơn sẽ hiển thị tại đây."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Thời gian</th>
                  <th className="py-3 px-4">Loại nghiệp vụ</th>
                  <th className="py-3 px-4 text-right">Thay đổi</th>
                  <th className="py-3 px-4 text-right">Tồn trước → sau</th>
                  <th className="py-3 px-4">Người thực hiện</th>
                  <th className="py-3 px-4">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((mov) => (
                  <tr key={mov.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(mov.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                      {mov.type === 'import' && <span className="text-teal-700">Nhập kho</span>}
                      {mov.type === 'export' && <span className="text-amber-700">Xuất kho</span>}
                      {mov.type === 'dispense' && <span className="text-sky-700">Cấp phát đơn</span>}
                      {mov.type === 'adjustment' && <span className="text-slate-700">Kiểm kê</span>}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-tabular font-bold whitespace-nowrap ${
                        mov.quantityChange >= 0 ? 'text-teal-700' : 'text-rose-700'
                      }`}
                    >
                      {mov.quantityChange >= 0 ? `+${mov.quantityChange}` : mov.quantityChange}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                      {mov.previousStock} → <strong>{mov.newStock}</strong>
                    </td>
                    <td className="py-3 px-4 text-slate-800 whitespace-nowrap">{mov.actorName}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{mov.note}</td>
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

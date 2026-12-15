import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { useHospitalData } from '../hooks/useHospitalData';
import {
  createPrescription,
  getPrescriptionWithItems,
  updatePendingPrescription,
} from '../services/prescriptionService';
import {
  HOSPITAL_DEPARTMENTS,
  type PatientGender,
  type PrescriptionItem,
} from '../types';
import { formatDateOnly } from '../utils/format';
import { validatePrescriptionForm } from '../utils/validation';

interface DraftLine {
  key: string;
  medicineId: string;
  dosage: string;
  frequency: string;
  quantity: number;
  note: string;
}

export const CreatePrescriptionPage: React.FC = () => {
  const { profile } = useAuth();
  const { medicines, loading: medsLoading } = useHospitalData();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('edit');

  const [loadingEdit, setLoadingEdit] = useState(Boolean(editId));
  const [existingItems, setExistingItems] = useState<PrescriptionItem[]>([]);
  const [editCode, setEditCode] = useState('');

  const [patientCode, setPatientCode] = useState('');
  const [patientName, setPatientName] = useState('');
  const [patientDob, setPatientDob] = useState('');
  const [patientGender, setPatientGender] = useState<PatientGender>('Nam');
  const [patientPhone, setPatientPhone] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [department, setDepartment] = useState(profile?.department || HOSPITAL_DEPARTMENTS[0]);
  const [notes, setNotes] = useState('');

  const [lines, setLines] = useState<DraftLine[]>([
    { key: 'line_1', medicineId: '', dosage: '', frequency: '', quantity: 1, note: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);

  const activeMedicines = useMemo(
    () => medicines.filter((m) => m.isActive),
    [medicines]
  );

  const medById = useMemo(() => {
    const map = new Map(medicines.map((m) => [m.id, m]));
    return map;
  }, [medicines]);

  useEffect(() => {
    if (!editId) return;
    let mounted = true;
    setLoadingEdit(true);
    getPrescriptionWithItems(editId)
      .then((res) => {
        if (!mounted) return;
        if (!res) {
          toast.error('Không tìm thấy đơn thuốc cần sửa');
          navigate('/prescriptions');
          return;
        }
        if (res.prescription.status !== 'pending') {
          toast.warning('Đơn thuốc không thể chỉnh sửa', 'Chỉ đơn đang ở trạng thái Chờ xử lý mới được chỉnh sửa.');
          navigate(`/prescriptions/${editId}`);
          return;
        }
        setEditCode(res.prescription.code);
        setPatientCode(res.prescription.patientCode);
        setPatientName(res.prescription.patientName);
        setPatientDob(res.prescription.patientDob);
        setPatientGender(res.prescription.patientGender);
        setPatientPhone(res.prescription.patientPhone);
        setDiagnosis(res.prescription.diagnosis);
        setDepartment(res.prescription.department);
        setNotes(res.prescription.notes);
        setExistingItems(res.items);
        setLines(
          res.items.map((it, idx) => ({
            key: `edit_${idx}_${it.id}`,
            medicineId: it.medicineId,
            dosage: it.dosage,
            frequency: it.frequency,
            quantity: it.quantity,
            note: it.note,
          }))
        );
      })
      .catch((err) => {
        toast.error('Lỗi tải dữ liệu đơn', extractFriendlyFirebaseError(err));
      })
      .finally(() => {
        if (mounted) setLoadingEdit(false);
      });
    return () => {
      mounted = false;
    };
  }, [editId, navigate, toast]);

  const totalQuantity = useMemo(
    () => lines.reduce((sum, l) => sum + (Number.isFinite(l.quantity) ? Math.max(0, l.quantity) : 0), 0),
    [lines]
  );

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        medicineId: '',
        dosage: '',
        frequency: '',
        quantity: 1,
        note: '',
      },
    ]);
  };

  const removeLine = (key: string) => {
    if (lines.length <= 1) {
      toast.warning('Đơn thuốc cần ít nhất 1 dòng thuốc.');
      return;
    }
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const updateLine = <K extends keyof DraftLine>(key: string, field: K, value: DraftLine[K]) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    const validationMsg = validatePrescriptionForm({
      patientCode,
      patientName,
      patientDob,
      patientGender,
      diagnosis,
      department,
      items: lines.map((l) => ({
        medicineId: l.medicineId,
        dosage: l.dosage,
        frequency: l.frequency,
        quantity: l.quantity,
      })),
    });

    if (validationMsg) {
      toast.error('Dữ liệu chưa hợp lệ', validationMsg);
      return;
    }

    const mappedItems = lines.map((l) => {
      const m = medById.get(l.medicineId)!;
      return {
        medicineId: m.id,
        medicineCode: m.code,
        medicineName: m.name,
        concentration: m.concentration,
        unit: m.unit,
        dosage: l.dosage,
        frequency: l.frequency,
        quantity: l.quantity,
        note: l.note,
      };
    });

    setSubmitting(true);
    try {
      if (editId) {
        await updatePendingPrescription(profile, editId, existingItems, {
          patientCode,
          patientName,
          patientDob,
          patientGender,
          patientPhone,
          diagnosis,
          department,
          notes,
          items: mappedItems,
        });
        toast.success('Đã cập nhật đơn thuốc', `Đơn ${editCode} đã được lưu.`);
        navigate(`/prescriptions/${editId}`);
      } else {
        const res = await createPrescription(profile, {
          patientCode,
          patientName,
          patientDob,
          patientGender,
          patientPhone,
          diagnosis,
          department,
          notes,
          items: mappedItems,
        });
        toast.success('Tạo đơn thuốc thành công', `Mã đơn: ${res.code}`);
        navigate(`/prescriptions/${res.id}`);
      }
    } catch (err) {
      toast.error('Không thể lưu đơn thuốc', extractFriendlyFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingEdit || medsLoading) {
    return <LoadingSpinner label="Đang tải biểu mẫu kê đơn và danh mục thuốc..." />;
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            aria-label="Quay lại"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {editId ? `Chỉnh sửa đơn thuốc ${editCode}` : 'Tạo đơn thuốc mới'}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Bác sĩ trực tiếp nhập thông tin bệnh nhân, chẩn đoán và liều dùng chỉ định.
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section A & B */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* A. Thông tin người bệnh */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
              A. Thông tin người bệnh
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mã bệnh nhân <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={patientCode}
                  onChange={(e) => setPatientCode(e.target.value)}
                  placeholder="VD: BN-2026001"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Họ và tên <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngày sinh <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={patientDob}
                  onChange={(e) => setPatientDob(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Giới tính <span className="text-rose-600">*</span>
                </label>
                <select
                  value={patientGender}
                  onChange={(e) => setPatientGender(e.target.value as PatientGender)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                >
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Số điện thoại liên hệ
                </label>
                <input
                  type="tel"
                  value={patientPhone}
                  onChange={(e) => setPatientPhone(e.target.value)}
                  placeholder="09xx xxx xxx"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chẩn đoán lâm sàng <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="VD: Viêm đường hô hấp trên"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
            </div>
          </div>

          {/* B. Thông tin người kê đơn */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
              B. Thông tin người kê đơn
            </h2>

            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="block text-xs text-slate-500">Mã bác sĩ</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {profile?.staffCode || '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-xs text-slate-500">Ngày kê đơn</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {formatDateOnly(new Date())}
                  </span>
                </div>
              </div>

              <div>
                <span className="block text-xs text-slate-500">Họ tên bác sĩ</span>
                <span className="font-semibold text-slate-900">{profile?.displayName}</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Khoa / Phòng kê đơn <span className="text-rose-600">*</span>
                </label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                >
                  {HOSPITAL_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  {!HOSPITAL_DEPARTMENTS.includes(department) && (
                    <option value={department}>{department}</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lời dặn chung của bác sĩ
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Lưu ý chế độ ăn uống, tái khám..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Section C: Danh sách thuốc */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">C. Danh sách thuốc kê đơn</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Chọn thuốc từ danh mục kho bệnh viện và nhập trực tiếp liều dùng, tần suất, số lượng.
              </p>
            </div>
            <button
              type="button"
              onClick={addLine}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Thêm dòng thuốc
            </button>
          </div>

          <div className="space-y-4">
            {lines.map((line, index) => {
              const selectedMed = line.medicineId ? medById.get(line.medicineId) : undefined;
              return (
                <div
                  key={line.key}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 font-mono-tabular">
                      Thuốc #{index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeLine(line.key)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Xóa dòng
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-5">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Tên thuốc <span className="text-rose-600">*</span>
                      </label>
                      <select
                        required
                        value={line.medicineId}
                        onChange={(e) => updateLine(line.key, 'medicineId', e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      >
                        <option value="">-- Chọn thuốc trong kho --</option>
                        {activeMedicines.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.concentration}) — Tồn: {m.stockQuantity} {m.unit}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Mã thuốc · Hàm lượng · ĐVT
                      </label>
                      <div className="px-3 py-2 text-xs bg-slate-100 border border-slate-200 rounded-lg text-slate-700 font-mono-tabular truncate">
                        {selectedMed
                          ? `${selectedMed.code} · ${selectedMed.concentration} · ${selectedMed.unit}`
                          : 'Chưa chọn thuốc'}
                      </div>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Số lượng <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={line.quantity}
                        onChange={(e) => updateLine(line.key, 'quantity', Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Tồn kho hiện tại
                      </label>
                      <div
                        className={`px-3 py-2 text-xs font-mono-tabular font-semibold rounded-lg border ${
                          !selectedMed
                            ? 'bg-slate-100 border-slate-200 text-slate-500'
                            : selectedMed.stockQuantity < line.quantity
                              ? 'bg-rose-50 border-rose-200 text-rose-700'
                              : 'bg-teal-50 border-teal-200 text-teal-700'
                        }`}
                      >
                        {selectedMed ? `${selectedMed.stockQuantity} ${selectedMed.unit}` : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Liều dùng (Bác sĩ nhập) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={line.dosage}
                        onChange={(e) => updateLine(line.key, 'dosage', e.target.value)}
                        placeholder="VD: 1 viên/lần"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Tần suất sử dụng <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={line.frequency}
                        onChange={(e) => updateLine(line.key, 'frequency', e.target.value)}
                        placeholder="VD: 2 lần/ngày (Sáng - Tối)"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Ghi chú cách dùng
                      </label>
                      <input
                        type="text"
                        value={line.note}
                        onChange={(e) => updateLine(line.key, 'note', e.target.value)}
                        placeholder="VD: Uống sau ăn 30 phút"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-200">
            <div className="text-sm text-slate-600">
              Tổng số loại thuốc: <strong className="font-mono-tabular text-slate-900">{lines.length}</strong>
              <span className="mx-2 text-slate-300">·</span>
              Tổng số lượng kê đơn:{' '}
              <strong className="font-mono-tabular text-sky-700 text-base">{totalQuantity}</strong>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/prescriptions')}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {submitting ? 'Đang lưu đơn...' : editId ? 'Lưu thay đổi' : 'Lưu & Phát hành đơn thuốc'}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ClipboardCheck,
  FileSearch,
  KeyRound,
  Pill,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { PrescriptionStatusText } from '../components/StatusText';
import {
  lookupPrescriptionViaCloudFunction,
  type PatientLookupResult,
} from '../services/patientLookupService';
import { formatDateTime } from '../utils/format';

function getLookupErrorMessage(err: unknown): string {
  if (err && typeof err === 'object') {
    const code = 'code' in err ? String((err as { code?: unknown }).code) : '';
    const message = 'message' in err ? String((err as { message?: unknown }).message) : '';
    if (code.includes('not-found')) {
      return 'Không tìm thấy đơn thuốc khớp với Mã đơn thuốc và Mã bệnh nhân đã nhập.';
    }
    if (code.includes('permission-denied')) {
      return 'Mã tra cứu bảo mật không chính xác. Vui lòng kiểm tra lại trên phiếu in.';
    }
    if (code.includes('invalid-argument')) {
      return message || 'Thông tin tra cứu chưa đầy đủ hoặc sai định dạng.';
    }
    if (
      code.includes('unavailable') ||
      code.includes('internal') ||
      message.toLowerCase().includes('fetch') ||
      message.toLowerCase().includes('cors')
    ) {
      return 'Không thể kết nối Cloud Function tra cứu. Vui lòng kiểm tra kết nối mạng hoặc đảm bảo Cloud Functions đã được triển khai trên Firebase.';
    }
    if (message) return message;
  }
  return 'Tra cứu không thành công. Vui lòng thử lại sau.';
}

export const PatientLookupPage: React.FC = () => {
  const [prescriptionCode, setPrescriptionCode] = useState('');
  const [patientCode, setPatientCode] = useState('');
  const [lookupCode, setLookupCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PatientLookupResult | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanRx = prescriptionCode.trim().toUpperCase();
    const cleanPatient = patientCode.trim().toUpperCase();
    const cleanLookup = lookupCode.trim().toUpperCase();

    if (!cleanRx || !cleanPatient || cleanLookup.length < 6) {
      setError('Vui lòng nhập đầy đủ Mã đơn thuốc, Mã bệnh nhân và Mã tra cứu (ít nhất 6 ký tự).');
      return;
    }

    setLoading(true);
    try {
      const data = await lookupPrescriptionViaCloudFunction({
        prescriptionCode: cleanRx,
        patientCode: cleanPatient,
        lookupCode: cleanLookup,
      });
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(getLookupErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Hospital Header */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/hospital_emblem_1797348746315.jpg"
              alt="Logo Bệnh viện Đa khoa Quốc tế An Lão"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg border border-slate-200 object-cover"
            />
            <div>
              <p className="text-sm font-extrabold text-slate-900">AN LAO HOSPITAL</p>
              <p className="text-xs text-sky-700">Cổng tra cứu đơn thuốc dành cho Bệnh nhân</p>
            </div>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-sky-700 bg-slate-100 hover:bg-sky-50 rounded-lg transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Đăng nhập nhân sự
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-8 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <FileSearch className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Tra cứu thông tin đơn thuốc</h1>
              <p className="text-sm text-slate-500 mt-1">
                Nhập chính xác 3 thông tin xác minh được in trên phiếu khám để kiểm tra trạng thái cấp phát và hướng dẫn sử dụng thuốc.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mã đơn thuốc
              </label>
              <div className="relative">
                <ClipboardCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={prescriptionCode}
                  onChange={(e) => setPrescriptionCode(e.target.value)}
                  placeholder="VD: DT2025-001"
                  className="w-full pl-9 pr-3 py-2.5 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mã bệnh nhân
              </label>
              <div className="relative">
                <UserRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={patientCode}
                  onChange={(e) => setPatientCode(e.target.value)}
                  placeholder="VD: BN-10294"
                  className="w-full pl-9 pr-3 py-2.5 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mã tra cứu bảo mật
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value)}
                  placeholder="8 ký tự trên đơn in"
                  className="w-full pl-9 pr-3 py-2.5 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
            </div>

            <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Xác thực trực tiếp qua máy chủ Cloud Functions — không công khai danh sách đơn thuốc.
                </span>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loading ? 'Đang xác minh...' : 'Tra cứu đơn thuốc'}
              </button>
            </div>
          </form>

          {error && (
            <div className="mt-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed">
              {error}
            </div>
          )}
        </div>

        {/* Result Card */}
        {result && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">Đơn thuốc điện tử</p>
                <p className="text-lg font-bold font-mono-tabular text-slate-900">
                  {result.prescription.code}
                </p>
              </div>
              <PrescriptionStatusText status={result.prescription.status} />
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                <div>
                  <span className="text-xs text-slate-500 block">Bệnh nhân</span>
                  <span className="font-semibold text-slate-900">
                    {result.prescription.patientName}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Mã bệnh nhân</span>
                  <span className="font-mono-tabular font-medium text-slate-800">
                    {result.prescription.patientCode}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Khoa điều trị</span>
                  <span className="font-medium text-slate-800">{result.prescription.department}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Bác sĩ kê đơn</span>
                  <span className="font-medium text-slate-800">{result.prescription.doctorName}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Thời gian kê đơn</span>
                  <span className="font-mono-tabular text-slate-700">
                    {result.prescription.prescribedAtIso
                      ? formatDateTime(new Date(result.prescription.prescribedAtIso))
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Thời gian cấp phát</span>
                  <span className="font-mono-tabular text-slate-700">
                    {result.prescription.dispensedAtIso
                      ? formatDateTime(new Date(result.prescription.dispensedAtIso))
                      : 'Chưa cấp phát'}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-sm">
                <p>
                  <span className="font-semibold text-slate-700">Chẩn đoán: </span>
                  <span className="text-slate-900">{result.prescription.diagnosis}</span>
                </p>
                {result.prescription.notes && (
                  <p>
                    <span className="font-semibold text-slate-700">Lời dặn bác sĩ: </span>
                    <span className="text-slate-700">{result.prescription.notes}</span>
                  </p>
                )}
                {result.prescription.pharmacistNote && (
                  <p>
                    <span className="font-semibold text-slate-700">Ghi chú dược sĩ: </span>
                    <span className="text-slate-700">{result.prescription.pharmacistNote}</span>
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-3">
                  <Pill className="w-4 h-4 text-sky-600" />
                  Danh mục thuốc trong đơn ({result.items.length})
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">#</th>
                        <th className="px-4 py-2.5 font-semibold">Tên thuốc & Hàm lượng</th>
                        <th className="px-4 py-2.5 font-semibold">Liều dùng & Cách dùng</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Kê đơn</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Đã cấp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.items.map((item, idx) => (
                        <tr key={`${item.medicineName}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono-tabular text-slate-500">{idx + 1}</td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{item.medicineName}</p>
                            <p className="text-slate-500">{item.concentration}</p>
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            <p className="font-medium">{item.dosage}</p>
                            <p className="text-slate-500">{item.frequency}</p>
                            {item.note && <p className="text-slate-500 italic mt-0.5">{item.note}</p>}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-slate-900">
                            {item.quantity} {item.unit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-emerald-700">
                            {item.dispensedQuantity} {item.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

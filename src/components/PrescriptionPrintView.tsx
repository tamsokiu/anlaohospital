import React from 'react';
import { PRESCRIPTION_STATUS_LABELS, type Prescription, type PrescriptionItem } from '../types';
import { formatDateOnly, formatDateTime } from '../utils/format';

interface PrescriptionPrintViewProps {
  prescription: Prescription;
  items: PrescriptionItem[];
}

export const PrescriptionPrintView: React.FC<PrescriptionPrintViewProps> = ({
  prescription,
  items,
}) => {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-8 print-container text-slate-900">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold tracking-wider text-sky-700 uppercase">
            Bệnh viện Đa khoa Quốc tế An Lão
          </p>
          <h2 className="text-xl font-bold text-slate-900 mt-1">ĐƠN THUỐC ĐIỆN TỬ NỘI BỘ</h2>
          <p className="text-xs text-slate-500 mt-1">
            Số 189 Hoàng Thiết Tâm, Kiến An / An Lão, Hải Phòng · Khoa Dược Lâm sàng
          </p>
        </div>
        <div className="sm:text-right">
          <p className="text-xs text-slate-500">Mã đơn thuốc</p>
          <p className="text-base font-bold font-mono-tabular text-slate-900">{prescription.code}</p>
          {prescription.lookupCode && (
            <p className="text-xs text-slate-600 font-mono-tabular mt-0.5">
              Mã tra cứu BN: <strong className="text-sky-700">{prescription.lookupCode}</strong>
            </p>
          )}
          <p className="text-xs text-slate-500 mt-1">
            Trạng thái: <strong className="text-slate-800">{PRESCRIPTION_STATUS_LABELS[prescription.status]}</strong>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-5 border-b border-slate-200 text-sm">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-500">A. Thông tin người bệnh</p>
          <p>
            <span className="text-slate-500">Họ và tên:</span>{' '}
            <strong className="text-slate-900">{prescription.patientName}</strong>
          </p>
          <p className="font-mono-tabular">
            <span className="text-slate-500 font-sans">Mã bệnh nhân:</span> {prescription.patientCode}
            <span className="mx-2 text-slate-300">·</span>
            <span className="text-slate-500 font-sans">Ngày sinh:</span> {formatDateOnly(prescription.patientDob)}
            <span className="mx-2 text-slate-300">·</span>
            {prescription.patientGender}
          </p>
          <p>
            <span className="text-slate-500">Liên hệ:</span> {prescription.patientPhone || 'Không có'}
          </p>
          <p>
            <span className="text-slate-500">Chẩn đoán:</span>{' '}
            <span className="font-medium text-slate-900">{prescription.diagnosis}</span>
          </p>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-500">B. Thông tin kê đơn & Cấp phát</p>
          <p>
            <span className="text-slate-500">Bác sĩ kê đơn:</span>{' '}
            <strong className="text-slate-900">{prescription.doctorName}</strong> ({prescription.doctorCode})
          </p>
          <p>
            <span className="text-slate-500">Khoa / Phòng:</span> {prescription.department}
          </p>
          <p className="font-mono-tabular">
            <span className="text-slate-500 font-sans">Ngày kê đơn:</span> {formatDateTime(prescription.prescribedAt)}
          </p>
          {prescription.dispensedByName && (
            <p>
              <span className="text-slate-500">Dược sĩ cấp phát:</span> {prescription.dispensedByName}{' '}
              ({formatDateTime(prescription.dispensedAt)})
            </p>
          )}
        </div>
      </div>

      <div className="py-5">
        <p className="text-xs font-semibold text-slate-500 mb-3">C. Chi tiết thuốc chỉ định</p>
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-3 w-10">STT</th>
                <th className="py-2.5 px-3">Tên thuốc / Hàm lượng</th>
                <th className="py-2.5 px-3">Liều dùng & Tần suất</th>
                <th className="py-2.5 px-3 text-right">SL kê</th>
                <th className="py-2.5 px-3 text-right">SL đã cấp</th>
                <th className="py-2.5 px-3">ĐVT</th>
                <th className="py-2.5 px-3">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item, idx) => (
                <tr key={item.id}>
                  <td className="py-2.5 px-3 font-mono-tabular text-slate-500">{idx + 1}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900">{item.medicineName}</div>
                    <div className="text-xs text-slate-500 font-mono-tabular">
                      {item.medicineCode} · {item.concentration}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700">
                    <div>{item.dosage}</div>
                    <div className="text-xs text-slate-500">{item.frequency}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold">{item.quantity}</td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-teal-700">
                    {item.dispensedQuantity}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{item.unit}</td>
                  <td className="py-2.5 px-3 text-xs text-slate-600">{item.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {(prescription.notes || prescription.pharmacistNote) && (
          <div className="mt-4 space-y-1 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            {prescription.notes && (
              <p>
                <strong className="text-slate-800">Lời dặn của bác sĩ:</strong> {prescription.notes}
              </p>
            )}
            {prescription.pharmacistNote && (
              <p>
                <strong className="text-slate-800">Ghi chú cấp phát (Khoa Dược):</strong> {prescription.pharmacistNote}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-8 pt-6 mt-4 border-t border-slate-200 text-center text-xs">
        <div>
          <p className="font-semibold text-slate-800">BÁC SĨ KÊ ĐƠN</p>
          <p className="text-slate-400 mt-1">(Ký và ghi rõ họ tên)</p>
          <p className="font-semibold text-slate-900 mt-12">{prescription.doctorName}</p>
        </div>
        <div>
          <p className="font-semibold text-slate-800">DƯỢC SĨ CẤP PHÁT</p>
          <p className="text-slate-400 mt-1">(Ký và xác nhận giao thuốc)</p>
          <p className="font-semibold text-slate-900 mt-12">
            {prescription.dispensedByName || '.................................'}
          </p>
        </div>
      </div>
    </div>
  );
};

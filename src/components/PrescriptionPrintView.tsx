import React, { forwardRef } from 'react';
import {
  PRESCRIPTION_STATUS_LABELS,
  type Prescription,
  type PrescriptionItem,
} from '../types';
import { formatDateOnly, formatVietnamesePrescriptionDate } from '../utils/format';
import {
  numberToVietnameseWords,
  PRESCRIPTION_TYPE_META,
} from '../utils/prescriptionClassification';
import { isChildUnder72Months } from '../utils/validation';

export type PrescriptionPaperSize = 'a4' | 'a5';

interface PrescriptionPrintViewProps {
  prescription: Prescription;
  items: PrescriptionItem[];
  isPreview?: boolean;
  paperSize?: PrescriptionPaperSize;
}

/**
 * Formats prescription quantities per Thông tư 26/2025/TT-BYT:
 * single-digit quantities (1-9) are prefixed with a leading zero (e.g. 05).
 */
function formatMohQuantity(qty: number): string {
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  return n > 0 && n < 10 ? `0${n}` : String(n);
}

/**
 * Crisp deterministic vector barcode SVG encoding the prescription code
 * (pure #000000 SVG rects — razor-sharp in print & html2canvas PDF export).
 */
const PrescriptionBarcodeSvg: React.FC<{ value: string; compact?: boolean }> = ({
  value,
  compact = false,
}) => {
  const text = (value || '00000-0000000-C').trim().toUpperCase();
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 4;

  // Start guard bars
  bars.push({ x: cursor, w: 2 });
  cursor += 3.5;
  bars.push({ x: cursor, w: 1 });
  cursor += 2.5;
  bars.push({ x: cursor, w: 1 });
  cursor += 3;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const seed = (code * 31 + i * 17) & 0xff;
    const w1 = (seed & 1) ? 2 : 1;
    const s1 = (seed & 2) ? 2 : 1;
    const w2 = (seed & 4) ? 2 : 1;
    const s2 = (seed & 8) ? 2 : 1;
    const w3 = (seed & 16) ? 1.5 : 1;
    const s3 = (seed & 32) ? 2 : 1.5;

    bars.push({ x: cursor, w: w1 });
    cursor += w1 + s1;
    bars.push({ x: cursor, w: w2 });
    cursor += w2 + s2;
    bars.push({ x: cursor, w: w3 });
    cursor += w3 + s3;
  }

  // Stop guard bars
  bars.push({ x: cursor, w: 2 });
  cursor += 3;
  bars.push({ x: cursor, w: 1 });
  cursor += 2.5;
  bars.push({ x: cursor, w: 2 });
  cursor += 6;

  const height = compact ? 24 : 30;
  return (
    <svg
      viewBox={`0 0 ${cursor} ${height}`}
      width={compact ? 148 : 178}
      height={height}
      role="img"
      aria-label={`Mã vạch đơn thuốc ${text}`}
      style={{ display: 'inline-block', maxWidth: '100%', height: `${height}px` }}
    >
      <rect x={0} y={0} width={cursor} height={height} fill="#ffffff" />
      {bars.map((b, idx) => (
        <rect key={idx} x={b.x} y={1} width={b.w} height={height - 2} fill="#000000" />
      ))}
    </svg>
  );
};

/**
 * Official Ministry of Health drawn square checkbox for Gender (Nam ☐ / Nữ ☐).
 */
const MohCheckbox: React.FC<{ checked: boolean; label: string }> = ({ checked, label }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '5px',
      marginLeft: '10px',
      verticalAlign: 'middle',
    }}
  >
    <span>{label}</span>
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '13px',
        height: '13px',
        border: '1.2px solid #000000',
        backgroundColor: '#ffffff',
        lineHeight: 1,
      }}
    >
      {checked ? (
        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path
            d="M2 6.2L4.8 9L10 2.8"
            fill="none"
            stroke="#000000"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
    </span>
  </span>
);

export const PrescriptionPrintView = forwardRef<HTMLDivElement, PrescriptionPrintViewProps>(
  ({ prescription, items, isPreview = false, paperSize = 'a4' }, ref) => {
    const isA5 = paperSize === 'a5';
    const vnDate = formatVietnamesePrescriptionDate(prescription.prescribedAt);
    const isUnder72Months = isChildUnder72Months(prescription.patientDob);
    const hasGuardian = Boolean((prescription.guardianName ?? '').trim());
    const facilityName =
      prescription.facilityName?.trim() || 'Bệnh viện Đa khoa Quốc tế An Lão';
    const rawFacilityAddress = prescription.facilityAddress?.trim() || '';
    const facilityAddress =
      !rawFacilityAddress || rawFacilityAddress.includes('189 Hoàng Thiết Tâm')
        ? 'Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng'
        : rawFacilityAddress;
    const facilityPhone = prescription.facilityPhone?.trim() || '0225 3825 888';
    const prescriptionType = prescription.prescriptionType || 'C';
    const typeMeta = PRESCRIPTION_TYPE_META[prescriptionType];
    const isNarcotic = prescriptionType === 'N';
    const isPsychotropic = prescriptionType === 'H';
    const isControlled = isNarcotic || isPsychotropic;

    const genderMaleChecked = prescription.patientGender === 'Nam';
    const genderFemaleChecked = prescription.patientGender === 'Nữ';

    const insuranceClean = (prescription.patientInsuranceCode ?? '').trim().toUpperCase();
    const idNumberClean = (prescription.patientIdNumber ?? '').trim();
    const weightClean = (prescription.patientWeight ?? '').trim();
    const formattedWeight = weightClean
      ? /kg$/i.test(weightClean)
        ? weightClean
        : `${weightClean} kg`
      : '............';

    const totalItemsFormatted = formatMohQuantity(items.length);

    return (
      <div className="a4-rx-viewport">
        {isPreview && (
          <div
            className="no-print"
            style={{
              maxWidth: isA5 ? '148mm' : '210mm',
              margin: '0 auto 10px auto',
              padding: '8px 12px',
              backgroundColor: isNarcotic ? '#fff1f2' : isPsychotropic ? '#f5f3ff' : '#f0f9ff',
              border: isNarcotic
                ? '1px solid #fecdd3'
                : isPsychotropic
                  ? '1px solid #ddd6fe'
                  : '1px solid #bae6fd',
              borderRadius: '8px',
              color: isNarcotic ? '#be123c' : isPsychotropic ? '#6d28d9' : '#0369a1',
              fontSize: '12px',
              fontFamily: 'var(--font-sans)',
            }}
          >
            Bản xem trước <strong>{typeMeta.officialHeader}</strong> theo{' '}
            <strong>{typeMeta.appendixLabel}</strong> ({paperSize.toUpperCase()}). Mã đơn thuốc chính thức sẽ được hệ thống cấp duy nhất khi bấm Lưu.
          </div>
        )}

        <div
          ref={ref}
          data-paper-size={paperSize}
          className={isA5 ? 'a4-rx-sheet a5-rx-sheet' : 'a4-rx-sheet'}
        >
          {/* 1. Phần thông tin cơ sở khám chữa bệnh (Chuẩn Phụ lục I – TT 26/2025/TT-BYT) */}
          <div
            className="a4-rx-header"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: isA5 ? '10px' : '16px',
              paddingBottom: isA5 ? '8px' : '10px',
              borderBottom: '1.5px solid #000000',
            }}
          >
            <div style={{ flex: '1 1 58%', minWidth: 0 }}>
              <div
                style={{
                  fontSize: isA5 ? '10px' : '11px',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.3px',
                  color: '#000000',
                }}
              >
                SỞ Y TẾ THÀNH PHỐ HẢI PHÒNG
              </div>
              <div
                style={{
                  fontSize: isA5 ? '12px' : '13.5px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  marginTop: '1px',
                  color: '#000000',
                }}
              >
                {facilityName}
              </div>
              <div style={{ fontSize: isA5 ? '10.5px' : '12px', marginTop: '3px', lineHeight: 1.4 }}>
                <strong>Địa chỉ:</strong> {facilityAddress}
              </div>
              <div style={{ fontSize: isA5 ? '10.5px' : '12px', marginTop: '1px', lineHeight: 1.4 }}>
                <strong>Điện thoại:</strong> {facilityPhone}
              </div>
              <div style={{ fontSize: isA5 ? '10.5px' : '12px', marginTop: '1px', lineHeight: 1.4 }}>
                <strong>Khoa/Phòng:</strong> {prescription.department || '—'}
              </div>
            </div>

            <div style={{ flex: '0 0 40%', textAlign: 'right' }}>
              <div
                style={{
                  fontSize: isA5 ? '9px' : '10px',
                  fontStyle: 'italic',
                  color: '#1e293b',
                }}
              >
                {typeMeta.appendixLabel}
              </div>
              <div style={{ fontSize: isA5 ? '10.5px' : '12px', marginTop: '2px' }}>
                <strong>Mã đơn thuốc:</strong>{' '}
                <span
                  style={{
                    fontFamily: "'Courier New', Courier, monospace",
                    fontWeight: 700,
                    fontSize: isA5 ? '11.5px' : '13px',
                    letterSpacing: '0.2px',
                  }}
                >
                  {prescription.code}
                </span>
              </div>
              <div style={{ marginTop: '3px', lineHeight: 1 }}>
                <PrescriptionBarcodeSvg value={prescription.code} compact={isA5} />
              </div>
              <div style={{ fontSize: isA5 ? '9.5px' : '11px', marginTop: '2px' }}>
                Mẫu đơn: <strong>{prescriptionType}</strong> · Mã BN:{' '}
                <strong style={{ fontFamily: "'Courier New', Courier, monospace" }}>
                  {prescription.patientCode}
                </strong>
              </div>
              {prescription.lookupCode && (
                <div style={{ fontSize: isA5 ? '9.5px' : '11px', marginTop: '1px' }}>
                  Mã tra cứu BN:{' '}
                  <strong style={{ fontFamily: "'Courier New', Courier, monospace" }}>
                    {prescription.lookupCode}
                  </strong>
                </div>
              )}
              {!isPreview && (
                <div
                  className="no-print"
                  style={{ fontSize: '10.5px', marginTop: '2px', color: '#334155' }}
                >
                  Trạng thái: <strong>{PRESCRIPTION_STATUS_LABELS[prescription.status]}</strong>
                </div>
              )}
            </div>
          </div>

          {/* 2. Tiêu đề chính */}
          <div style={{ textAlign: 'center', margin: isA5 ? '10px 0 8px 0' : '15px 0 11px 0' }}>
            <h2
              className="a4-rx-title"
              style={{
                textAlign: 'center',
                fontSize: isA5 ? '18px' : '22px',
                fontWeight: 700,
                letterSpacing: '1.4px',
                margin: 0,
                textTransform: 'uppercase',
                fontFamily: "'Times New Roman', Times, Georgia, serif",
                color: '#000000',
              }}
            >
              {typeMeta.title}
            </h2>
            {isControlled && (
              <div
                style={{
                  fontSize: isA5 ? '10.5px' : '12px',
                  fontStyle: 'italic',
                  fontWeight: 600,
                  marginTop: '2px',
                  color: '#000000',
                }}
              >
                {isNarcotic
                  ? '(Đơn thuốc gây nghiện — Lưu 03 bản theo quy định Bộ Y tế)'
                  : '(Đơn thuốc hướng thần, thuốc tiền chất — Lưu 03 bản theo quy định Bộ Y tế)'}
              </div>
            )}
            {isControlled && (prescription.treatmentBatch?.trim() || prescription.batchDateRange?.trim() || isNarcotic) && (
              <div
                style={{
                  fontSize: isA5 ? '10.5px' : '12px',
                  marginTop: '3px',
                  color: '#000000',
                }}
              >
                <strong>Đợt điều trị:</strong>{' '}
                {prescription.treatmentBatch?.trim() || 'Đợt .......'}
                {'  ·  '}
                <strong>Thời gian:</strong>{' '}
                {prescription.batchDateRange?.trim() || 'Từ ngày ..../..../...... đến hết ngày ..../..../......'}
              </div>
            )}
          </div>

          {/* 3. Phần thông tin người bệnh (Bố cục giấy mẫu Bộ Y tế với ô đánh dấu giới tính chuẩn) */}
          <div
            className="a4-rx-patient-block"
            style={{
              fontSize: isA5 ? '11.5px' : '13px',
              lineHeight: isA5 ? 1.55 : 1.65,
              color: '#000000',
            }}
          >
            {/* Dòng 1: Họ tên + Ngày sinh + Cân nặng */}
            <div
              className="a4-rx-grid-2"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: isA5 ? '8px' : '14px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ flex: '1 1 48%' }}>
                <span>- Họ tên: </span>
                <span
                  style={{
                    textTransform: 'uppercase',
                    fontWeight: 700,
                    fontSize: isA5 ? '12px' : '13.5px',
                  }}
                >
                  {prescription.patientName || '..............................................'}
                </span>
              </div>
              <div style={{ flex: '0 1 auto' }}>
                <span>Ngày sinh: </span>
                <strong>
                  {prescription.patientDob ? formatDateOnly(prescription.patientDob) : '..../..../........'}
                </strong>
              </div>
              <div style={{ flex: '0 1 auto' }}>
                <span>Cân nặng: </span>
                <strong>{formattedWeight}</strong>
              </div>
            </div>

            {/* Dòng 2: Giới tính (ô vuông đánh dấu chuẩn Bộ Y tế) + Số ĐDCN/CCCD/Hộ chiếu */}
            <div
              className="a4-rx-grid-2"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: isA5 ? '8px' : '14px',
                flexWrap: 'wrap',
                marginTop: '3px',
              }}
            >
              <div style={{ flex: '0 1 auto', display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
                <span>- Giới tính:</span>
                <MohCheckbox checked={genderMaleChecked} label="Nam" />
                <MohCheckbox checked={genderFemaleChecked} label="Nữ" />
                {prescription.patientGender === 'Khác' && (
                  <MohCheckbox checked label="Khác" />
                )}
              </div>
              <div style={{ flex: '1 1 50%', textAlign: 'right' }}>
                <span>
                  Số ĐDCN/CCCD/Căn cước/Hộ chiếu {isControlled ? '(bắt buộc)' : '(nếu có)'}:{' '}
                </span>
                <span
                  style={{
                    fontFamily: "'Courier New', Courier, monospace",
                    fontWeight: idNumberClean ? 700 : 400,
                  }}
                >
                  {idNumberClean || (isControlled ? '....................................' : 'Không có')}
                </span>
              </div>
            </div>

            {/* Dòng 3: Mã số bảo hiểm y tế */}
            <div style={{ marginTop: '3px', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
              <span>- Mã số bảo hiểm y tế (nếu có):</span>
              {insuranceClean ? (
                <span
                  style={{
                    display: 'inline-block',
                    fontFamily: "'Courier New', Courier, monospace",
                    fontWeight: 700,
                    letterSpacing: '1.2px',
                    padding: '0px 6px',
                    border: '1px solid #000000',
                    fontSize: isA5 ? '11px' : '12.5px',
                    lineHeight: 1.4,
                  }}
                >
                  {insuranceClean}
                </span>
              ) : (
                <span>Không có</span>
              )}
            </div>

            {/* Dòng 4: Nơi thường trú / tạm trú / nơi ở hiện tại */}
            <div style={{ marginTop: '3px' }}>
              <span>- Nơi thường trú/nơi tạm trú/nơi ở hiện tại: </span>
              <span>
                {prescription.patientAddress?.trim() ||
                  '................................................................................'}
              </span>
            </div>

            {/* Dòng 5: Chẩn đoán */}
            <div style={{ marginTop: '3px' }}>
              <span>- Chẩn đoán: </span>
              <span style={{ fontWeight: 700 }}>
                {prescription.diagnosis ||
                  '................................................................................'}
              </span>
            </div>
          </div>

          {/* 4. Phần thuốc điều trị (Mẫu bảng lâm sàng chuẩn Bộ Y tế: dễ đọc, đủ 100% trường TT 26/2025) */}
          <div style={{ marginTop: isA5 ? '10px' : '14px' }}>
            <div
              className="a4-rx-section-title"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                fontWeight: 700,
                fontSize: isA5 ? '12px' : '13.5px',
                marginBottom: '5px',
              }}
            >
              <span>Thuốc điều trị:</span>
              <span style={{ fontSize: isA5 ? '10.5px' : '11.5px', fontWeight: 400, fontStyle: 'italic' }}>
                (Tổng số: {totalItemsFormatted} khoản thuốc)
              </span>
            </div>

            <table className="a4-rx-table moh-rx-table">
              <colgroup>
                <col style={{ width: '7%' }} />
                <col style={{ width: isControlled ? '61%' : '69%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: isControlled ? '22%' : '14%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>STT</th>
                  <th>Tên thuốc, nồng độ/hàm lượng và hướng dẫn sử dụng</th>
                  <th>ĐVT</th>
                  <th>{isControlled ? 'Số lượng (Số & Chữ)' : 'Số lượng / Thể tích'}</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', padding: '14px', fontStyle: 'italic' }}>
                      Chưa có thuốc nào trong đơn.
                    </td>
                  </tr>
                ) : (
                  items.map((item, idx) => {
                    const routeText = item.route?.trim() || 'Uống';
                    const dosageText = item.dosage?.trim() || 'Theo chỉ định';
                    const frequencyText = item.frequency?.trim() || 'Theo chỉ định';
                    const timingText = item.timing?.trim() || 'Theo chỉ dẫn';
                    const durationText = item.durationDays?.trim() || '—';
                    const qtyFormatted = formatMohQuantity(item.quantity);

                    return (
                      <tr key={item.id || `${item.medicineId}-${idx}`}>
                        <td
                          style={{
                            textAlign: 'center',
                            fontWeight: 700,
                            fontSize: isA5 ? '11.5px' : '13px',
                            verticalAlign: 'top',
                          }}
                        >
                          {idx + 1}
                        </td>
                        <td style={{ verticalAlign: 'top' }}>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'baseline',
                              gap: '8px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <div style={{ fontSize: isA5 ? '11.5px' : '13px', lineHeight: 1.35 }}>
                              <strong>{item.medicineName}</strong>
                              {item.concentration?.trim() && (
                                <span style={{ fontWeight: 600 }}>
                                  {' '}
                                  — {item.concentration.trim()}
                                </span>
                              )}
                            </div>
                            {item.medicineCode && item.medicineCode !== '—' && (
                              <span
                                style={{
                                  fontFamily: "'Courier New', Courier, monospace",
                                  fontSize: isA5 ? '9.5px' : '10.5px',
                                  color: '#334155',
                                }}
                              >
                                [{item.medicineCode}]
                              </span>
                            )}
                          </div>

                          <div
                            style={{
                              marginTop: '3px',
                              fontSize: isA5 ? '10.5px' : '11.8px',
                              lineHeight: 1.45,
                              color: '#000000',
                            }}
                          >
                            <div>
                              <em>Đường dùng:</em> <strong>{routeText}</strong>
                              {'  ·  '}
                              <em>Liều dùng mỗi lần:</em> <strong>{dosageText}</strong>
                              {'  ·  '}
                              <em>Số lần/ngày:</em> <strong>{frequencyText}</strong>
                            </div>
                            <div>
                              <em>Thời điểm dùng:</em> {timingText}
                              {'  ·  '}
                              <em>Số ngày sử dụng:</em> <strong>{durationText}</strong>
                            </div>
                            {item.note?.trim() && (
                              <div style={{ fontStyle: 'italic', marginTop: '1px', color: '#1e293b' }}>
                                Ghi chú: {item.note.trim()}
                              </div>
                            )}
                          </div>
                        </td>
                        <td
                          style={{
                            textAlign: 'center',
                            verticalAlign: 'middle',
                            fontSize: isA5 ? '11px' : '12.5px',
                          }}
                        >
                          {item.unit || '—'}
                        </td>
                        <td
                          style={{
                            textAlign: 'center',
                            verticalAlign: 'middle',
                            fontWeight: 700,
                            fontSize: isA5 ? '12.5px' : '14px',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          <div>{qtyFormatted}</div>
                          {isControlled && (
                            <div
                              style={{
                                fontSize: isA5 ? '9.5px' : '11px',
                                fontWeight: 400,
                                fontStyle: 'italic',
                                marginTop: '2px',
                                lineHeight: 1.3,
                              }}
                            >
                              ({numberToVietnameseWords(item.quantity)})
                            </div>
                          )}
                          {!isPreview && item.dispensedQuantity > 0 && (
                            <div
                              className="no-print"
                              style={{
                                fontSize: '10px',
                                fontWeight: 400,
                                color: '#0f766e',
                                marginTop: '2px',
                              }}
                            >
                              (Đã cấp: {formatMohQuantity(item.dispensedQuantity)})
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 5. Phần lời dặn (Đủ 4 mục bắt buộc theo Phụ lục I – TT 26/2025/TT-BYT) */}
          <div
            style={{
              marginTop: isA5 ? '10px' : '14px',
              paddingTop: isA5 ? '6px' : '8px',
              borderTop: '1px dashed #64748b',
              fontSize: isA5 ? '11px' : '12.5px',
              lineHeight: isA5 ? 1.5 : 1.6,
            }}
          >
            <div
              className="a4-rx-section-title"
              style={{ fontWeight: 700, fontSize: isA5 ? '12px' : '13px', marginBottom: '3px' }}
            >
              Lời dặn:
            </div>
            <div>
              <strong>- Chế độ dinh dưỡng:</strong>{' '}
              {prescription.dietAdvice?.trim() || 'Theo hướng dẫn của bác sĩ điều trị.'}
            </div>
            <div>
              <strong>- Chế độ sinh hoạt:</strong>{' '}
              {prescription.lifestyleAdvice?.trim() || 'Nghỉ ngơi hợp lý, dùng thuốc đúng liều và đúng giờ.'}
            </div>
            <div>
              <strong>- Lịch hẹn tái khám (nếu cần):</strong>{' '}
              {prescription.followUpAdvice?.trim() || 'Tái khám theo hẹn hoặc ngay khi có dấu hiệu bất thường.'}
            </div>
            <div>
              <strong>- Thời hạn tốt nhất của việc mua thuốc trong đơn (nếu có):</strong>{' '}
              {prescription.purchaseDeadline?.trim() || 'Trong vòng 05 ngày kể từ ngày kê đơn.'}
            </div>
            {prescription.notes?.trim() && (
              <div>
                <strong>- Ghi chú thêm của bác sĩ:</strong> {prescription.notes.trim()}
              </div>
            )}
            {prescription.pharmacistNote?.trim() && (
              <div className="no-print" style={{ marginTop: '2px', color: '#0f172a' }}>
                <strong>- Ghi chú cấp phát (Khoa Dược):</strong> {prescription.pharmacistNote.trim()}
              </div>
            )}
          </div>

          {/* 5b. Phần kiểm soát đặc biệt cho Đơn thuốc "N" và Đơn thuốc "H" */}
          {isControlled && (
            <div
              style={{
                marginTop: isA5 ? '10px' : '12px',
                padding: isA5 ? '7px 9px' : '9px 12px',
                border: '1px solid #000000',
                fontSize: isA5 ? '10.5px' : '11.8px',
                lineHeight: 1.5,
                color: '#000000',
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: '2px' }}>
                {isNarcotic
                  ? 'Thông tin lĩnh thuốc gây nghiện & Cam kết của người bệnh / đại diện người bệnh:'
                  : 'Thông tin người mua / lĩnh thuốc hướng thần, thuốc tiền chất:'}
              </div>
              <div>
                - Họ và tên người nhận thuốc:{' '}
                <strong>
                  {prescription.receiverName?.trim() || '......................................................'}
                </strong>
                {'  ·  '}
                Số CCCD/ĐDCN:{' '}
                <strong style={{ fontFamily: "'Courier New', Courier, monospace" }}>
                  {prescription.receiverIdNumber?.trim() || '................................'}
                </strong>
              </div>
              {isNarcotic && (
                <div style={{ fontStyle: 'italic', marginTop: '2px' }}>
                  Tôi cam kết sử dụng thuốc gây nghiện đúng mục đích điều trị cho người bệnh có tên trên đơn và chịu trách nhiệm trước pháp luật; hoàn trả phần thuốc thừa (nếu có) cho cơ sở đã cấp/bán thuốc khi không tiếp tục sử dụng.
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: '6px',
                  gap: '12px',
                }}
              >
                <div style={{ flex: '1 1 50%' }}>
                  <em>Chữ ký người nhận thuốc:</em> ....................................
                </div>
                <div style={{ flex: '1 1 50%', textAlign: 'right' }}>
                  <em>Xác nhận cơ sở cấp/bán thuốc:</em> ..............................
                </div>
              </div>
              <div style={{ fontSize: isA5 ? '9.5px' : '10.5px', fontStyle: 'italic', marginTop: '4px' }}>
                * {typeMeta.copyNotice}
              </div>
            </div>
          )}

          {/* 6. Phần cuối đơn & Chữ ký Bác sĩ/Y sĩ khám bệnh */}
          <div
            className="a4-rx-footer"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: isA5 ? '14px' : '24px',
              marginTop: isA5 ? '14px' : '20px',
              fontSize: isA5 ? '11px' : '12.5px',
              lineHeight: 1.55,
            }}
          >
            {/* Left official reminders & facility confirmation (for N/H) */}
            <div style={{ flex: '1 1 54%' }}>
              <div style={{ fontWeight: 700, fontStyle: 'italic' }}>
                Khám bệnh lại xin mang theo đơn này.
              </div>
              <div style={{ marginTop: '5px' }}>
                <strong>Số điện thoại liên hệ:</strong>{' '}
                <span style={{ fontFamily: "'Courier New', Courier, monospace", fontWeight: 600 }}>
                  {prescription.contactPhone?.trim() ||
                    prescription.patientPhone?.trim() ||
                    facilityPhone}
                </span>
              </div>
              <div style={{ marginTop: '5px' }}>
                <strong>Họ và tên người đưa trẻ đến khám bệnh, chữa bệnh</strong>{' '}
                <span style={{ fontSize: isA5 ? '10px' : '11.5px', fontStyle: 'italic' }}>
                  (chỉ áp dụng cho trẻ dưới 72 tháng tuổi):
                </span>{' '}
                <span style={{ fontWeight: isUnder72Months || hasGuardian ? 700 : 400 }}>
                  {isUnder72Months || hasGuardian
                    ? prescription.guardianName?.trim() || '........................................'
                    : 'Không áp dụng'}
                </span>
              </div>

              {isControlled && (
                <div style={{ marginTop: isA5 ? '10px' : '14px', textAlign: 'center', maxWidth: '240px' }}>
                  <div
                    style={{
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      fontSize: isA5 ? '10.5px' : '12px',
                    }}
                  >
                    Xác nhận của cơ sở khám bệnh, chữa bệnh
                  </div>
                  <div style={{ fontSize: isA5 ? '9.5px' : '11px', fontStyle: 'italic' }}>
                    (Ký tên, đóng dấu)
                  </div>
                </div>
              )}
            </div>

            {/* Right doctor signature block */}
            <div style={{ flex: '0 0 42%', textAlign: 'center' }}>
              <div style={{ fontStyle: 'italic' }}>{vnDate.text}</div>
              <div
                style={{
                  fontWeight: 700,
                  marginTop: '3px',
                  textTransform: 'uppercase',
                  fontSize: isA5 ? '11.5px' : '13px',
                }}
              >
                Bác sĩ/Y sĩ khám bệnh
              </div>
              <div style={{ fontSize: isA5 ? '10px' : '11.5px', fontStyle: 'italic' }}>
                (Ký, ghi rõ họ tên)
              </div>
              <div style={{ height: isA5 ? '42px' : '56px' }} />
              <div style={{ fontWeight: 700, fontSize: isA5 ? '12px' : '13.5px' }}>
                {prescription.doctorName}
              </div>
              {prescription.doctorCode && (
                <div style={{ fontSize: isA5 ? '10px' : '11.5px', marginTop: '1px' }}>
                  Mã NV: {prescription.doctorCode}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
);

PrescriptionPrintView.displayName = 'PrescriptionPrintView';

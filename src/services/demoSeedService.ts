import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { HospitalUser } from '../types';
import { createAuditLog } from './auditLogService';

function daysFromNowIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysAgoTimestamp(days: number, hoursOffset = 9): Timestamp {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hoursOffset, 15, 0, 0);
  return Timestamp.fromDate(d);
}

export async function seedDemoHospitalData(adminUser: HospitalUser): Promise<{ createdCount: number }> {
  if (adminUser.role !== 'admin') {
    throw new Error('Chỉ Quản trị viên (Admin) mới được phép khởi tạo dữ liệu mẫu.');
  }

  try {
    // Check if demo data already exists so we never duplicate or overwrite real records
    const existingDemoMeds = await getDocs(
      query(collection(db, 'medicines'), where('isDemo', '==', true), limit(1))
    );
    if (!existingDemoMeds.empty) {
      throw new Error('Dữ liệu mẫu demo đã tồn tại trong Firestore. Hãy xóa dữ liệu demo cũ trước nếu muốn tạo lại.');
    }

    const batch = writeBatch(db);

    // 1. Demo Staff Accounts (distinct isDemo: true records representing the 4 roles)
    const demoUsers = [
      {
        uid: 'demo_doctor_01',
        email: 'bs.minhanh.demo@anlaohospital.vn',
        displayName: 'BS.CKII Trần Minh Anh (Demo)',
        role: 'doctor',
        staffCode: 'BS-104',
        department: 'Khoa Nội tổng hợp',
        phone: '0904000104',
        avatarUrl: '',
        isActive: true,
        isDemo: true,
        notificationsEnabled: true,
      },
      {
        uid: 'demo_pharmacist_01',
        email: 'ds.huonggiang.demo@anlaohospital.vn',
        displayName: 'DS. Lê Hương Giang (Demo)',
        role: 'pharmacist',
        staffCode: 'DS-208',
        department: 'Khoa Dược',
        phone: '0904000208',
        avatarUrl: '',
        isActive: true,
        isDemo: true,
        notificationsEnabled: true,
      },
      {
        uid: 'demo_manager_01',
        email: 'ql.quochuy.demo@anlaohospital.vn',
        displayName: 'ThS. Phạm Quốc Huy (Demo)',
        role: 'manager',
        staffCode: 'QL-012',
        department: 'Phòng Kế hoạch Tổng hợp',
        phone: '0904000012',
        avatarUrl: '',
        isActive: true,
        isDemo: true,
        notificationsEnabled: true,
      },
    ];

    for (const u of demoUsers) {
      batch.set(doc(db, 'users', u.uid), {
        ...u,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Demo Medicines (8 curated medicines showing normal, low stock, out of stock, expiring soon)
    const demoMedicines = [
      {
        id: 'demo_med_amox',
        code: 'TH-AMOX500',
        name: 'Amoxicillin + Acid Clavulanic',
        activeIngredient: 'Amoxicillin 500mg / Clavulanate 125mg',
        concentration: '625mg',
        unit: 'Viên',
        category: 'Kháng sinh',
        stockQuantity: 420,
        minThreshold: 100,
        expiryDate: daysFromNowIso(365),
        manufacturer: 'Dược Hậu Giang (DHG)',
        batchNumber: 'LOT-2601A',
        location: 'Kệ A1 - Tủ Kháng sinh',
        description: 'Kháng sinh phổ rộng điều trị nhiễm khuẩn đường hô hấp và tiết niệu.',
      },
      {
        id: 'demo_med_para',
        code: 'TH-PARA500',
        name: 'Paracetamol Choay 500mg',
        activeIngredient: 'Paracetamol',
        concentration: '500mg',
        unit: 'Viên',
        category: 'Giảm đau - Hạ sốt',
        stockQuantity: 850,
        minThreshold: 150,
        expiryDate: daysFromNowIso(420),
        manufacturer: 'Sanofi Việt Nam',
        batchNumber: 'LOT-2602B',
        location: 'Kệ B2 - Tủ Thông thường',
        description: 'Thuốc giảm đau, hạ sốt dùng cho người lớn và trẻ em trên 12 tuổi.',
      },
      {
        id: 'demo_med_ome',
        code: 'TH-OME20',
        name: 'Omeprazole Stella 20mg',
        activeIngredient: 'Omeprazole',
        concentration: '20mg',
        unit: 'Viên',
        category: 'Tiêu hóa',
        stockQuantity: 35,
        minThreshold: 60,
        expiryDate: daysFromNowIso(240),
        manufacturer: 'Stellapharm',
        batchNumber: 'LOT-2603C',
        location: 'Kệ C1 - Tủ Tiêu hóa',
        description: 'Thuốc ức chế bơm proton điều trị viêm loét dạ dày tá tràng.',
      },
      {
        id: 'demo_med_aml',
        code: 'TH-AML5',
        name: 'Amlodipine Amlor 5mg',
        activeIngredient: 'Amlodipine besylate',
        concentration: '5mg',
        unit: 'Viên',
        category: 'Tim mạch - Huyết áp',
        stockQuantity: 280,
        minThreshold: 80,
        expiryDate: daysFromNowIso(32),
        manufacturer: 'Pfizer',
        batchNumber: 'LOT-2511D',
        location: 'Kệ D1 - Tủ Tim mạch',
        description: 'Thuốc chẹn kênh canxi điều trị tăng huyết áp và đau thắt ngực.',
      },
      {
        id: 'demo_med_met',
        code: 'TH-MET850',
        name: 'Metformin Glucophage 850mg',
        activeIngredient: 'Metformin HCl',
        concentration: '850mg',
        unit: 'Viên',
        category: 'Nội tiết - Tiểu đường',
        stockQuantity: 310,
        minThreshold: 100,
        expiryDate: daysFromNowIso(300),
        manufacturer: 'Merck Santé',
        batchNumber: 'LOT-2604E',
        location: 'Kệ D3 - Tủ Nội tiết',
        description: 'Thuốc kiểm soát đường huyết cho bệnh nhân đái tháo đường tuýp 2.',
      },
      {
        id: 'demo_med_cef',
        code: 'TH-CEF200',
        name: 'Cefixime 200mg',
        activeIngredient: 'Cefixime trihydrate',
        concentration: '200mg',
        unit: 'Viên',
        category: 'Kháng sinh',
        stockQuantity: 0,
        minThreshold: 50,
        expiryDate: daysFromNowIso(180),
        manufacturer: 'Imexpharm',
        batchNumber: 'LOT-2605F',
        location: 'Kệ A2 - Tủ Kháng sinh',
        description: 'Kháng sinh Cephalosporin thế hệ 3.',
      },
      {
        id: 'demo_med_sal',
        code: 'TH-SAL100',
        name: 'Salbutamol Ventolin Xịt',
        activeIngredient: 'Salbutamol sulfate',
        concentration: '100mcg/liều',
        unit: 'Bình xịt',
        category: 'Hô hấp',
        stockQuantity: 48,
        minThreshold: 20,
        expiryDate: daysFromNowIso(290),
        manufacturer: 'GSK',
        batchNumber: 'LOT-2606G',
        location: 'Kệ E1 - Tủ Hô hấp',
        description: 'Thuốc giãn phế quản cắt cơn hen suyễn và COPD.',
      },
      {
        id: 'demo_med_vitc',
        code: 'TH-ORESOL',
        name: 'Oresol Cam Gói Pha',
        activeIngredient: 'Natri clorid + Kali clorid + Glucose',
        concentration: '27.9g/lít',
        unit: 'Gói',
        category: 'Bù nước & Điện giải',
        stockQuantity: 540,
        minThreshold: 100,
        expiryDate: daysFromNowIso(500),
        manufacturer: 'Dược phẩm Trung ương 1',
        batchNumber: 'LOT-2607H',
        location: 'Kệ F1 - Tủ Cấp cứu',
        description: 'Dung dịch bù nước và điện giải đường uống.',
      },
    ];

    for (const m of demoMedicines) {
      batch.set(doc(db, 'medicines', m.id), {
        ...m,
        isActive: true,
        isDemo: true,
        createdBy: adminUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 3. Demo Prescriptions (spread over recent days for dashboard charts)
    const demoPrescriptions = [
      {
        id: 'demo_rx_01',
        code: 'DT-DEMO-2601',
        patientCode: 'BN-DEMO-001',
        patientName: 'Nguyễn Văn Hùng (Mẫu)',
        patientDob: '1978-04-12',
        patientGender: 'Nam',
        patientPhone: '0912000001',
        diagnosis: 'Viêm phế quản cấp tính (Mẫu trình diễn)',
        doctorId: adminUser.uid,
        doctorCode: 'BS-104',
        doctorName: 'BS.CKII Trần Minh Anh (Demo)',
        department: 'Khoa Nội tổng hợp',
        prescribedAt: daysAgoTimestamp(0, 8),
        status: 'pending',
        notes: 'Uống nhiều nước ấm, tái khám sau 5 ngày.',
        acceptedBy: '',
        acceptedByName: '',
        dispensedBy: '',
        dispensedByName: '',
        pharmacistNote: '',
        items: [
          { med: demoMedicines[0], dosage: '1 viên/lần', frequency: '2 lần/ngày (Sáng - Tối)', quantity: 14, dispensedQuantity: 0, note: 'Uống sau ăn' },
          { med: demoMedicines[1], dosage: '1 viên khi sốt > 38.5°C', frequency: 'Cách 6 giờ nếu sốt', quantity: 10, dispensedQuantity: 0, note: '' },
        ],
      },
      {
        id: 'demo_rx_02',
        code: 'DT-DEMO-2602',
        patientCode: 'BN-DEMO-002',
        patientName: 'Lê Thị Mai (Mẫu)',
        patientDob: '1986-09-23',
        patientGender: 'Nữ',
        patientPhone: '0912000002',
        diagnosis: 'Trào ngược dạ dày thực quản (Mẫu trình diễn)',
        doctorId: adminUser.uid,
        doctorCode: 'BS-104',
        doctorName: 'BS.CKII Trần Minh Anh (Demo)',
        department: 'Khoa Khám bệnh',
        prescribedAt: daysAgoTimestamp(0, 9),
        status: 'processing',
        notes: 'Hạn chế đồ chua cay.',
        acceptedBy: adminUser.uid,
        acceptedByName: 'DS. Lê Hương Giang (Demo)',
        acceptedAt: daysAgoTimestamp(0, 9),
        dispensedBy: '',
        dispensedByName: '',
        pharmacistNote: '',
        items: [
          { med: demoMedicines[2], dosage: '1 viên/lần', frequency: '1 lần/ngày trước ăn sáng 30 phút', quantity: 14, dispensedQuantity: 0, note: '' },
        ],
      },
      {
        id: 'demo_rx_03',
        code: 'DT-DEMO-2603',
        patientCode: 'BN-DEMO-003',
        patientName: 'Phạm Văn Sơn (Mẫu)',
        patientDob: '1965-01-15',
        patientGender: 'Nam',
        patientPhone: '0912000003',
        diagnosis: 'Tăng huyết áp vô căn + Đái tháo đường tuýp 2 (Mẫu)',
        doctorId: adminUser.uid,
        doctorCode: 'BS-104',
        doctorName: 'BS.CKII Trần Minh Anh (Demo)',
        department: 'Khoa Tim mạch',
        prescribedAt: daysAgoTimestamp(1, 10),
        status: 'dispensed',
        notes: 'Theo dõi huyết áp tại nhà mỗi sáng.',
        acceptedBy: adminUser.uid,
        acceptedByName: 'DS. Lê Hương Giang (Demo)',
        acceptedAt: daysAgoTimestamp(1, 10),
        dispensedBy: adminUser.uid,
        dispensedByName: 'DS. Lê Hương Giang (Demo)',
        dispensedAt: daysAgoTimestamp(1, 11),
        pharmacistNote: 'Đã hướng dẫn bệnh nhân cách uống thuốc đầy đủ.',
        items: [
          { med: demoMedicines[3], dosage: '1 viên/lần', frequency: '1 lần/ngày buổi sáng', quantity: 30, dispensedQuantity: 30, note: '' },
          { med: demoMedicines[4], dosage: '1 viên/lần', frequency: '2 lần/ngày sau ăn', quantity: 60, dispensedQuantity: 60, note: '' },
        ],
      },
      {
        id: 'demo_rx_04',
        code: 'DT-DEMO-2604',
        patientCode: 'BN-DEMO-004',
        patientName: 'Vũ Thị Lan (Mẫu)',
        patientDob: '2016-07-08',
        patientGender: 'Nữ',
        patientPhone: '0912000004',
        diagnosis: 'Viêm họng cấp + Mất nước nhẹ (Mẫu)',
        doctorId: adminUser.uid,
        doctorCode: 'BS-104',
        doctorName: 'BS.CKII Trần Minh Anh (Demo)',
        department: 'Khoa Nhi',
        prescribedAt: daysAgoTimestamp(2, 14),
        status: 'dispensed',
        notes: 'Pha đúng tỷ lệ nước sôi để nguội.',
        acceptedBy: adminUser.uid,
        acceptedByName: 'DS. Lê Hương Giang (Demo)',
        acceptedAt: daysAgoTimestamp(2, 14),
        dispensedBy: adminUser.uid,
        dispensedByName: 'DS. Lê Hương Giang (Demo)',
        dispensedAt: daysAgoTimestamp(2, 15),
        pharmacistNote: 'Đã cấp đủ số lượng.',
        items: [
          { med: demoMedicines[1], dosage: '1/2 viên khi sốt', frequency: 'Khi cần', quantity: 6, dispensedQuantity: 6, note: '' },
          { med: demoMedicines[7], dosage: '1 gói pha 1 lít nước', frequency: 'Uống từng ngụm', quantity: 5, dispensedQuantity: 5, note: '' },
        ],
      },
      {
        id: 'demo_rx_05',
        code: 'DT-DEMO-2605',
        patientCode: 'BN-DEMO-005',
        patientName: 'Đỗ Hoàng Nam (Mẫu)',
        patientDob: '1991-11-30',
        patientGender: 'Nam',
        patientPhone: '0912000005',
        diagnosis: 'Hen phế quản mức độ nhẹ (Mẫu)',
        doctorId: adminUser.uid,
        doctorCode: 'BS-104',
        doctorName: 'BS.CKII Trần Minh Anh (Demo)',
        department: 'Khoa Hô hấp',
        prescribedAt: daysAgoTimestamp(4, 10),
        status: 'dispensed',
        notes: 'Mang theo bình xịt khi ra ngoài.',
        acceptedBy: adminUser.uid,
        acceptedByName: 'DS. Lê Hương Giang (Demo)',
        acceptedAt: daysAgoTimestamp(4, 10),
        dispensedBy: adminUser.uid,
        dispensedByName: 'DS. Lê Hương Giang (Demo)',
        dispensedAt: daysAgoTimestamp(4, 11),
        pharmacistNote: 'Đã hướng dẫn kỹ thuật hít bình xịt.',
        items: [
          { med: demoMedicines[6], dosage: '2 nhát xịt', frequency: 'Khi khó thở', quantity: 1, dispensedQuantity: 1, note: '' },
          { med: demoMedicines[0], dosage: '1 viên/lần', frequency: '2 lần/ngày', quantity: 10, dispensedQuantity: 10, note: '' },
        ],
      },
    ];

    for (const rx of demoPrescriptions) {
      const totalQty = rx.items.reduce((sum, i) => sum + i.quantity, 0);
      const rxPayload: Record<string, unknown> = {
        id: rx.id,
        code: rx.code,
        lookupCode: `DEMO${String(rx.code).slice(-4)}`,
        patientCode: rx.patientCode,
        patientName: rx.patientName,
        patientDob: rx.patientDob,
        patientGender: rx.patientGender,
        patientPhone: rx.patientPhone,
        diagnosis: rx.diagnosis,
        doctorId: rx.doctorId,
        doctorCode: rx.doctorCode,
        doctorName: rx.doctorName,
        department: rx.department,
        prescribedAt: rx.prescribedAt,
        status: rx.status,
        itemCount: rx.items.length,
        totalQuantity: totalQty,
        notes: rx.notes,
        acceptedBy: rx.acceptedBy,
        acceptedByName: rx.acceptedByName,
        dispensedBy: rx.dispensedBy,
        dispensedByName: rx.dispensedByName,
        pharmacistNote: rx.pharmacistNote,
        isDemo: true,
        createdAt: rx.prescribedAt,
        updatedAt: serverTimestamp(),
      };
      if (rx.acceptedAt) rxPayload.acceptedAt = rx.acceptedAt;
      if (rx.dispensedAt) rxPayload.dispensedAt = rx.dispensedAt;

      batch.set(doc(db, 'prescriptions', rx.id), {
        ...rxPayload,
        createdAt: serverTimestamp(),
      });

      rx.items.forEach((it, idx) => {
        const itemId = `${rx.id}_item_${idx + 1}`;
        batch.set(doc(db, 'prescriptionItems', itemId), {
          id: itemId,
          prescriptionId: rx.id,
          doctorId: rx.doctorId,
          medicineId: it.med.id,
          medicineCode: it.med.code,
          medicineName: it.med.name,
          concentration: it.med.concentration,
          unit: it.med.unit,
          dosage: it.dosage,
          frequency: it.frequency,
          quantity: it.quantity,
          dispensedQuantity: it.dispensedQuantity,
          note: it.note,
          isDemo: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      if (rx.status === 'dispensed') {
        const dispId = `demo_disp_${rx.id}`;
        const totalDisp = rx.items.reduce((sum, i) => sum + i.dispensedQuantity, 0);
        batch.set(doc(db, 'dispenses', dispId), {
          id: dispId,
          prescriptionId: rx.id,
          prescriptionCode: rx.code,
          doctorId: rx.doctorId,
          patientCode: rx.patientCode,
          patientName: rx.patientName,
          department: rx.department,
          pharmacistId: adminUser.uid,
          pharmacistName: 'DS. Lê Hương Giang (Demo)',
          itemCount: rx.items.length,
          totalPrescribedQty: totalQty,
          totalDispensedQty: totalDisp,
          note: rx.pharmacistNote,
          dispensedAt: serverTimestamp(),
          isDemo: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    await createAuditLog({
      actorId: adminUser.uid,
      actorName: adminUser.displayName,
      actorRole: adminUser.role,
      action: 'SEED_DEMO_DATA',
      targetType: 'system',
      targetId: 'demo_pack',
      details: 'Khởi tạo dữ liệu mẫu trình diễn (3 nhân sự demo, 8 thuốc, 5 đơn thuốc mẫu)',
      isDemo: true,
    });

    return { createdCount: demoUsers.length + demoMedicines.length + demoPrescriptions.length };
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Dữ liệu mẫu') || error.message.includes('Chỉ Quản trị'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'demo_seed');
  }
}

export async function clearDemoHospitalData(adminUser: HospitalUser): Promise<number> {
  if (adminUser.role !== 'admin') {
    throw new Error('Chỉ Quản trị viên (Admin) mới được phép xóa dữ liệu mẫu.');
  }

  try {
    const collectionsToClean = ['users', 'medicines', 'prescriptions', 'prescriptionItems', 'dispenses'];
    const batch = writeBatch(db);
    let deleted = 0;

    for (const colName of collectionsToClean) {
      const snap = await getDocs(query(collection(db, colName), where('isDemo', '==', true), limit(100)));
      snap.docs.forEach((d) => {
        batch.delete(d.ref);
        deleted++;
      });
    }

    if (deleted > 0) {
      await batch.commit();
      await createAuditLog({
        actorId: adminUser.uid,
        actorName: adminUser.displayName,
        actorRole: adminUser.role,
        action: 'CLEAR_DEMO_DATA',
        targetType: 'system',
        targetId: 'demo_pack',
        details: `Đã dọn dẹp ${deleted} bản ghi dữ liệu mẫu (không ảnh hưởng dữ liệu thật)`,
        isDemo: true,
      });
    }

    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'demo_cleanup');
  }
}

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
import { syncPrescriptionLookupIndexById } from './patientLookupIndexSync';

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

    // 2b. Demo Patients (3 sample patients including pediatric case < 72 months)
    const nowYear = new Date().getFullYear();
    const childDob = `${nowYear - 3}-05-14`;
    const demoPatients = [
      {
        id: 'demo_pat_01',
        patientCode: 'BN-DEMO-001',
        fullName: 'Nguyễn Văn Hùng (Mẫu)',
        idNumber: '031078004512',
        dob: '1978-04-12',
        gender: 'Nam',
        weight: '68 kg',
        insuranceCode: 'DN4310123456789',
        address: 'Số 45 Trần Phú, Thị trấn An Lão, Huyện An Lão, Hải Phòng',
        phone: '0912000001',
        guardianName: '',
      },
      {
        id: 'demo_pat_02',
        patientCode: 'BN-DEMO-002',
        fullName: 'Lê Thị Mai (Mẫu)',
        idNumber: '031186009821',
        dob: '1986-09-23',
        gender: 'Nữ',
        weight: '54 kg',
        insuranceCode: 'GD4310987654321',
        address: 'Thôn Xuân Áng, Xã Trường Sơn, Huyện An Lão, Hải Phòng',
        phone: '0912000002',
        guardianName: '',
      },
      {
        id: 'demo_pat_04',
        patientCode: 'BN-DEMO-004',
        fullName: 'Vũ Gia Bảo (Mẫu)',
        idNumber: '',
        dob: childDob,
        gender: 'Nam',
        weight: '15 kg',
        insuranceCode: 'TE1310555666777',
        address: 'Khu 2, Thị trấn Trường Sơn, Huyện An Lão, Hải Phòng',
        phone: '0912000004',
        guardianName: 'Vũ Thị Lan (Mẹ)',
      },
    ];

    for (const p of demoPatients) {
      batch.set(doc(db, 'patients', p.id), {
        ...p,
        isDemo: true,
        createdBy: adminUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 3. Demo Prescriptions (compliant with Phụ lục I - TT 26/2025/TT-BYT)
    const demoPrescriptions = [
      {
        id: 'demo_rx_01',
        code: '00000-DEMO001-C',
        patientId: 'demo_pat_01',
        patientCode: 'BN-DEMO-001',
        patientName: 'Nguyễn Văn Hùng (Mẫu)',
        patientIdNumber: '031078004512',
        patientDob: '1978-04-12',
        patientWeight: '68 kg',
        patientGender: 'Nam',
        patientInsuranceCode: 'DN4310123456789',
        patientAddress: 'Số 45 Trần Phú, Thị trấn An Lão, Huyện An Lão, Hải Phòng',
        patientPhone: '0912000001',
        guardianName: '',
        diagnosis: 'J20.9 - Viêm phế quản cấp tính (Mẫu trình diễn)',
        doctorId: adminUser.uid,
        doctorCode: 'BS-104',
        doctorName: 'BS.CKII Trần Minh Anh (Demo)',
        department: 'Khoa Nội tổng hợp',
        prescribedAt: daysAgoTimestamp(0, 8),
        status: 'pending',
        notes: 'Uống nhiều nước ấm, giữ ấm vùng cổ ngực.',
        dietAdvice: 'Ăn thức ăn mềm, dễ tiêu, bổ sung rau xanh và trái cây giàu vitamin C.',
        lifestyleAdvice: 'Nghỉ ngơi hợp lý, tránh khói bụi và đồ uống lạnh.',
        followUpAdvice: 'Tái khám sau 5 ngày hoặc ngay khi sốt cao khó thở.',
        purchaseDeadline: 'Mua thuốc trong vòng 5 ngày kể từ ngày kê đơn',
        contactPhone: '0912000001',
        acceptedBy: '',
        acceptedByName: '',
        dispensedBy: '',
        dispensedByName: '',
        pharmacistNote: '',
        items: [
          {
            med: demoMedicines[0],
            dosage: '1 viên',
            frequency: '2 lần/ngày',
            route: 'Uống',
            timing: 'Sau ăn sáng và tối',
            durationDays: '7 ngày',
            quantity: 14,
            dispensedQuantity: 0,
            note: 'Uống đủ liệu trình',
          },
          {
            med: demoMedicines[1],
            dosage: '1 viên',
            frequency: 'Khi sốt > 38.5°C (tối đa 4 lần/ngày)',
            route: 'Uống',
            timing: 'Cách nhau ít nhất 6 giờ',
            durationDays: '5 ngày',
            quantity: 10,
            dispensedQuantity: 0,
            note: '',
          },
        ],
      },
      {
        id: 'demo_rx_02',
        code: '00000-DEMO002-C',
        patientId: 'demo_pat_02',
        patientCode: 'BN-DEMO-002',
        patientName: 'Lê Thị Mai (Mẫu)',
        patientIdNumber: '031186009821',
        patientDob: '1986-09-23',
        patientWeight: '54 kg',
        patientGender: 'Nữ',
        patientInsuranceCode: 'GD4310987654321',
        patientAddress: 'Thôn Xuân Áng, Xã Trường Sơn, Huyện An Lão, Hải Phòng',
        patientPhone: '0912000002',
        guardianName: '',
        diagnosis: 'K21 - Trào ngược dạ dày thực quản (Mẫu trình diễn)',
        doctorId: adminUser.uid,
        doctorCode: 'BS-104',
        doctorName: 'BS.CKII Trần Minh Anh (Demo)',
        department: 'Khoa Khám bệnh',
        prescribedAt: daysAgoTimestamp(0, 9),
        status: 'processing',
        notes: 'Không nằm ngay sau khi ăn trong vòng 2 giờ.',
        dietAdvice: 'Hạn chế đồ chua cay, cà phê, rượu bia.',
        lifestyleAdvice: 'Chia nhỏ bữa ăn, kê cao đầu giường khi ngủ.',
        followUpAdvice: 'Tái khám sau 14 ngày.',
        purchaseDeadline: 'Trong vòng 5 ngày kể từ ngày kê đơn',
        contactPhone: '0912000002',
        acceptedBy: adminUser.uid,
        acceptedByName: 'DS. Lê Hương Giang (Demo)',
        acceptedAt: daysAgoTimestamp(0, 9),
        dispensedBy: '',
        dispensedByName: '',
        pharmacistNote: '',
        items: [
          {
            med: demoMedicines[2],
            dosage: '1 viên',
            frequency: '1 lần/ngày',
            route: 'Uống',
            timing: 'Trước ăn sáng 30 phút',
            durationDays: '14 ngày',
            quantity: 14,
            dispensedQuantity: 0,
            note: 'Nuốt nguyên viên, không nhai',
          },
        ],
      },
      {
        id: 'demo_rx_03',
        code: '00000-DEMO003-C',
        patientId: '',
        patientCode: 'BN-DEMO-003',
        patientName: 'Phạm Văn Sơn (Mẫu)',
        patientIdNumber: '031065001234',
        patientDob: '1965-01-15',
        patientWeight: '65 kg',
        patientGender: 'Nam',
        patientInsuranceCode: 'HT3310456123789',
        patientAddress: 'Số 12 Nguyễn Văn Trỗi, Kiến An, Hải Phòng',
        patientPhone: '0912000003',
        guardianName: '',
        diagnosis: 'I10 - Tăng huyết áp vô căn; E11 - Đái tháo đường tuýp 2 (Mẫu)',
        doctorId: adminUser.uid,
        doctorCode: 'BS-104',
        doctorName: 'BS.CKII Trần Minh Anh (Demo)',
        department: 'Khoa Tim mạch',
        prescribedAt: daysAgoTimestamp(1, 10),
        status: 'dispensed',
        notes: 'Theo dõi huyết áp và đường huyết mao mạch tại nhà.',
        dietAdvice: 'Ăn nhạt (< 5g muối/ngày), hạn chế tinh bột nhanh và đường.',
        lifestyleAdvice: 'Đi bộ nhẹ 30 phút mỗi ngày, không hút thuốc lá.',
        followUpAdvice: 'Tái khám định kỳ sau 30 ngày.',
        purchaseDeadline: 'Trong vòng 5 ngày kể từ ngày kê đơn',
        contactPhone: '0912000003',
        acceptedBy: adminUser.uid,
        acceptedByName: 'DS. Lê Hương Giang (Demo)',
        acceptedAt: daysAgoTimestamp(1, 10),
        dispensedBy: adminUser.uid,
        dispensedByName: 'DS. Lê Hương Giang (Demo)',
        dispensedAt: daysAgoTimestamp(1, 11),
        pharmacistNote: 'Đã hướng dẫn bệnh nhân cách uống thuốc đầy đủ.',
        items: [
          {
            med: demoMedicines[3],
            dosage: '1 viên',
            frequency: '1 lần/ngày',
            route: 'Uống',
            timing: 'Buổi sáng cố định giờ',
            durationDays: '30 ngày',
            quantity: 30,
            dispensedQuantity: 30,
            note: '',
          },
          {
            med: demoMedicines[4],
            dosage: '1 viên',
            frequency: '2 lần/ngày',
            route: 'Uống',
            timing: 'Ngay sau ăn sáng và tối',
            durationDays: '30 ngày',
            quantity: 60,
            dispensedQuantity: 60,
            note: '',
          },
        ],
      },
      {
        id: 'demo_rx_04',
        code: '00000-DEMO004-C',
        patientId: 'demo_pat_04',
        patientCode: 'BN-DEMO-004',
        patientName: 'Vũ Gia Bảo (Mẫu)',
        patientIdNumber: '',
        patientDob: childDob,
        patientWeight: '15 kg',
        patientGender: 'Nam',
        patientInsuranceCode: 'TE1310555666777',
        patientAddress: 'Khu 2, Thị trấn Trường Sơn, Huyện An Lão, Hải Phòng',
        patientPhone: '0912000004',
        guardianName: 'Vũ Thị Lan (Mẹ)',
        diagnosis: 'J02.9 - Viêm họng cấp + Mất nước nhẹ (Mẫu nhi < 72 tháng)',
        doctorId: adminUser.uid,
        doctorCode: 'BS-104',
        doctorName: 'BS.CKII Trần Minh Anh (Demo)',
        department: 'Khoa Nhi',
        prescribedAt: daysAgoTimestamp(2, 14),
        status: 'dispensed',
        notes: 'Theo dõi thân nhiệt trẻ 4 giờ/lần.',
        dietAdvice: 'Cho trẻ bú/uống nhiều nước, ăn cháo loãng dễ nuốt.',
        lifestyleAdvice: 'Giữ ấm cho trẻ, tránh gió lùa trực tiếp.',
        followUpAdvice: 'Tái khám sau 3 ngày hoặc khi trẻ sốt cao co giật, bỏ bú.',
        purchaseDeadline: 'Trong vòng 3 ngày kể từ ngày kê đơn',
        contactPhone: '0912000004',
        acceptedBy: adminUser.uid,
        acceptedByName: 'DS. Lê Hương Giang (Demo)',
        acceptedAt: daysAgoTimestamp(2, 14),
        dispensedBy: adminUser.uid,
        dispensedByName: 'DS. Lê Hương Giang (Demo)',
        dispensedAt: daysAgoTimestamp(2, 15),
        pharmacistNote: 'Đã hướng dẫn phụ huynh pha Oresol đúng tỷ lệ.',
        items: [
          {
            med: demoMedicines[1],
            dosage: '1/2 viên',
            frequency: 'Khi sốt > 38.5°C',
            route: 'Uống',
            timing: 'Cách mỗi 6 giờ nếu còn sốt',
            durationDays: '3 ngày',
            quantity: 6,
            dispensedQuantity: 6,
            note: 'Nghiền nhỏ pha nước ấm cho trẻ uống',
          },
          {
            med: demoMedicines[7],
            dosage: '1 gói pha 1 lít nước',
            frequency: 'Uống rải rác trong ngày',
            route: 'Uống',
            timing: 'Sau mỗi lần đi ngoài hoặc khi khát',
            durationDays: '3 ngày',
            quantity: 5,
            dispensedQuantity: 5,
            note: 'Dung dịch đã pha không dùng quá 24 giờ',
          },
        ],
      },
      {
        id: 'demo_rx_05',
        code: '00000-DEMO005-C',
        patientId: '',
        patientCode: 'BN-DEMO-005',
        patientName: 'Đỗ Hoàng Nam (Mẫu)',
        patientIdNumber: '031091007788',
        patientDob: '1991-11-30',
        patientWeight: '70 kg',
        patientGender: 'Nam',
        patientInsuranceCode: 'DN4310777888999',
        patientAddress: 'Xã An Thắng, Huyện An Lão, Hải Phòng',
        patientPhone: '0912000005',
        guardianName: '',
        diagnosis: 'J45 - Hen phế quản mức độ nhẹ (Mẫu)',
        doctorId: adminUser.uid,
        doctorCode: 'BS-104',
        doctorName: 'BS.CKII Trần Minh Anh (Demo)',
        department: 'Khoa Hô hấp',
        prescribedAt: daysAgoTimestamp(4, 10),
        status: 'dispensed',
        notes: 'Mang theo bình xịt khi ra ngoài.',
        dietAdvice: 'Tránh thực phẩm từng gây dị ứng (tôm, cua nếu có).',
        lifestyleAdvice: 'Đeo khẩu trang khi ra ngoài, tránh khói thuốc và phấn hoa.',
        followUpAdvice: 'Tái khám sau 7 ngày.',
        purchaseDeadline: 'Trong vòng 5 ngày kể từ ngày kê đơn',
        contactPhone: '0912000005',
        acceptedBy: adminUser.uid,
        acceptedByName: 'DS. Lê Hương Giang (Demo)',
        acceptedAt: daysAgoTimestamp(4, 10),
        dispensedBy: adminUser.uid,
        dispensedByName: 'DS. Lê Hương Giang (Demo)',
        dispensedAt: daysAgoTimestamp(4, 11),
        pharmacistNote: 'Đã hướng dẫn kỹ thuật hít bình xịt.',
        items: [
          {
            med: demoMedicines[6],
            dosage: '2 nhát xịt',
            frequency: 'Khi khó thở',
            route: 'Hít qua đường miệng',
            timing: 'Khi lên cơn khó thở',
            durationDays: '30 ngày',
            quantity: 1,
            dispensedQuantity: 1,
            note: 'Súc miệng sau khi sử dụng nếu cần',
          },
          {
            med: demoMedicines[0],
            dosage: '1 viên',
            frequency: '2 lần/ngày',
            route: 'Uống',
            timing: 'Sau ăn sáng và tối',
            durationDays: '5 ngày',
            quantity: 10,
            dispensedQuantity: 10,
            note: '',
          },
        ],
      },
    ];

    for (const rx of demoPrescriptions) {
      const totalQty = rx.items.reduce((sum, i) => sum + i.quantity, 0);
      const rxPayload: Record<string, unknown> = {
        id: rx.id,
        code: rx.code,
        lookupCode: `DEMO${String(rx.id).slice(-2)}01`,
        prescriptionType: 'C',
        facilityCode: '',
        facilityName: 'Bệnh viện Đa khoa Quốc tế An Lão',
        facilityAddress: 'Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng',
        facilityPhone: '0225 3825 888',
        patientId: rx.patientId,
        patientCode: rx.patientCode,
        patientName: rx.patientName,
        patientIdNumber: rx.patientIdNumber,
        patientDob: rx.patientDob,
        patientWeight: rx.patientWeight,
        patientGender: rx.patientGender,
        patientInsuranceCode: rx.patientInsuranceCode,
        patientAddress: rx.patientAddress,
        patientPhone: rx.patientPhone,
        guardianName: rx.guardianName,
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
        dietAdvice: rx.dietAdvice,
        lifestyleAdvice: rx.lifestyleAdvice,
        followUpAdvice: rx.followUpAdvice,
        purchaseDeadline: rx.purchaseDeadline,
        contactPhone: rx.contactPhone,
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
          route: it.route,
          timing: it.timing,
          durationDays: it.durationDays,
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
    await Promise.all(demoPrescriptions.map((rx) => syncPrescriptionLookupIndexById(rx.id)));

    await createAuditLog({
      actorId: adminUser.uid,
      actorName: adminUser.displayName,
      actorRole: adminUser.role,
      action: 'SEED_DEMO_DATA',
      targetType: 'system',
      targetId: 'demo_pack',
      details: 'Khởi tạo dữ liệu mẫu trình diễn (3 nhân sự demo, 3 bệnh nhân mẫu, 8 thuốc, 5 đơn thuốc mẫu TT 26/2025)',
      isDemo: true,
    });

    return { createdCount: demoUsers.length + demoPatients.length + demoMedicines.length + demoPrescriptions.length };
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
    const collectionsToClean = ['users', 'patients', 'medicines', 'prescriptions', 'prescriptionItems', 'dispenses'];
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

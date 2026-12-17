import type { PrescriptionTypeCode } from '../types';

export interface ControlledMedicineSeed {
  id: string;
  code: string;
  name: string;
  activeIngredient: string;
  concentration: string;
  unit: string;
  category: string;
  legalClassification: PrescriptionTypeCode;
  stockQuantity: number;
  minThreshold: number;
  expiryDaysOffset: number;
  manufacturer: string;
  batchNumber: string;
  location: string;
  description: string;
}

/**
 * Danh mục thuốc kiểm soát đặc biệt bổ sung cho Bệnh viện Đa khoa Quốc tế An Lão:
 * - Nhóm N: Thuốc gây nghiện (Đơn thuốc "N" — Phụ lục II, Thông tư 26/2025/TT-BYT)
 * - Nhóm H: Thuốc hướng thần & thuốc tiền chất (Đơn thuốc "H" — Phụ lục III, Thông tư 26/2025/TT-BYT)
 */
export const CONTROLLED_MEDICINES_NH: ControlledMedicineSeed[] = [
  // ==================== NHÓM N — THUỐC GÂY NGHIỆN ====================
  {
    id: 'hosp_med_n01',
    code: 'GN-001',
    name: 'Morphine Sulfat 10mg/1ml (Tiêm)',
    activeIngredient: 'Morphin sulfat',
    concentration: '10mg/1ml',
    unit: 'Ống',
    category: 'Thuốc gây nghiện (N)',
    legalClassification: 'N',
    stockQuantity: 120,
    minThreshold: 30,
    expiryDaysOffset: 420,
    manufacturer: 'Vidipha',
    batchNumber: 'GN26-001',
    location: 'Tủ khóa kép GN - Ngăn 1',
    description:
      'Thuốc gây nghiện (Đơn N): Giảm đau bậc 3 điều trị đau nặng cấp tính sau phẫu thuật, chấn thương nặng, nhồi máu cơ tim và giảm đau ung thư.',
  },
  {
    id: 'hosp_med_n02',
    code: 'GN-002',
    name: 'Morphine Sulfat 30mg SR (Phóng thích kéo dài)',
    activeIngredient: 'Morphin sulfat',
    concentration: '30mg',
    unit: 'Viên',
    category: 'Thuốc gây nghiện (N)',
    legalClassification: 'N',
    stockQuantity: 180,
    minThreshold: 40,
    expiryDaysOffset: 450,
    manufacturer: 'Mundipharma',
    batchNumber: 'GN26-002',
    location: 'Tủ khóa kép GN - Ngăn 1',
    description:
      'Thuốc gây nghiện (Đơn N): Viên phóng thích kéo dài 12 giờ dùng trong chăm sóc giảm nhẹ, điều trị đau mạn tính nặng do ung thư.',
  },
  {
    id: 'hosp_med_n03',
    code: 'GN-003',
    name: 'Fentanyl 0.1mg/2ml (Tiêm)',
    activeIngredient: 'Fentanyl citrat',
    concentration: '50mcg/ml (2ml)',
    unit: 'Ống',
    category: 'Thuốc gây nghiện (N)',
    legalClassification: 'N',
    stockQuantity: 100,
    minThreshold: 25,
    expiryDaysOffset: 390,
    manufacturer: 'Rotexmedica',
    batchNumber: 'GN26-003',
    location: 'Tủ khóa kép GN - Ngăn 2',
    description:
      'Thuốc gây nghiện (Đơn N): Giảm đau opioid mạnh tác dụng nhanh trong gây mê phẫu thuật, hồi sức tích cực và kiểm soát đau nặng.',
  },
  {
    id: 'hosp_med_n04',
    code: 'GN-004',
    name: 'Fentanyl 25mcg/giờ (Miếng dán xuyên da)',
    activeIngredient: 'Fentanyl',
    concentration: '25mcg/giờ',
    unit: 'Miếng',
    category: 'Thuốc gây nghiện (N)',
    legalClassification: 'N',
    stockQuantity: 80,
    minThreshold: 20,
    expiryDaysOffset: 400,
    manufacturer: 'Janssen',
    batchNumber: 'GN26-004',
    location: 'Tủ khóa kép GN - Ngăn 2',
    description:
      'Thuốc gây nghiện (Đơn N): Miếng dán giảm đau tác dụng kéo dài 72 giờ cho người bệnh đau mạn tính mức độ nặng đã dung nạp opioid.',
  },
  {
    id: 'hosp_med_n05',
    code: 'GN-005',
    name: 'Pethidine HCl 100mg/2ml (Tiêm)',
    activeIngredient: 'Pethidin hydroclorid',
    concentration: '100mg/2ml',
    unit: 'Ống',
    category: 'Thuốc gây nghiện (N)',
    legalClassification: 'N',
    stockQuantity: 90,
    minThreshold: 25,
    expiryDaysOffset: 380,
    manufacturer: 'Kalceks',
    batchNumber: 'GN26-005',
    location: 'Tủ khóa kép GN - Ngăn 3',
    description:
      'Thuốc gây nghiện (Đơn N): Giảm đau trung bình đến nặng trong cấp cứu, hậu phẫu, cơn đau quặn thận và hỗ trợ giảm đau sản khoa.',
  },
  {
    id: 'hosp_med_n06',
    code: 'GN-006',
    name: 'Codein Phosphat 30mg',
    activeIngredient: 'Codein phosphat',
    concentration: '30mg',
    unit: 'Viên',
    category: 'Thuốc gây nghiện (N)',
    legalClassification: 'N',
    stockQuantity: 200,
    minThreshold: 50,
    expiryDaysOffset: 430,
    manufacturer: 'DHG Pharma',
    batchNumber: 'GN26-006',
    location: 'Tủ khóa kép GN - Ngăn 3',
    description:
      'Thuốc gây nghiện (Đơn N): Giảm đau mức độ vừa và giảm ho khan nặng không đáp ứng với thuốc thông thường.',
  },

  // ==================== NHÓM H — THUỐC HƯỚNG THẦN ====================
  {
    id: 'hosp_med_h01',
    code: 'HT-001',
    name: 'Diazepam 5mg (Seduxen)',
    activeIngredient: 'Diazepam',
    concentration: '5mg',
    unit: 'Viên',
    category: 'Thuốc hướng thần (H)',
    legalClassification: 'H',
    stockQuantity: 240,
    minThreshold: 50,
    expiryDaysOffset: 440,
    manufacturer: 'Gedeon Richter',
    batchNumber: 'HT26-001',
    location: 'Tủ khóa HT - Ngăn 1',
    description:
      'Thuốc hướng thần (Đơn H): Nhóm Benzodiazepin điều trị lo âu nặng, mất ngủ ngắn ngày, co cứng cơ và hội chứng cai rượu cấp.',
  },
  {
    id: 'hosp_med_h02',
    code: 'HT-002',
    name: 'Alprazolam 0.5mg',
    activeIngredient: 'Alprazolam',
    concentration: '0.5mg',
    unit: 'Viên',
    category: 'Thuốc hướng thần (H)',
    legalClassification: 'H',
    stockQuantity: 200,
    minThreshold: 40,
    expiryDaysOffset: 430,
    manufacturer: 'Pfizer / Stella',
    batchNumber: 'HT26-002',
    location: 'Tủ khóa HT - Ngăn 1',
    description:
      'Thuốc hướng thần (Đơn H): Điều trị rối loạn lo âu lan tỏa và rối loạn hoảng sợ trong thời gian ngắn theo chỉ định chuyên khoa.',
  },
  {
    id: 'hosp_med_h03',
    code: 'HT-003',
    name: 'Zolpidem Tartrat 10mg',
    activeIngredient: 'Zolpidem tartrat',
    concentration: '10mg',
    unit: 'Viên',
    category: 'Thuốc hướng thần (H)',
    legalClassification: 'H',
    stockQuantity: 180,
    minThreshold: 40,
    expiryDaysOffset: 410,
    manufacturer: 'Sanofi',
    batchNumber: 'HT26-003',
    location: 'Tủ khóa HT - Ngăn 2',
    description:
      'Thuốc hướng thần (Đơn H): Điều trị ngắn hạn chứng mất ngủ nặng gây suy nhược hoặc kiệt sức ở người lớn.',
  },
  {
    id: 'hosp_med_h04',
    code: 'HT-004',
    name: 'Phenobarbital 100mg',
    activeIngredient: 'Phenobarbital',
    concentration: '100mg',
    unit: 'Viên',
    category: 'Thuốc hướng thần (H)',
    legalClassification: 'H',
    stockQuantity: 220,
    minThreshold: 50,
    expiryDaysOffset: 460,
    manufacturer: 'Danapha',
    batchNumber: 'HT26-004',
    location: 'Tủ khóa HT - Ngăn 2',
    description:
      'Thuốc hướng thần (Đơn H): Thuốc chống động kinh cơn lớn, dự phòng co giật và an thần theo phác đồ chuyên khoa Thần kinh.',
  },
  {
    id: 'hosp_med_h05',
    code: 'HT-005',
    name: 'Midazolam 5mg/1ml (Tiêm)',
    activeIngredient: 'Midazolam',
    concentration: '5mg/1ml',
    unit: 'Ống',
    category: 'Thuốc hướng thần (H)',
    legalClassification: 'H',
    stockQuantity: 140,
    minThreshold: 30,
    expiryDaysOffset: 380,
    manufacturer: 'B. Braun / Hameln',
    batchNumber: 'HT26-005',
    location: 'Tủ khóa HT - Ngăn 3',
    description:
      'Thuốc hướng thần (Đơn H): An thần tiền mê trước thủ thuật nội soi, gây mê và cắt cơn co giật cấp tại khoa Cấp cứu - Hồi sức.',
  },
  {
    id: 'hosp_med_h06',
    code: 'HT-006',
    name: 'Clonazepam 0.5mg',
    activeIngredient: 'Clonazepam',
    concentration: '0.5mg',
    unit: 'Viên',
    category: 'Thuốc hướng thần (H)',
    legalClassification: 'H',
    stockQuantity: 160,
    minThreshold: 35,
    expiryDaysOffset: 420,
    manufacturer: 'Roche',
    batchNumber: 'HT26-006',
    location: 'Tủ khóa HT - Ngăn 3',
    description:
      'Thuốc hướng thần (Đơn H): Điều trị động kinh cơn vắng ý thức, giật cơ và rối loạn hoảng sợ kháng trị.',
  },
  {
    id: 'hosp_med_h07',
    code: 'HT-007',
    name: 'Tramadol HCl 50mg',
    activeIngredient: 'Tramadol hydroclorid',
    concentration: '50mg',
    unit: 'Viên',
    category: 'Thuốc hướng thần (H)',
    legalClassification: 'H',
    stockQuantity: 260,
    minThreshold: 60,
    expiryDaysOffset: 450,
    manufacturer: 'Stada / Grünenthal',
    batchNumber: 'HT26-007',
    location: 'Tủ khóa HT - Ngăn 4',
    description:
      'Thuốc hướng thần (Đơn H): Giảm đau bậc 2 điều trị đau mức độ vừa đến nặng sau phẫu thuật, chấn thương và đau cơ xương khớp.',
  },

  // ==================== NHÓM H — THUỐC TIỀN CHẤT ====================
  {
    id: 'hosp_med_tc01',
    code: 'TC-001',
    name: 'Ephedrine HCl 30mg/1ml (Tiêm)',
    activeIngredient: 'Ephedrin hydroclorid',
    concentration: '30mg/1ml',
    unit: 'Ống',
    category: 'Thuốc tiền chất (H)',
    legalClassification: 'H',
    stockQuantity: 100,
    minThreshold: 25,
    expiryDaysOffset: 390,
    manufacturer: 'Aguettant / Vinphaco',
    batchNumber: 'TC26-001',
    location: 'Tủ khóa TC - Ngăn 1',
    description:
      'Thuốc tiền chất (Đơn H): Điều trị hạ huyết áp cấp trong gây tê tủy sống, gây mê sản khoa và hỗ trợ co mạch cấp cứu.',
  },
  {
    id: 'hosp_med_tc02',
    code: 'TC-002',
    name: 'Pseudoephedrin HCl 60mg',
    activeIngredient: 'Pseudoephedrin hydroclorid',
    concentration: '60mg',
    unit: 'Viên',
    category: 'Thuốc tiền chất (H)',
    legalClassification: 'H',
    stockQuantity: 180,
    minThreshold: 40,
    expiryDaysOffset: 420,
    manufacturer: 'Sanofi / Imexpharm',
    batchNumber: 'TC26-002',
    location: 'Tủ khóa TC - Ngăn 1',
    description:
      'Thuốc tiền chất (Đơn H): Co mạch niêm mạc mũi làm giảm sung huyết mũi, nghẹt mũi nặng trong viêm mũi xoang cấp.',
  },
];

import type { Medicine, PrescriptionTypeCode } from '../types';

export type ControlledSubGroup = 'narcotic' | 'psychotropic' | 'precursor' | 'regular';

export interface PrescriptionTypeMetadata {
  code: PrescriptionTypeCode;
  shortLabel: string;
  title: string;
  officialHeader: string;
  appendixLabel: string;
  legalBasis: string;
  copyNotice: string;
  defaultPurchaseDeadline: string;
  badgeClass: string;
  bannerClass: string;
  accentTextClass: string;
  requiresWrittenQuantity: boolean;
  requiresIdentityCheck: boolean;
}

export const PRESCRIPTION_TYPE_META: Record<PrescriptionTypeCode, PrescriptionTypeMetadata> = {
  C: {
    code: 'C',
    shortLabel: 'Đơn C · Thông thường',
    title: 'ĐƠN THUỐC',
    officialHeader: 'ĐƠN THUỐC (Mẫu C)',
    appendixLabel: 'Phụ lục I – Thông tư 26/2025/TT-BYT',
    legalBasis: 'Thuốc kê đơn thông thường không thuộc danh mục gây nghiện, hướng thần, tiền chất.',
    copyNotice: '',
    defaultPurchaseDeadline: 'Trong vòng 05 ngày kể từ ngày kê đơn',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    bannerClass: 'bg-sky-50/70 border-sky-200 text-sky-950',
    accentTextClass: 'text-sky-700',
    requiresWrittenQuantity: false,
    requiresIdentityCheck: false,
  },
  N: {
    code: 'N',
    shortLabel: 'Đơn "N" · Gây nghiện',
    title: 'ĐƠN THUỐC "N"',
    officialHeader: 'ĐƠN THUỐC "N" (Gây nghiện)',
    appendixLabel: 'Phụ lục II – Thông tư 26/2025/TT-BYT',
    legalBasis:
      'Danh mục thuốc gây nghiện (Thông tư 20/2017/TT-BYT & Thông tư 26/2025/TT-BYT). Bắt buộc ghi số lượng bằng chữ, lưu 03 bản và kiểm tra CCCD/ĐDCN.',
    copyNotice:
      'Đơn thuốc "N" lập thành 03 bản: 01 bản lưu tại cơ sở khám bệnh, chữa bệnh; 01 bản lưu tại cơ sở cấp/bán thuốc; 01 bản giao người bệnh (hoặc người đại diện).',
    defaultPurchaseDeadline:
      'Có giá trị mua/lĩnh thuốc trong thời hạn 05 ngày kể từ ngày kê đơn (theo từng đợt điều trị)',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-300',
    bannerClass: 'bg-rose-50/85 border-rose-300 text-rose-950',
    accentTextClass: 'text-rose-700',
    requiresWrittenQuantity: true,
    requiresIdentityCheck: true,
  },
  H: {
    code: 'H',
    shortLabel: 'Đơn "H" · Hướng thần / Tiền chất',
    title: 'ĐƠN THUỐC "H"',
    officialHeader: 'ĐƠN THUỐC "H" (Hướng thần / Tiền chất)',
    appendixLabel: 'Phụ lục III – Thông tư 26/2025/TT-BYT',
    legalBasis:
      'Danh mục thuốc hướng thần, thuốc tiền chất (Thông tư 20/2017/TT-BYT & Thông tư 26/2025/TT-BYT). Bắt buộc ghi số lượng bằng chữ, lưu 03 bản và đối chiếu giấy tờ tùy thân.',
    copyNotice:
      'Đơn thuốc "H" lập thành 03 bản: 01 bản lưu tại cơ sở khám bệnh, chữa bệnh; 01 bản lưu tại cơ sở cấp/bán thuốc; 01 bản giao người bệnh (hoặc người đại diện).',
    defaultPurchaseDeadline:
      'Có giá trị mua/lĩnh thuốc trong thời hạn 05 ngày kể từ ngày kê đơn',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-300',
    bannerClass: 'bg-violet-50/85 border-violet-300 text-violet-950',
    accentTextClass: 'text-violet-700',
    requiresWrittenQuantity: true,
    requiresIdentityCheck: true,
  },
};

export interface LegalIngredientRule {
  keyword: string;
  displayName: string;
  type: PrescriptionTypeCode;
  subGroup: ControlledSubGroup;
  regulationRef: string;
}

/**
 * Danh mục dược chất kiểm soát đặc biệt theo Thông tư 20/2017/TT-BYT và Thông tư 26/2025/TT-BYT.
 * Ưu tiên đối chiếu: Nhóm N (Gây nghiện) > Nhóm H (Hướng thần / Tiền chất) > Nhóm C (Thông thường).
 */
export const MOH_CONTROLLED_INGREDIENT_RULES: LegalIngredientRule[] = [
  // Nhóm N — Thuốc gây nghiện (Phụ lục I - TT 20/2017/TT-BYT -> Mẫu đơn "N" Phụ lục II TT 26/2025)
  { keyword: 'morphin', displayName: 'Morphin (và muối)', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'fentanyl', displayName: 'Fentanyl', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'sufentanil', displayName: 'Sufentanil', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'remifentanil', displayName: 'Remifentanil', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'alfentanil', displayName: 'Alfentanil', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'pethidin', displayName: 'Pethidin (Meperidin)', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'meperidin', displayName: 'Meperidin (Pethidin)', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'methadon', displayName: 'Methadon', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'oxycodon', displayName: 'Oxycodon', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'hydromorphon', displayName: 'Hydromorphon', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'codein', displayName: 'Codein', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },
  { keyword: 'pethidine', displayName: 'Pethidine', type: 'N', subGroup: 'narcotic', regulationRef: 'Danh mục dược chất gây nghiện' },

  // Nhóm H — Thuốc hướng thần (Phụ lục II - TT 20/2017/TT-BYT -> Mẫu đơn "H" Phụ lục III TT 26/2025)
  { keyword: 'diazepam', displayName: 'Diazepam', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'midazolam', displayName: 'Midazolam', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'alprazolam', displayName: 'Alprazolam', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'lorazepam', displayName: 'Lorazepam', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'clonazepam', displayName: 'Clonazepam', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'bromazepam', displayName: 'Bromazepam', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'clobazam', displayName: 'Clobazam', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'chlordiazepoxid', displayName: 'Chlordiazepoxid', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'zolpidem', displayName: 'Zolpidem', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'zopiclon', displayName: 'Zopiclon', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'phenobarbital', displayName: 'Phenobarbital', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'pentazocin', displayName: 'Pentazocin', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'tramadol', displayName: 'Tramadol', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'buprenorphin', displayName: 'Buprenorphin', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'methylphenidat', displayName: 'Methylphenidat', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },
  { keyword: 'ketamin', displayName: 'Ketamin', type: 'H', subGroup: 'psychotropic', regulationRef: 'Danh mục dược chất hướng thần' },

  // Nhóm H — Thuốc tiền chất (Phụ lục III - TT 20/2017/TT-BYT -> Mẫu đơn "H" Phụ lục III TT 26/2025)
  { keyword: 'pseudoephedrin', displayName: 'Pseudoephedrin', type: 'H', subGroup: 'precursor', regulationRef: 'Danh mục thuốc tiền chất' },
  { keyword: 'ephedrin', displayName: 'Ephedrin', type: 'H', subGroup: 'precursor', regulationRef: 'Danh mục thuốc tiền chất' },
  { keyword: 'ergometrin', displayName: 'Ergometrin', type: 'H', subGroup: 'precursor', regulationRef: 'Danh mục thuốc tiền chất' },
  { keyword: 'ergotamin', displayName: 'Ergotamin', type: 'H', subGroup: 'precursor', regulationRef: 'Danh mục thuốc tiền chất' },
  { keyword: 'norephedrin', displayName: 'Norephedrin', type: 'H', subGroup: 'precursor', regulationRef: 'Danh mục thuốc tiền chất' },
  { keyword: 'phenylpropanolamin', displayName: 'Phenylpropanolamin', type: 'H', subGroup: 'precursor', regulationRef: 'Danh mục thuốc tiền chất' },
];

function normalizeLegalText(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

export interface MedicineLegalClassificationResult {
  type: PrescriptionTypeCode;
  subGroup: ControlledSubGroup;
  label: string;
  shortTag: string;
  matchedRule: string;
  source: 'explicit' | 'ingredient_catalog' | 'category' | 'default';
}

/**
 * Xác định phân loại pháp lý (C / N / H) của một thuốc cụ thể dựa trên:
 * 1) Trường phân loại pháp lý tường minh `legalClassification` trong danh mục kho thuốc
 * 2) Danh mục hoạt chất gây nghiện / hướng thần / tiền chất của Bộ Y tế
 * 3) Nhóm thuốc chuyên khoa (Gây nghiện, Hướng thần, Tiền chất)
 */
export function classifyMedicineLegalGroup(
  med: Pick<Medicine, 'legalClassification' | 'activeIngredient' | 'name' | 'category'>
): MedicineLegalClassificationResult {
  const combined = normalizeLegalText(`${med.activeIngredient || ''} ${med.name || ''}`);
  const normCategory = normalizeLegalText(med.category || '');

  // Check ingredient rules first to get accurate subGroup even when explicit tag is set
  const matchedIngredientRule = MOH_CONTROLLED_INGREDIENT_RULES.find((rule) =>
    combined.includes(rule.keyword)
  );

  if (med.legalClassification === 'N') {
    return {
      type: 'N',
      subGroup: 'narcotic',
      label: 'Thuốc gây nghiện (N)',
      shortTag: 'N · Gây nghiện',
      matchedRule: matchedIngredientRule
        ? `${matchedIngredientRule.displayName} (${matchedIngredientRule.regulationRef})`
        : 'Phân loại pháp lý kho dược: Nhóm N (Gây nghiện)',
      source: 'explicit',
    };
  }

  if (med.legalClassification === 'H') {
    const isPrecursor =
      matchedIngredientRule?.subGroup === 'precursor' || normCategory.includes('tien chat');
    return {
      type: 'H',
      subGroup: isPrecursor ? 'precursor' : 'psychotropic',
      label: isPrecursor ? 'Thuốc tiền chất (H)' : 'Thuốc hướng thần (H)',
      shortTag: isPrecursor ? 'H · Tiền chất' : 'H · Hướng thần',
      matchedRule: matchedIngredientRule
        ? `${matchedIngredientRule.displayName} (${matchedIngredientRule.regulationRef})`
        : isPrecursor
          ? 'Phân loại pháp lý kho dược: Nhóm H (Tiền chất)'
          : 'Phân loại pháp lý kho dược: Nhóm H (Hướng thần)',
      source: 'explicit',
    };
  }

  // Automatic lookup by active ingredient / name against MOH legal registry
  if (matchedIngredientRule) {
    if (matchedIngredientRule.type === 'N') {
      return {
        type: 'N',
        subGroup: 'narcotic',
        label: 'Thuốc gây nghiện (N)',
        shortTag: 'N · Gây nghiện',
        matchedRule: `${matchedIngredientRule.displayName} — ${matchedIngredientRule.regulationRef}`,
        source: 'ingredient_catalog',
      };
    }
    const isPrecursor = matchedIngredientRule.subGroup === 'precursor';
    return {
      type: 'H',
      subGroup: matchedIngredientRule.subGroup,
      label: isPrecursor ? 'Thuốc tiền chất (H)' : 'Thuốc hướng thần (H)',
      shortTag: isPrecursor ? 'H · Tiền chất' : 'H · Hướng thần',
      matchedRule: `${matchedIngredientRule.displayName} — ${matchedIngredientRule.regulationRef}`,
      source: 'ingredient_catalog',
    };
  }

  // Fallback by medicine category keywords
  if (normCategory.includes('gay nghien')) {
    return {
      type: 'N',
      subGroup: 'narcotic',
      label: 'Thuốc gây nghiện (N)',
      shortTag: 'N · Gây nghiện',
      matchedRule: 'Nhóm thuốc gây nghiện trong danh mục bệnh viện',
      source: 'category',
    };
  }

  if (normCategory.includes('huong than') || normCategory.includes('tien chat')) {
    const isPrecursor = normCategory.includes('tien chat');
    return {
      type: 'H',
      subGroup: isPrecursor ? 'precursor' : 'psychotropic',
      label: isPrecursor ? 'Thuốc tiền chất (H)' : 'Thuốc hướng thần (H)',
      shortTag: isPrecursor ? 'H · Tiền chất' : 'H · Hướng thần',
      matchedRule: isPrecursor
        ? 'Nhóm thuốc tiền chất trong danh mục bệnh viện'
        : 'Nhóm thuốc hướng thần trong danh mục bệnh viện',
      source: 'category',
    };
  }

  return {
    type: 'C',
    subGroup: 'regular',
    label: 'Thuốc thông thường (C)',
    shortTag: 'C · Thường',
    matchedRule: 'Thuốc kê đơn thông thường (Phụ lục I)',
    source: med.legalClassification === 'C' ? 'explicit' : 'default',
  };
}

export interface AutoPrescriptionClassification {
  type: PrescriptionTypeCode;
  meta: PrescriptionTypeMetadata;
  narcoticMedicines: Array<{ medicine: Medicine; detail: MedicineLegalClassificationResult }>;
  psychotropicMedicines: Array<{ medicine: Medicine; detail: MedicineLegalClassificationResult }>;
  regularMedicines: Array<{ medicine: Medicine; detail: MedicineLegalClassificationResult }>;
  hasMixedGroups: boolean;
  mixedWarning: string | null;
  reasonSummary: string;
}

/**
 * Tự động xác định mẫu đơn thuốc (C / N / H) dựa trên danh sách thuốc bác sĩ kê
 * và bảng phân loại pháp lý Bộ Y tế (Thứ tự ưu tiên pháp lý: N > H > C).
 */
export function classifyPrescriptionByMedicines(
  medicines: Medicine[]
): AutoPrescriptionClassification {
  const narcoticMedicines: Array<{ medicine: Medicine; detail: MedicineLegalClassificationResult }> = [];
  const psychotropicMedicines: Array<{ medicine: Medicine; detail: MedicineLegalClassificationResult }> = [];
  const regularMedicines: Array<{ medicine: Medicine; detail: MedicineLegalClassificationResult }> = [];

  const seenIds = new Set<string>();
  for (const med of medicines) {
    if (!med || seenIds.has(med.id)) continue;
    seenIds.add(med.id);
    const detail = classifyMedicineLegalGroup(med);
    if (detail.type === 'N') {
      narcoticMedicines.push({ medicine: med, detail });
    } else if (detail.type === 'H') {
      psychotropicMedicines.push({ medicine: med, detail });
    } else {
      regularMedicines.push({ medicine: med, detail });
    }
  }

  let type: PrescriptionTypeCode = 'C';
  if (narcoticMedicines.length > 0) {
    type = 'N';
  } else if (psychotropicMedicines.length > 0) {
    type = 'H';
  }

  let hasMixedGroups = false;
  let mixedWarning: string | null = null;

  if (type === 'N' && (psychotropicMedicines.length > 0 || regularMedicines.length > 0)) {
    hasMixedGroups = true;
    mixedWarning =
      'Đơn đang kê đồng thời thuốc Gây nghiện (N) với thuốc nhóm khác. Theo quy định Thông tư 26/2025/TT-BYT, thuốc gây nghiện nên được tách riêng thành Đơn thuốc "N" độc lập.';
  } else if (type === 'H' && regularMedicines.length > 0) {
    hasMixedGroups = true;
    mixedWarning =
      'Đơn đang kê đồng thời thuốc Hướng thần / Tiền chất (H) với thuốc thông thường (C). Khuyến nghị tách riêng thuốc nhóm H vào Đơn thuốc "H" theo quy định lưu đơn 03 bản.';
  }

  let reasonSummary =
    'Chưa có thuốc gây nghiện hoặc hướng thần/tiền chất — tự động áp dụng mẫu Đơn thuốc thông thường (C).';
  if (type === 'N') {
    const names = narcoticMedicines.map((x) => x.medicine.name).join(', ');
    reasonSummary = `Tự động chuyển sang ĐƠN THUỐC "N" (Phụ lục II) do đơn có thuốc gây nghiện: ${names}.`;
  } else if (type === 'H') {
    const names = psychotropicMedicines.map((x) => x.medicine.name).join(', ');
    reasonSummary = `Tự động chuyển sang ĐƠN THUỐC "H" (Phụ lục III) do đơn có thuốc hướng thần / tiền chất: ${names}.`;
  }

  return {
    type,
    meta: PRESCRIPTION_TYPE_META[type],
    narcoticMedicines,
    psychotropicMedicines,
    regularMedicines,
    hasMixedGroups,
    mixedWarning,
    reasonSummary,
  };
}

/**
 * Chuyển số nguyên dương thành chữ tiếng Việt chuẩn để ghi trên Đơn thuốc "N" và Đơn thuốc "H"
 * theo yêu cầu bắt buộc của Thông tư 26/2025/TT-BYT (VD: 5 -> "Năm", 15 -> "Mười lăm", 21 -> "Hai mươi mốt").
 */
const VN_DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function readThreeDigitsVN(n: number, showZeroHundred: boolean): string {
  const hundred = Math.floor(n / 100);
  const ten = Math.floor((n % 100) / 10);
  const unit = n % 10;
  const parts: string[] = [];

  if (hundred > 0 || showZeroHundred) {
    parts.push(`${VN_DIGITS[hundred]} trăm`);
  }

  if (ten > 1) {
    parts.push(`${VN_DIGITS[ten]} mươi`);
    if (unit === 1) {
      parts.push('mốt');
    } else if (unit === 4) {
      parts.push('tư');
    } else if (unit === 5) {
      parts.push('lăm');
    } else if (unit > 0) {
      parts.push(VN_DIGITS[unit]);
    }
  } else if (ten === 1) {
    parts.push('mười');
    if (unit === 5) {
      parts.push('lăm');
    } else if (unit > 0) {
      parts.push(VN_DIGITS[unit]);
    }
  } else if (unit > 0) {
    if (hundred > 0 || showZeroHundred) {
      parts.push('linh');
    }
    parts.push(VN_DIGITS[unit]);
  }

  return parts.join(' ');
}

export function numberToVietnameseWords(value: number): string {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return '';
  if (n === 0) return 'Không';
  if (n > 999999) return String(n);

  const thousands = Math.floor(n / 1000);
  const remainder = n % 1000;
  const parts: string[] = [];

  if (thousands > 0) {
    parts.push(`${readThreeDigitsVN(thousands, false)} nghìn`);
  }
  if (remainder > 0) {
    parts.push(readThreeDigitsVN(remainder, thousands > 0));
  }

  const joined = parts.join(' ').trim();
  return joined ? joined.charAt(0).toUpperCase() + joined.slice(1) : '';
}

export function formatControlledQuantity(quantity: number, unit: string): string {
  const numStr = quantity < 10 ? `0${quantity}` : String(quantity);
  const words = numberToVietnameseWords(quantity);
  return `${numStr} (${words}) ${unit}`.trim();
}

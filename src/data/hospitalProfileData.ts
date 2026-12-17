export interface LeadershipMember {
  name: string;
  role: string;
  subtitle?: string;
  photo: string;
  bioAnchorId?: string;
}

export interface ExpertBiography {
  id: string;
  kicker: string;
  specialtyLabel: string;
  headline: string;
  name: string;
  role: string;
  hospital: string;
  photo: string;
  intro: string;
  currentRoleStatement: string;
  highlights: Array<{
    value: string;
    label: string;
  }>;
  milestonesTitle: string;
  careerMilestones: string[];
  expertiseTitle: string;
  expertiseParagraphs: string[];
  welcomeStatement: string;
  bookingSpecialty: string;
  bookingButtonLabel: string;
  bookingNote: string;
}

export interface ClinicalDepartment {
  index: string;
  name: string;
  head: string;
  doctors: string;
  nurses: string;
  beds: string;
}

export interface ParaclinicalDepartment {
  index: string;
  name: string;
  head: string;
  staff: string;
}

export interface FunctionalOffice {
  index: string;
  name: string;
  staffCount: number;
}

export interface TechniqueChapter {
  index: number;
  code: string;
  name: string;
  count: number;
}

export interface WorkforceRow {
  category: string;
  fullTime: string;
  partTime: string;
  total: string;
}

export interface FloorDirectoryItem {
  floor: string;
  departments: string;
}

export interface LegalCredential {
  code: string;
  title: string;
  dateOrAuthority: string;
}

export const HOSPITAL_INFO = {
  fullName: 'Bệnh viện Đa khoa Quốc tế An Lão',
  englishName: 'AN LAO INTERNATIONAL HOSPITAL',
  investor: 'Tổng Công ty Hàng Kênh – CTCP (HAKO)',
  slogan: 'Nơi gửi trọn niềm tin',
  address: 'Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng',
  phone: '0225 3825 888',
  email: 'bvquocteanlao@gmail.com',
  branchCode: '0200102626-004',
  registrationDate: '17/06/2026',
  pdfReportPath:
    '/assets/aistudio/Bao_cao_tham_dinh_BVDKQT_An_Lao_05.12.2026_1968edad.pdf',
};

export const KEY_SCALE_METRICS = [
  {
    value: '120',
    unit: 'giường bệnh',
    label: 'Quy mô điều trị nội trú',
    detail: 'Bình quân 181,9 m² / giường bệnh',
  },
  {
    value: '21.829,2',
    unit: 'm² sàn',
    label: 'Tổng diện tích sàn sử dụng',
    detail: 'Trên mặt bằng 7.693 m² · Khối chính 18 tầng',
  },
  {
    value: '298',
    unit: 'nhân sự',
    label: 'Đội ngũ cán bộ toàn viện',
    detail: '181 người hành nghề · 71 Bác sĩ · 94% toàn thời gian',
  },
  {
    value: '3.420',
    unit: 'kỹ thuật',
    label: 'Danh mục kỹ thuật chuyên môn',
    detail: '25 chuyên khoa đề xuất Bộ Y tế phê duyệt',
  },
];

export const LEADERSHIP_TEAM: LeadershipMember[] = [
  {
    name: 'ThS.BS CKI Lê Thị Thúy Nga',
    role: 'Giám đốc điều hành',
    subtitle: 'Quản trị điều hành toàn diện hoạt động khám chữa bệnh',
    photo: '/assets/hospital/director_nga.jpg',
  },
  {
    name: 'PGS.TS.TTƯT.BSCC Trần Hữu Vinh',
    role: 'Phó Giám đốc · Giám đốc chuyên môn Hệ Ngoại',
    subtitle: 'Chuyên gia Ngoại khoa hơn 40 năm kinh nghiệm · Nguyên Trưởng khoa Ngoại Tổng hợp BV Bạch Mai',
    photo: '/assets/hospital/deputy_huu_vinh.jpg',
    bioAnchorId: 'tieu-su-tran-huu-vinh',
  },
  {
    name: 'ThS.BS Nguyễn Quang Vinh',
    role: 'Phó Giám đốc · Giám đốc chuyên môn Hệ Nội',
    subtitle: 'Người chịu trách nhiệm chuyên môn kỹ thuật · Chuyên gia Nội khoa & Nội soi tiêu hóa',
    photo: '/assets/hospital/deputy_quang_vinh.jpg',
    bioAnchorId: 'tieu-su-nguyen-quang-vinh',
  },
];

export const EXPERT_BIOGRAPHIES: ExpertBiography[] = [
  {
    id: 'tieu-su-tran-huu-vinh',
    kicker: 'Chân dung chuyên gia',
    specialtyLabel: 'Ngoại khoa & Ngoại Tổng hợp',
    headline: 'Vững tâm điều trị cùng Bác sĩ cao cấp – Chuyên gia Ngoại khoa hơn 40 năm kinh nghiệm',
    name: 'PGS.TS.TTƯT.BSCC Trần Hữu Vinh',
    role: 'Giám đốc chuyên môn Hệ Ngoại',
    hospital: 'Bệnh viện Đa khoa Quốc tế An Lão',
    photo: '/assets/hospital/deputy_huu_vinh.jpg',
    intro:
      'Tại Bệnh viện Đa khoa Quốc tế An Lão, Phó Giáo sư, Tiến sĩ, Thầy thuốc Ưu tú, Bác sĩ cao cấp (PGS.TS.TTƯT.BSCC) Trần Hữu Vinh – Giám đốc chuyên môn Hệ Ngoại là một trong những chuyên gia đảm nhiệm vai trò quan trọng trong định hướng phát triển chuyên khoa Ngoại – lĩnh vực thế mạnh của bệnh viện.',
    currentRoleStatement:
      'Hiện nay, với cương vị Giám đốc chuyên môn Hệ Ngoại, Bệnh viện Đa khoa Quốc tế An Lão, bác sĩ Trần Hữu Vinh tiếp tục đồng hành cùng công tác phát triển chuyên môn, tham gia khám và điều trị các bệnh lý ngoại khoa.',
    highlights: [
      {
        value: '40+ năm',
        label: 'Kinh nghiệm học tập, nghiên cứu và thực hành Ngoại khoa',
      },
      {
        value: 'Năm 2006',
        label: 'Được phong tặng danh hiệu Thầy thuốc Ưu tú (TTƯT)',
      },
      {
        value: 'Năm 2015',
        label: 'Được công nhận chức danh Phó Giáo sư (PGS)',
      },
    ],
    milestonesTitle: 'Quá trình công tác và dấu mốc danh hiệu',
    careerMilestones: [
      'Hơn 40 năm gắn bó với nghề, tích lũy kinh nghiệm chuyên sâu qua quá trình học tập, nghiên cứu và công tác tại các cơ sở y tế lớn.',
      'Từng đảm nhiệm vị trí Phó Trưởng khoa, Trưởng khoa Ngoại Tổng hợp – Bệnh viện Bạch Mai.',
      'Từng đảm nhiệm vị trí Phó Trưởng khoa, Trưởng khoa Ngoại Tổng hợp – Bệnh viện Đa khoa Quốc tế Hải Phòng.',
      'Năm 2006: Được phong tặng danh hiệu Thầy thuốc Ưu tú.',
      'Năm 2015: Được công nhận chức danh Phó Giáo sư – dấu mốc ghi nhận chặng đường học tập, nghiên cứu và cống hiến trong lĩnh vực y học.',
      'Đương nhiệm Giám đốc chuyên môn Hệ Ngoại – Bệnh viện Đa khoa Quốc tế An Lão.',
    ],
    expertiseTitle: 'Lĩnh vực chuyên môn',
    expertiseParagraphs: [
      'Các lĩnh vực chuyên môn của bác sĩ trải rộng từ bệnh lý tiêu hóa, gan mật tụy, tuyến giáp – tuyến vú đến thoát vị, bệnh lý lồng ngực và ngoại chấn thương.',
    ],
    welcomeStatement:
      'Sự đồng hành của PGS.TS.TTƯT.BSCC. Trần Hữu Vinh – chuyên gia Ngoại khoa với hơn 40 năm kinh nghiệm, trên cương vị Giám đốc chuyên môn Hệ Ngoại, là nền tảng quan trọng để nâng cao năng lực chuyên môn, chất lượng khám và điều trị, mang đến thêm lựa chọn chăm sóc sức khỏe cho người dân An Lão.',
    bookingSpecialty: 'Khoa Ngoại – Liên chuyên khoa',
    bookingButtonLabel: 'Đặt lịch khám Hệ Ngoại',
    bookingNote: 'Đăng ký khám Ngoại khoa (PGS.TS.TTƯT.BSCC Trần Hữu Vinh)',
  },
  {
    id: 'tieu-su-nguyen-quang-vinh',
    kicker: 'Chân dung chuyên gia',
    specialtyLabel: 'Nội khoa & Nội soi tiêu hóa',
    headline: '30 năm ghi dấu trong lĩnh vực Nội khoa và Tiêu hóa',
    name: 'ThS.BS Nguyễn Quang Vinh',
    role: 'Giám đốc chuyên môn Hệ Nội',
    hospital: 'Bệnh viện Đa khoa Quốc tế An Lão',
    photo: '/assets/hospital/deputy_quang_vinh.jpg',
    intro:
      'Gần 30 năm gắn bó với ngành Y, ThS.BS Nguyễn Quang Vinh đã tích lũy bề dày kinh nghiệm trong khám chữa bệnh Nội khoa, nội soi tiêu hóa, đồng thời tham gia nghiên cứu, giảng dạy và đào tạo nhiều thế hệ nhân lực y tế.',
    currentRoleStatement:
      'Hiện nay, bác sĩ đảm nhiệm cương vị Giám đốc chuyên môn Hệ Nội – Bệnh viện Đa khoa Quốc tế An Lão.',
    highlights: [
      {
        value: '30 năm',
        label: 'Kinh nghiệm khám chữa bệnh Nội khoa',
      },
      {
        value: '25 năm',
        label: 'Nội soi tiêu hóa chẩn đoán và can thiệp',
      },
      {
        value: 'Đại học Oita',
        label: 'Đào tạo chẩn đoán ung thư sớm đường tiêu hóa tại Nhật Bản',
      },
    ],
    milestonesTitle: 'Dấu ấn trong hành trình nghề nghiệp',
    careerMilestones: [
      '30 năm kinh nghiệm trong lĩnh vực khám chữa bệnh Nội khoa.',
      '25 năm kinh nghiệm nội soi tiêu hóa chẩn đoán và can thiệp.',
      'Được đào tạo về chẩn đoán ung thư sớm đường tiêu hóa tại Đại học Oita – Nhật Bản.',
      'Nguyên Trưởng khoa Nội – Bệnh viện Đa khoa Đống Đa, Hà Nội.',
      'Nguyên giảng viên thỉnh giảng tại Đại học Y Hà Nội, Đại học Hòa Bình và Học viện Y Dược học cổ truyền Việt Nam.',
      'Phó Chủ tịch kiêm Tổng Thư ký Hội Tiêu hóa Hà Nội.',
      'Ủy viên Ban Chấp hành Hội Khoa học Tiêu hóa Việt Nam.',
      'Ủy viên BCH Liên chi hội Nội soi tiêu hóa Việt Nam nhiệm kỳ I và II.',
    ],
    expertiseTitle: 'Thế mạnh chuyên môn',
    expertiseParagraphs: [
      'Với kinh nghiệm chuyên sâu trong lĩnh vực Nội khoa, nội soi tiêu hóa chẩn đoán và can thiệp, đặc biệt là chẩn đoán sớm ung thư đường tiêu hóa, bác sĩ Nguyễn Quang Vinh có nền tảng chuyên môn vững vàng cùng kinh nghiệm thực tiễn phong phú.',
      'Tại Bệnh viện Đa khoa Quốc tế An Lão, bác sĩ sẽ cùng đội ngũ y bác sĩ phát triển chuyên môn Hệ Nội, nâng cao năng lực chẩn đoán và điều trị, góp phần mang đến cho người dân cơ hội tiếp cận các dịch vụ y tế chất lượng ngay tại địa phương.',
    ],
    welcomeStatement:
      'Bệnh viện Đa khoa Quốc tế An Lão trân trọng chào đón ThS.BS Nguyễn Quang Vinh trên hành trình mới, cùng chung tay xây dựng đội ngũ chuyên gia vững chuyên môn, tận tâm với người bệnh.',
    bookingSpecialty: 'Khoa Nội',
    bookingButtonLabel: 'Đặt lịch khám Hệ Nội – Tiêu hóa',
    bookingNote: 'Đăng ký khám Nội khoa – Tiêu hóa (ThS.BS Nguyễn Quang Vinh)',
  },
];

export const CLINICAL_DEPARTMENTS: ClinicalDepartment[] = [
  {
    index: '01',
    name: 'Khoa Khám bệnh',
    head: 'BSCKI. Vũ Thị Lê Hạnh',
    doctors: '09 (+02 BTG)',
    nurses: '10',
    beds: 'Ngoại trú',
  },
  {
    index: '02',
    name: 'Khoa Hồi sức cấp cứu – Thận nhân tạo',
    head: 'BS. Phạm Thị Huyền',
    doctors: '06',
    nurses: '09',
    beds: '05 (01 HSTC)',
  },
  {
    index: '03',
    name: 'Khoa Nội',
    head: 'BSCKI. Đặng Thị Thêu',
    doctors: '06',
    nurses: '11',
    beds: '30',
  },
  {
    index: '04',
    name: 'Khoa Ngoại – Liên chuyên khoa',
    head: 'BSCKII. Quản Quốc Quyền',
    doctors: '13 (+06 BTG)',
    nurses: '13',
    beds: '25',
  },
  {
    index: '05',
    name: 'Khoa Nhi',
    head: 'BSCKI. Phạm Thị Hà',
    doctors: '04 (+01 BTG)',
    nurses: '11',
    beds: '30',
  },
  {
    index: '06',
    name: 'Khoa Sản phụ khoa',
    head: 'BSCKII. Nguyễn Thị Hương',
    doctors: '05 (+01 BTG)',
    nurses: '13 (ĐD, NHS)',
    beds: '25',
  },
  {
    index: '07',
    name: 'Khoa Y học cổ truyền – Phục hồi chức năng',
    head: 'BS. Lê Thị Luyến',
    doctors: '03 (+01 BTG)',
    nurses: '05 (ĐD, KTV)',
    beds: '05',
  },
  {
    index: '08',
    name: 'Khoa Gây mê hồi sức',
    head: 'BSCKII. Trần Văn Út',
    doctors: '04',
    nurses: '10',
    beds: '03 bàn mổ',
  },
];

export const PARACLINICAL_DEPARTMENTS: ParaclinicalDepartment[] = [
  {
    index: '01',
    name: 'Khoa Chẩn đoán hình ảnh – Thăm dò chức năng',
    head: 'BSCKI. Nguyễn Tiến Thịnh',
    staff: '05 Bác sĩ (+02 BTG) · 12 ĐD/KTV',
  },
  {
    index: '02',
    name: 'Khoa Xét nghiệm',
    head: 'DSCKI. Phạm Thị Lan',
    staff: '01 Bác sĩ (+01 BTG) · 10 ĐD/KTV (01 BTG)',
  },
  {
    index: '03',
    name: 'Khoa Dược',
    head: 'DSĐH. Bùi Thị Huyền Trang',
    staff: '09 Dược sĩ phụ trách cấp phát & dược lâm sàng',
  },
  {
    index: '04',
    name: 'Khoa Dinh dưỡng',
    head: 'BS. Từ Thị Mai',
    staff: '02 cán bộ chuyên trách dinh dưỡng tiết chế',
  },
];

export const FUNCTIONAL_OFFICES: FunctionalOffice[] = [
  { index: '01', name: 'Kế hoạch tổng hợp – Quản lý chất lượng', staffCount: 17 },
  { index: '02', name: 'Điều dưỡng – Kiểm soát nhiễm khuẩn', staffCount: 12 },
  { index: '03', name: 'Tài chính – Kế toán', staffCount: 10 },
  { index: '04', name: 'Công tác xã hội', staffCount: 8 },
  { index: '05', name: 'Bộ phận Bếp ăn', staffCount: 8 },
  { index: '06', name: 'Tổ chức – Hành chính', staffCount: 5 },
  { index: '07', name: 'Công nghệ thông tin', staffCount: 3 },
  { index: '08', name: 'Bộ phận Truyền thông', staffCount: 2 },
];

export const WORKFORCE_BREAKDOWN: WorkforceRow[] = [
  { category: 'Phó giáo sư', fullTime: '02', partTime: '—', total: '02' },
  { category: 'Tiến sĩ', fullTime: '—', partTime: '01', total: '01' },
  { category: 'Thạc sĩ', fullTime: '07', partTime: '—', total: '07' },
  { category: 'Bác sĩ Chuyên khoa II (BSCKII)', fullTime: '05', partTime: '03', total: '08' },
  { category: 'Bác sĩ Chuyên khoa I (BSCKI)', fullTime: '22', partTime: '06', total: '28' },
  { category: 'Bác sĩ Nội trú (BSNT)', fullTime: '01', partTime: '—', total: '01' },
  { category: 'Bác sĩ', fullTime: '26', partTime: '04', total: '30' },
  { category: 'Dược sĩ', fullTime: '05', partTime: '—', total: '05' },
  { category: 'Kỹ thuật viên / Điều dưỡng / Hộ sinh', fullTime: '117', partTime: '01', total: '118' },
  { category: 'Nhân viên khối nghiệp vụ', fullTime: '50', partTime: '—', total: '50' },
];

export const TECHNIQUE_CHAPTERS: TechniqueChapter[] = [
  { index: 1, code: '01', name: 'Hồi sức cấp cứu và chống độc', count: 150 },
  { index: 2, code: '02', name: 'Nội khoa', count: 146 },
  { index: 3, code: '03', name: 'Nhi khoa', count: 409 },
  { index: 4, code: '05', name: 'Da liễu', count: 18 },
  { index: 5, code: '06', name: 'Tâm thần', count: 1 },
  { index: 6, code: '07', name: 'Nội tiết', count: 40 },
  { index: 7, code: '08', name: 'Y học cổ truyền', count: 196 },
  { index: 8, code: '09', name: 'Gây mê hồi sức', count: 715 },
  { index: 9, code: '10', name: 'Ngoại khoa', count: 472 },
  { index: 10, code: '11', name: 'Bỏng', count: 33 },
  { index: 11, code: '12', name: 'Ung bướu', count: 32 },
  { index: 12, code: '13', name: 'Phụ sản', count: 145 },
  { index: 13, code: '14', name: 'Mắt', count: 35 },
  { index: 14, code: '15', name: 'Tai Mũi Họng', count: 83 },
  { index: 15, code: '16', name: 'Răng – Hàm – Mặt', count: 58 },
  { index: 16, code: '17', name: 'Phục hồi chức năng', count: 44 },
  { index: 17, code: '18', name: 'Điện quang', count: 263 },
  { index: 18, code: '20', name: 'Nội soi chẩn đoán can thiệp', count: 35 },
  { index: 19, code: '21', name: 'Thăm dò chức năng', count: 25 },
  { index: 20, code: '22', name: 'Huyết học truyền máu', count: 66 },
  { index: 21, code: '23', name: 'Hóa sinh', count: 136 },
  { index: 22, code: '24', name: 'Vi sinh – Ký sinh trùng', count: 125 },
  { index: 23, code: '25', name: 'Giải phẫu bệnh', count: 46 },
  { index: 24, code: '27', name: 'Phẫu thuật nội soi', count: 121 },
  { index: 25, code: '28', name: 'Phẫu thuật tạo hình thẩm mỹ', count: 26 },
];

export const MEDICAL_EQUIPMENT_LIST = [
  'Hệ thống Cộng hưởng từ (MRI) 1.5 Tesla & Chụp cắt lớp vi tính uCT 780 (80 dãy 160 lát)',
  'Hệ thống xét nghiệm tự động nhập khẩu từ Beckman Coulter, Roche và hệ thống vận chuyển mẫu bệnh phẩm tự động',
  'Hệ thống phẫu thuật nội soi Karl Storz & 03 phòng mổ áp lực dương đạt chuẩn quốc tế',
  'Máy siêu âm màu 4D thế hệ mới và siêu âm tim chuyên sâu',
  'Hệ thống X-quang kỹ thuật số (05 thiết bị được Sở KH&CN cấp phép an toàn bức xạ)',
  'Máy thở Puritan Bennett 840 và 980 cùng hệ thống thận nhân tạo hiện đại',
  'Dao mổ điện cao tần tích hợp công nghệ hàn mạch Ligasure',
  'Hệ thống khám và điều trị chuyên sâu Tai – Mũi – Họng, Nội soi tiêu hóa can thiệp',
];

export const BUILDING_1_FLOORS: FloorDirectoryItem[] = [
  {
    floor: 'Tầng 1',
    departments:
      'Quầy đón tiếp, CSKH, Quầy thanh toán, Nhà thuốc, Cấp phát thuốc BHYT, Khu Hồi sức cấp cứu',
  },
  {
    floor: 'Tầng 2',
    departments:
      'Khu Khám bệnh ngoại trú (Sản – Phụ, Tai Mũi Họng, Răng Hàm Mặt, Mắt, các phòng khám chuyên khoa)',
  },
  {
    floor: 'Tầng 3',
    departments: 'Khu lấy mẫu, Nội soi, Chẩn đoán hình ảnh; Khu khám sức khỏe đoàn',
  },
  { floor: 'Tầng 4', departments: 'Khu phẫu thuật – Đẻ (03 phòng mổ chuẩn quốc tế)' },
  { floor: 'Tầng 5', departments: 'Khu chạy thận nhân tạo, Khoa Xét nghiệm trung tâm' },
  { floor: 'Tầng 6 – 7', departments: 'Khoa Ngoại – Liên chuyên khoa' },
  { floor: 'Tầng 7 – 8', departments: 'Khoa Sản phụ khoa' },
  { floor: 'Tầng 9 – 10', departments: 'Khoa Nội tổng hợp' },
  { floor: 'Tầng 10 – 11', departments: 'Khoa Nhi' },
  { floor: 'Tầng 12 – 14', departments: 'Khu dự phòng mở rộng điều trị nội trú' },
  { floor: 'Tầng 15', departments: 'Khu nhà ở chuyên gia y tế' },
  { floor: 'Tầng 16', departments: 'Khu bếp dinh dưỡng và căng tin bệnh viện' },
  { floor: 'Tầng 17 – 18', departments: 'Khu văn phòng, phòng họp, Hội trường và kho thiết bị' },
];

export const BUILDING_2_FLOORS: FloorDirectoryItem[] = [
  { floor: 'Tầng 1 – 2', departments: 'Khu kỹ thuật phụ trợ, khí y tế trung tâm và kiểm soát nhiễm khuẩn' },
  { floor: 'Tầng 3', departments: 'Khoa Y học cổ truyền – Phục hồi chức năng' },
];

export const TECHNICAL_INFRASTRUCTURE = [
  {
    title: 'Nguồn điện & dự phòng',
    detail: 'Hệ thống 22/0,4 kV, máy biến áp 2.000 kVA, máy phát dự phòng 1.500 kVA và UPS cho khu trọng yếu.',
  },
  {
    title: 'Cấp nước & R.O y tế',
    detail: 'Nước máy do Công ty TNHH Cấp thoát nước 23-8 cung cấp, tích hợp hệ thống lọc R.O đạt chuẩn chạy thận.',
  },
  {
    title: 'Khí y tế trung tâm',
    detail: 'Hệ thống Oxy, khí nén, khí hút, CO2 đã kiểm định an toàn (hiệu lực đến 26/08/2029).',
  },
  {
    title: 'Phòng cháy chữa cháy',
    detail: 'Báo cháy tự động, chữa cháy Sprinkler, khí sạch FM200, tăng áp hút khói — nghiệm thu số 423/NT-PC07.',
  },
  {
    title: 'Thang máy & thang cuốn',
    detail: '05 thang máy tòa nhà 1, 01 thang máy tòa nhà 2 và 04 thang cuốn tầng 1–3 đã kiểm định an toàn.',
  },
  {
    title: 'Phần mềm HIS · PACS · LIS',
    detail: 'Quản lý bệnh viện, lưu trữ truyền tải hình ảnh y tế thông minh, quản lý xét nghiệm và chuông gọi y tá toàn viện.',
  },
];

export const LEGAL_CREDENTIALS: LegalCredential[] = [
  {
    code: '0200102626-004',
    title: 'Giấy chứng nhận đăng ký hoạt động chi nhánh',
    dateOrAuthority: 'Sở Tài chính TP. Hải Phòng · 17/06/2026',
  },
  {
    code: '59/GPXD',
    title: 'Giấy phép xây dựng công trình cấp II (18 tầng)',
    dateOrAuthority: 'Sở Xây dựng TP. Hải Phòng · 09/06/2025',
  },
  {
    code: '611/TB-SXD',
    title: 'Thông báo nghiệm thu hoàn thành xây dựng công trình',
    dateOrAuthority: 'Sở Xây dựng TP. Hải Phòng · 08/09/2026',
  },
  {
    code: '423/NT-PC07',
    title: 'Chấp thuận kết quả nghiệm thu về Phòng cháy chữa cháy',
    dateOrAuthority: 'Phòng Cảnh sát PCCC&CNCH, Công an TP. HP · 24/06/2026',
  },
  {
    code: '14/GPMT-UBND',
    title: 'Giấy phép môi trường & vận hành xử lý nước thải VESA',
    dateOrAuthority: 'UBND huyện An Lão · 29/04/2025',
  },
  {
    code: '1351/GP-SKHCN',
    title: 'Giấy phép tiến hành công việc bức xạ (05 thiết bị X-quang)',
    dateOrAuthority: 'Sở Khoa học & Công nghệ TP. Hải Phòng · 13/11/2026',
  },
];

export const PROFESSIONAL_PARTNERS = [
  'Bệnh viện Hữu nghị Việt Tiệp',
  'Bệnh viện Đa khoa Quốc tế Hải Phòng',
  'Bệnh viện Quốc tế Sản Nhi Hải Phòng',
  'Bệnh viện Mắt Hải Phòng',
  'Bệnh viện Sức khỏe Tâm thần Hải Phòng',
  'Trung tâm Cấp cứu 115 Hải Phòng',
];

export const HANG_KENH_ECOSYSTEM = [
  {
    name: 'Bệnh viện Đa khoa Quốc tế Hải Phòng',
    detail: 'Cơ sở trọng điểm 23 tầng tại số 124 Nguyễn Đức Cảnh, TP. Hải Phòng — trung tâm hỗ trợ chuyên môn tuyến đầu.',
  },
  {
    name: 'Bệnh viện Quốc tế Sản Nhi Hải Phòng',
    detail: 'Chuyên sâu Sản – Phụ khoa và Nhi khoa chất lượng cao thuộc Tổng Công ty Hàng Kênh.',
  },
  {
    name: 'Bệnh viện Đa khoa Quốc tế Hải Phòng – Vĩnh Bảo',
    detail: 'Mở rộng dịch vụ khám chữa bệnh chuẩn quốc tế phục vụ nhân dân khu vực phía Nam thành phố.',
  },
  {
    name: 'Bệnh viện Đa khoa Quốc tế An Lão',
    detail: 'Phát triển kế thừa từ Phòng khám Quốc tế Quang Thanh (từ 2019), nâng tầm thành bệnh viện đa khoa 18 tầng tại Thôn Câu Hạ A, xã An Quang.',
  },
];

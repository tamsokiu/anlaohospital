import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FileSearch,
  LogIn,
  Mail,
  MapPin,
  Menu,
  Phone,
  Search,
  ShieldCheck,
  Stethoscope,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import {
  mapSpecialtyToDepartment,
  submitPublicAppointment,
} from '../services/appointmentService';
import {
  subscribeDoctorDirectory,
  type DoctorDirectoryEntry,
} from '../services/doctorDirectoryService';
import type { PatientGender } from '../types';
import {
  BUILDING_1_FLOORS,
  BUILDING_2_FLOORS,
  CLINICAL_DEPARTMENTS,
  EXPERT_BIOGRAPHIES,
  FUNCTIONAL_OFFICES,
  HANG_KENH_ECOSYSTEM,
  HOSPITAL_INFO,
  KEY_SCALE_METRICS,
  LEADERSHIP_TEAM,
  LEGAL_CREDENTIALS,
  MEDICAL_EQUIPMENT_LIST,
  PARACLINICAL_DEPARTMENTS,
  PROFESSIONAL_PARTNERS,
  TECHNICAL_INFRASTRUCTURE,
  TECHNIQUE_CHAPTERS,
  WORKFORCE_BREAKDOWN,
} from '../data/hospitalProfileData';

type OrgTab = 'clinical' | 'paraclinical' | 'techniques' | 'workforce';
type FacilityTab = 'building1' | 'building2' | 'infra';

interface ResilientPhotoProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

const ResilientPhoto: React.FC<ResilientPhotoProps> = ({
  src,
  alt,
  className = '',
  fallbackTitle,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`bg-gradient-to-br from-slate-100 via-sky-50 to-slate-200 flex flex-col items-center justify-center p-6 text-center ${className}`}
      >
        <Building2 className="w-8 h-8 text-sky-700/70 mb-2" />
        <p className="text-xs font-medium text-slate-600">{fallbackTitle || alt}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const HospitalHomePage: React.FC = () => {
  const { firebaseUser, accountState, serverVerified, authReady } = useAuth();
  const isLoggedIn = Boolean(authReady && firebaseUser && serverVerified && accountState === 'active');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orgTab, setOrgTab] = useState<OrgTab>('clinical');
  const [techniqueSearch, setTechniqueSearch] = useState('');
  const [facilityTab, setFacilityTab] = useState<FacilityTab>('building1');

  // Consultation / Appointment Registration Form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState<PatientGender>('Nam');
  const [specialty, setSpecialty] = useState('Khoa Khám bệnh tổng quát');
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [doctorDirectory, setDoctorDirectory] = useState<DoctorDirectoryEntry[]>([]);
  const [preferredDate, setPreferredDate] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<{
    code: string;
    fullName: string;
    phone: string;
    specialty: string;
    department: string;
    doctorName: string;
    preferredDate: string;
  } | null>(null);

  useEffect(() => {
    return subscribeDoctorDirectory(setDoctorDirectory);
  }, []);

  const mappedDepartment = useMemo(() => mapSpecialtyToDepartment(specialty), [specialty]);

  const departmentDoctors = useMemo(
    () => doctorDirectory.filter((d) => d.department === mappedDepartment),
    [doctorDirectory, mappedDepartment]
  );

  const selectedDoctor = useMemo(
    () => departmentDoctors.find((d) => d.uid === selectedDoctorId) || null,
    [departmentDoctors, selectedDoctorId]
  );

  const filteredTechniques = useMemo(() => {
    const q = techniqueSearch.trim().toLowerCase();
    if (!q) return TECHNIQUE_CHAPTERS;
    return TECHNIQUE_CHAPTERS.filter(
      (item) => item.name.toLowerCase().includes(q) || item.code.includes(q)
    );
  }, [techniqueSearch]);

  const totalFilteredTechniques = useMemo(
    () => filteredTechniques.reduce((sum, item) => sum + item.count, 0),
    [filteredTechniques]
  );

  const handleSpecialtyChange = (nextSpecialty: string) => {
    setSpecialty(nextSpecialty);
    const nextDept = mapSpecialtyToDepartment(nextSpecialty);
    if (selectedDoctorId) {
      const stillValid = doctorDirectory.some(
        (d) => d.uid === selectedDoctorId && d.department === nextDept
      );
      if (!stillValid) {
        setSelectedDoctorId('');
      }
    }
  };

  const handleRegistrationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = fullName.trim();
    const cleanPhone = phone.replace(/[\s.-]/g, '');

    if (cleanName.length < 2) {
      setFormError('Vui lòng nhập đầy đủ họ và tên người cần tư vấn khám bệnh.');
      return;
    }

    if (!/^(0|\+84)[35789]\d{8}$/.test(cleanPhone)) {
      setFormError('Số điện thoại chưa hợp lệ. Vui lòng nhập số điện thoại Việt Nam gồm 10 chữ số.');
      return;
    }

    setSubmittingBooking(true);
    try {
      const created = await submitPublicAppointment({
        fullName: cleanName,
        phone: cleanPhone,
        dob,
        gender,
        specialty,
        preferredDate,
        note,
        doctorId: selectedDoctor?.uid || '',
        doctorName: selectedDoctor?.displayName || '',
      });

      setSubmittedTicket({
        code: created.ticketCode,
        fullName: cleanName,
        phone: cleanPhone,
        specialty,
        department: created.department,
        doctorName: selectedDoctor?.displayName || '',
        preferredDate: preferredDate || 'Sớm nhất trong ngày làm việc',
      });
    } catch (err) {
      setFormError(
        `Không thể gửi phiếu đặt lịch lúc này (${extractFriendlyFirebaseError(err)}). Vui lòng thử lại hoặc gọi tổng đài ${HOSPITAL_INFO.phone}.`
      );
    } finally {
      setSubmittingBooking(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Navigation Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Logo & Wordmark */}
          <a
            href="#top"
            className="flex items-center gap-2.5 text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/759253931_122100941169407927_8151425816160383474_n_c454896d.jpg"
              alt="Logo Bệnh viện Đa khoa Quốc tế An Lão"
              className="w-9 h-9 rounded-full bg-white object-contain shrink-0"
            />
            <span>Bệnh viện Đa khoa Quốc tế An Lão</span>
          </a>

          {/* Zone 2: 5 Concise Single-Line Nav Links */}
          <nav
            aria-label="Điều hướng chính"
            className="hidden lg:flex items-center gap-5 xl:gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#gioi-thieu"
              className="hover:text-sky-700 transition-colors whitespace-nowrap shrink-0"
            >
              Giới thiệu
            </a>
            <a
              href="#chuyen-khoa"
              className="hover:text-sky-700 transition-colors whitespace-nowrap shrink-0"
            >
              Chuyên khoa
            </a>
            <a
              href="#thiet-bi"
              className="hover:text-sky-700 transition-colors whitespace-nowrap shrink-0"
            >
              Trang thiết bị
            </a>
            <a
              href="#co-so-vat-chat"
              className="hover:text-sky-700 transition-colors whitespace-nowrap shrink-0"
            >
              Cơ sở vật chất
            </a>
            <a
              href="#lien-he"
              className="hover:text-sky-700 transition-colors whitespace-nowrap shrink-0"
            >
              Liên hệ
            </a>
          </nav>

          {/* Zone 3: Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/tra-cuu-don-thuoc"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FileSearch className="w-4 h-4" />
              Tra cứu đơn thuốc
            </Link>
            <Link
              to={isLoggedIn ? '/dashboard' : '/login'}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4 text-sky-700" />
              {isLoggedIn ? 'Hệ thống nội bộ' : 'Đăng nhập'}
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
              aria-label="Mở trình đơn điều hướng"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
            <div className="flex flex-col space-y-2 text-sm font-medium text-slate-700">
              <a
                href="#gioi-thieu"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 hover:text-sky-700"
              >
                Giới thiệu
              </a>
              <a
                href="#chuyen-khoa"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 hover:text-sky-700"
              >
                Chuyên khoa & Nhân lực
              </a>
              <a
                href="#thiet-bi"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 hover:text-sky-700"
              >
                Trang thiết bị y tế
              </a>
              <a
                href="#co-so-vat-chat"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 hover:text-sky-700"
              >
                Cơ sở vật chất & Sơ đồ tầng
              </a>
              <a
                href="#lien-he"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 hover:text-sky-700"
              >
                Liên hệ & Đăng ký khám
              </a>
            </div>
            <div className="pt-3 border-t border-slate-100 flex flex-col gap-2">
              <Link
                to="/tra-cuu-don-thuoc"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-sky-700 rounded-lg"
              >
                <FileSearch className="w-4 h-4" />
                Tra cứu đơn thuốc điện tử
              </Link>
              <Link
                to={isLoggedIn ? '/dashboard' : '/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg"
              >
                {isLoggedIn ? 'Vào hệ thống quản lý nội bộ' : 'Đăng nhập nhân sự bệnh viện'}
              </Link>
            </div>
          </div>
        )}
      </header>

      <main id="top">
        {/* HERO SECTION — Asymmetric Editorial Split + Full-Width Proof Strip */}
        <section className="border-b border-slate-200 bg-slate-50/60">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 lg:pt-14 lg:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              {/* Left Narrative Column */}
              <div className="lg:col-span-6 flex flex-col justify-between py-2">
                <div>
                  <p className="text-xs sm:text-sm font-medium text-sky-800">
                    {HOSPITAL_INFO.investor}
                    <span className="mx-2 text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    {HOSPITAL_INFO.slogan}
                  </p>

                  <h1 className="mt-4 text-[clamp(2.2rem,3.8vw,3.4rem)] font-extrabold tracking-tight text-slate-950 leading-[1.1] text-balance">
                    Chăm sóc sức khỏe chuẩn quốc tế ngay tại cửa ngõ phía Tây Hải Phòng
                  </h1>

                  <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
                    <strong className="font-semibold text-slate-900">
                      {HOSPITAL_INFO.fullName}
                    </strong>{' '}
                    ({HOSPITAL_INFO.englishName}) được đầu tư xây dựng theo mô hình bệnh viện –
                    khách sạn hiện đại quy mô 18 tầng, kế thừa nền tảng từ Phòng khám Quốc tế Quang
                    Thanh, mang đến dịch vụ khám chữa bệnh đa khoa chuyên sâu với hệ thống trang
                    thiết bị đồng bộ và đội ngũ bác sĩ giàu kinh nghiệm.
                  </p>

                  {/* Official Address & Contact Metadata (Unboxed, clean typographic rhythm) */}
                  <div className="mt-6 pt-5 border-t border-slate-200 space-y-2 text-sm text-slate-700">
                    <p className="flex items-start gap-2.5">
                      <MapPin className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                      <span>
                        <strong className="font-semibold text-slate-900">Địa chỉ:</strong>{' '}
                        {HOSPITAL_INFO.address}
                      </span>
                    </p>
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
                      <span className="inline-flex items-center gap-2 font-mono-tabular">
                        <Phone className="w-4 h-4 text-sky-700 shrink-0" />
                        <a
                          href={`tel:${HOSPITAL_INFO.phone.replace(/[\s.]/g, '')}`}
                          className="font-semibold text-slate-900 hover:text-sky-700"
                        >
                          {HOSPITAL_INFO.phone}
                        </a>
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <Mail className="w-4 h-4 text-sky-700 shrink-0" />
                        <a
                          href={`mailto:${HOSPITAL_INFO.email}`}
                          className="hover:text-sky-700"
                        >
                          {HOSPITAL_INFO.email}
                        </a>
                      </span>
                    </p>
                  </div>
                </div>

                {/* Primary & Secondary Actions */}
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    to="/tra-cuu-don-thuoc"
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <FileSearch className="w-4 h-4" />
                    Tra cứu đơn thuốc điện tử
                  </Link>
                  <a
                    href="#lien-he"
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Đăng ký tư vấn khám bệnh
                  </a>
                  <Link
                    to={isLoggedIn ? '/dashboard' : '/login'}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-sky-800 hover:text-sky-950 transition-colors whitespace-nowrap"
                  >
                    {isLoggedIn ? 'Vào hệ thống nội bộ' : 'Cổng nhân sự bệnh viện'}
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              {/* Right Focal Architectural Photograph */}
              <div className="lg:col-span-6">
                <div className="relative h-full min-h-[320px] sm:min-h-[420px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                  <ResilientPhoto
                    src="/assets/hospital/building_day.jpg"
                    alt="Toàn cảnh tòa nhà 18 tầng Bệnh viện Đa khoa Quốc tế An Lão tại Thôn Câu Hạ A, xã An Quang, TP. Hải Phòng"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent p-5 sm:p-6">
                    <p className="text-xs text-sky-200 font-medium">
                      Tòa nhà chính 18 tầng · Tòa nhà phụ trợ 03 tầng + tum
                    </p>
                    <p className="text-sm sm:text-base font-semibold text-white mt-0.5">
                      Bệnh viện Đa khoa Quốc tế An Lão — {HOSPITAL_INFO.address}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Full-Width 4-Column Scale Metrics Strip */}
            <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              {KEY_SCALE_METRICS.map((metric) => (
                <div key={metric.label} className="p-5 sm:p-6">
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold tracking-tight text-slate-950 font-mono-tabular">
                      {metric.value}
                    </span>
                    <span className="text-xs font-semibold text-sky-700">{metric.unit}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-slate-900">{metric.label}</p>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">{metric.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 1: GIỚI THIỆU, HỆ SINH THÁI HÀNG KÊNH & PHÁP LÝ */}
        <section id="gioi-thieu" className="py-16 lg:py-24 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
              {/* Left 7 Columns: Ecosystem & Clinical Partnerships */}
              <div className="lg:col-span-7 space-y-10">
                <div>
                  <p className="text-xs font-semibold text-sky-700">
                    01. Tổng quan & Hệ thống Y tế Hàng Kênh
                  </p>
                  <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                    Thành viên chiến lược trong mạng lưới y tế chất lượng cao của Tổng Công ty Hàng Kênh
                  </h2>
                  <p className="mt-4 text-base text-slate-600 leading-relaxed">
                    Là đơn vị tiên phong xã hội hóa y tế tại thành phố Hải Phòng,{' '}
                    <strong className="font-semibold text-slate-900">
                      Tổng Công ty Hàng Kênh – CTCP
                    </strong>{' '}
                    đã xây dựng chuỗi bệnh viện và phòng khám đa khoa – chuyên khoa liên hoàn. Sau
                    giai đoạn đặt nền móng bằng Phòng khám Quốc tế Quang Thanh từ năm 2019, Bệnh
                    viện Đa khoa Quốc tế An Lão chính thức hoàn thiện hạ tầng 18 tầng tại{' '}
                    <strong className="font-semibold text-slate-900">{HOSPITAL_INFO.address}</strong>{' '}
                    để người dân khu vực An Lão và vùng lân cận tiếp cận dịch vụ y tế chuyên sâu
                    ngay tại địa phương, góp phần giảm tải cho các bệnh viện tuyến trung tâm.
                  </p>
                </div>

                {/* Hang Kenh Network List */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 border-t border-slate-200">
                  {HANG_KENH_ECOSYSTEM.map((unit) => (
                    <div key={unit.name} className="space-y-1.5">
                      <h3 className="text-sm font-bold text-slate-900">{unit.name}</h3>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {unit.detail}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Professional Cooperation & 24/7 Emergency */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Hợp tác chuyên môn tuyến đầu & Vận chuyển cấp cứu 24/7
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Ký kết hỗ trợ chuyên môn toàn diện, hội chẩn liên viện và chuyển tuyến kịp thời
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-sky-800 font-mono-tabular whitespace-nowrap">
                      04 xe cứu thương đạt chuẩn
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm text-slate-700">
                    {PROFESSIONAL_PARTNERS.map((partner) => (
                      <div key={partner} className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-sky-700 shrink-0" />
                        <span>{partner}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right 5 Columns: Night Facade + Legal Credentials */}
              <div className="lg:col-span-5 space-y-6">
                <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-900">
                  <ResilientPhoto
                    src="/assets/hospital/building_night.jpg"
                    alt="Bệnh viện Đa khoa Quốc tế An Lão về đêm"
                    className="w-full h-64 sm:h-72 object-cover"
                  />
                  <div className="p-4 bg-slate-950 text-white">
                    <p className="text-xs text-sky-300 font-medium">
                      Thường trực cấp cứu & điều trị nội trú 24/7
                    </p>
                    <p className="text-sm font-semibold mt-0.5">
                      Công trình hoàn thành nghiệm thu xây dựng, PCCC và an toàn bức xạ
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-sky-700" />
                      Hồ sơ pháp lý & An toàn công trình
                    </h3>
                    <span className="text-xs text-slate-500">Đầy đủ hiệu lực</span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {LEGAL_CREDENTIALS.map((doc) => (
                      <div key={doc.code} className="px-5 py-3">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="text-xs font-semibold text-slate-900">{doc.title}</p>
                          <span className="text-[11px] font-mono-tabular font-semibold text-sky-800 shrink-0">
                            {doc.code}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{doc.dateOrAuthority}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: BAN GIÁM ĐỐC & CƠ CẤU KHOA PHÒNG / 3.420 KỸ THUẬT */}
        <section id="chuyen-khoa" className="py-16 lg:py-24 bg-slate-50/70 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
            {/* Leadership Header + 3 Real Portraits */}
            <div className="space-y-8">
              <div className="max-w-3xl">
                <p className="text-xs font-semibold text-sky-700">
                  02. Ban Giám đốc & Tổ chức Chuyên môn
                </p>
                <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                  Đội ngũ lãnh đạo đầu ngành và 20 khoa, phòng chức năng vận hành đồng bộ
                </h2>
                <p className="mt-3 text-base text-slate-600 leading-relaxed">
                  Tổng nhân lực toàn viện đạt <strong className="font-semibold text-slate-900">298 người</strong>,
                  trong đó có <strong className="font-semibold text-slate-900">181 người hành nghề</strong> (71 Bác sĩ,
                  83 Điều dưỡng, 03 Hộ sinh, 18 Kỹ thuật viên, 05 Dược sĩ, 01 Dinh dưỡng) với 94,0% nhân sự
                  chuyên môn làm việc toàn thời gian.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {LEADERSHIP_TEAM.map((leader) => (
                  <div
                    key={leader.name}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[4/4.3] bg-slate-100 overflow-hidden">
                      <ResilientPhoto
                        src={leader.photo}
                        alt={leader.name}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-sky-700">{leader.role}</p>
                        <h3 className="text-base font-bold text-slate-950 mt-1">{leader.name}</h3>
                        {leader.subtitle && (
                          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                            {leader.subtitle}
                          </p>
                        )}
                      </div>
                      {leader.bioAnchorId && (
                        <a
                          href={`#${leader.bioAnchorId}`}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-900 transition-colors w-fit"
                        >
                          Xem tiểu sử chuyên gia
                          <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Featured Expert Biographies — Editorial Portraits & Career Milestones */}
              <div className="space-y-8">
                {EXPERT_BIOGRAPHIES.map((expert) => (
                  <article
                    key={expert.id}
                    id={expert.id}
                    className="scroll-mt-24 bg-white border border-slate-200 rounded-2xl overflow-hidden"
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                      {/* Left 4 Columns: Portrait, Credentials Summary & Booking CTA */}
                      <div className="lg:col-span-4 bg-slate-50 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
                        <div className="aspect-[4/4.4] lg:aspect-[4/4.5] bg-slate-200 overflow-hidden">
                          <ResilientPhoto
                            src={expert.photo}
                            alt={expert.name}
                            className="w-full h-full object-cover object-top"
                          />
                        </div>

                        <div className="p-6 flex-1 flex flex-col justify-between gap-6">
                          <div className="space-y-4">
                            <div>
                              <p className="text-xs font-semibold text-sky-700">{expert.role}</p>
                              <h3 className="text-xl font-bold text-slate-950 mt-1">
                                {expert.name}
                              </h3>
                              <p className="text-xs text-slate-500 mt-1">{expert.hospital}</p>
                            </div>

                            <div className="divide-y divide-slate-200 border-t border-slate-200">
                              {expert.highlights.map((item) => (
                                <div key={item.label} className="py-3">
                                  <p className="text-base font-bold font-mono-tabular text-sky-900">
                                    {item.value}
                                  </p>
                                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                                    {item.label}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>

                          <a
                            href="#lien-he"
                            onClick={() => {
                              setSubmittedTicket(null);
                              handleSpecialtyChange(expert.bookingSpecialty);
                              const targetDept = mapSpecialtyToDepartment(expert.bookingSpecialty);
                              const expertNameLower = expert.name.toLowerCase();
                              const matchedDoc = doctorDirectory.find((d) => {
                                if (d.department !== targetDept) return false;
                                const docNameLower = d.displayName.toLowerCase();
                                return (
                                  docNameLower.includes(expertNameLower) ||
                                  expertNameLower.includes(docNameLower)
                                );
                              });
                              setSelectedDoctorId(matchedDoc ? matchedDoc.uid : '');
                              setNote(expert.bookingNote);
                            }}
                            className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 text-sm font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors whitespace-nowrap"
                          >
                            {expert.bookingButtonLabel}
                            <ArrowRight className="w-4 h-4 shrink-0" />
                          </a>
                        </div>
                      </div>

                      {/* Right 8 Columns: Editorial Biography, Milestones & Clinical Strengths */}
                      <div className="lg:col-span-8 p-6 sm:p-8 lg:p-10 flex flex-col justify-between space-y-8">
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-semibold text-sky-700">{expert.kicker}</span>
                            <span aria-hidden="true">·</span>
                            <span>{expert.specialtyLabel}</span>
                          </div>

                          <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance leading-snug">
                            {expert.headline}
                          </h3>

                          <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                            {expert.intro}
                          </p>

                          <p className="text-sm sm:text-base font-semibold text-slate-900 leading-relaxed">
                            {expert.currentRoleStatement}
                          </p>
                        </div>

                        {/* Career Milestones */}
                        <div className="pt-6 border-t border-slate-200 space-y-4">
                          <h4 className="text-sm font-bold text-slate-950">
                            {expert.milestonesTitle}
                          </h4>

                          <ol className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3.5">
                            {expert.careerMilestones.map((milestone, idx) => (
                              <li
                                key={milestone}
                                className="flex items-start gap-3 pb-3 border-b border-slate-100 text-sm text-slate-700 leading-relaxed"
                              >
                                <span className="font-mono-tabular text-xs font-bold text-sky-700 pt-0.5 shrink-0">
                                  {String(idx + 1).padStart(2, '0')}.
                                </span>
                                <span>{milestone}</span>
                              </li>
                            ))}
                          </ol>
                        </div>

                        {/* Clinical Strengths */}
                        <div className="pt-6 border-t border-slate-200 space-y-3">
                          <h4 className="text-sm font-bold text-slate-950">
                            {expert.expertiseTitle}
                          </h4>
                          <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
                            {expert.expertiseParagraphs.map((paragraph) => (
                              <p key={paragraph}>{paragraph}</p>
                            ))}
                          </div>
                        </div>

                        {/* Institutional Welcome */}
                        <div className="rounded-xl bg-sky-50/70 border border-sky-100 p-4 sm:p-5">
                          <p className="text-sm text-sky-950 leading-relaxed font-medium">
                            {expert.welcomeStatement}
                          </p>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>

            {/* Interactive Directory Tabs */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div
                  className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
                  role="tablist"
                  aria-label="Danh mục chuyên môn và nhân lực"
                >
                  {(
                    [
                      { id: 'clinical', label: 'Khối Lâm sàng (8 khoa)' },
                      { id: 'paraclinical', label: 'Cận lâm sàng & Phòng (12)' },
                      { id: 'techniques', label: '3.420 Kỹ thuật (25 chuyên khoa)' },
                      { id: 'workforce', label: 'Cơ cấu nhân lực (298)' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={orgTab === tab.id}
                      onClick={() => setOrgTab(tab.id)}
                      className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        orgTab === tab.id
                          ? 'bg-white text-slate-950 shadow-sm'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {orgTab === 'techniques' && (
                  <div className="relative w-full lg:w-72">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={techniqueSearch}
                      onChange={(e) => setTechniqueSearch(e.target.value)}
                      placeholder="Lọc theo tên chuyên khoa..."
                      className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-700"
                    />
                  </div>
                )}
              </div>

              {/* Tab 1: Clinical Departments */}
              {orgTab === 'clinical' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-3.5 px-5 whitespace-nowrap">STT</th>
                        <th className="py-3.5 px-5">Khoa Lâm sàng</th>
                        <th className="py-3.5 px-5 whitespace-nowrap">Trưởng khoa</th>
                        <th className="py-3.5 px-5 text-right whitespace-nowrap">Bác sĩ</th>
                        <th className="py-3.5 px-5 text-right whitespace-nowrap">Điều dưỡng / KTV</th>
                        <th className="py-3.5 px-5 text-right whitespace-nowrap">Giường bệnh</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {CLINICAL_DEPARTMENTS.map((dept) => (
                        <tr key={dept.index} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-5 font-mono-tabular text-xs text-slate-500">
                            {dept.index}
                          </td>
                          <td className="py-3.5 px-5 font-semibold text-slate-900">{dept.name}</td>
                          <td className="py-3.5 px-5 text-slate-700 whitespace-nowrap">
                            {dept.head}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                            {dept.doctors}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                            {dept.nurses}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono-tabular font-semibold text-sky-800 whitespace-nowrap">
                            {dept.beds}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Tab 2: Paraclinical & Functional Offices */}
              {orgTab === 'paraclinical' && (
                <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-8">
                  <div>
                    <h3 className="text-sm font-bold text-slate-950 pb-3 border-b border-slate-200">
                      Khối Cận lâm sàng (04 khoa)
                    </h3>
                    <div className="divide-y divide-slate-100">
                      {PARACLINICAL_DEPARTMENTS.map((dept) => (
                        <div key={dept.index} className="py-3.5">
                          <div className="flex items-baseline justify-between gap-3">
                            <p className="text-sm font-semibold text-slate-900">
                              {dept.index}. {dept.name}
                            </p>
                          </div>
                          <p className="text-xs text-sky-800 font-medium mt-1">
                            Phụ trách: {dept.head}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">{dept.staff}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-950 pb-3 border-b border-slate-200">
                      Khối Phòng chức năng & Bộ phận (08 đơn vị)
                    </h3>
                    <div className="divide-y divide-slate-100">
                      {FUNCTIONAL_OFFICES.map((office) => (
                        <div
                          key={office.index}
                          className="py-3 flex items-center justify-between gap-4 text-sm"
                        >
                          <span className="text-slate-800">
                            <span className="font-mono-tabular text-xs text-slate-400 mr-2">
                              {office.index}.
                            </span>
                            {office.name}
                          </span>
                          <span className="font-mono-tabular text-xs font-semibold text-slate-700 whitespace-nowrap">
                            {String(office.staffCount).padStart(2, '0')} nhân sự
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 3: 3,420 Techniques Across 25 Specialties */}
              {orgTab === 'techniques' && (
                <div className="p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 pb-3 border-b border-slate-200">
                    <span>
                      Hiển thị{' '}
                      <strong className="font-mono-tabular text-slate-900">
                        {filteredTechniques.length}
                      </strong>{' '}
                      / 25 chuyên khoa thuộc phạm vi hoạt động chuyên môn
                    </span>
                    <span>
                      Tổng số kỹ thuật:{' '}
                      <strong className="font-mono-tabular text-sky-800 text-sm">
                        {totalFilteredTechniques.toLocaleString('vi-VN')}
                      </strong>
                    </span>
                  </div>

                  {filteredTechniques.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">
                      Không tìm thấy chuyên khoa khớp với từ khóa &ldquo;{techniqueSearch}&rdquo;.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2.5">
                      {filteredTechniques.map((item) => (
                        <div
                          key={item.index}
                          className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 text-sm"
                        >
                          <span className="text-slate-800 truncate">
                            <span className="font-mono-tabular text-xs text-slate-400 mr-2">
                              Ch.{item.code}
                            </span>
                            {item.name}
                          </span>
                          <span className="font-mono-tabular text-xs font-bold text-sky-800 shrink-0">
                            {item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 4: Workforce Breakdown */}
              {orgTab === 'workforce' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-3.5 px-5">Trình độ / Vị trí nhân lực y tế</th>
                        <th className="py-3.5 px-5 text-right whitespace-nowrap">Toàn thời gian</th>
                        <th className="py-3.5 px-5 text-right whitespace-nowrap">Bán thời gian</th>
                        <th className="py-3.5 px-5 text-right whitespace-nowrap">Tổng cộng</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {WORKFORCE_BREAKDOWN.map((row) => (
                        <tr key={row.category} className="hover:bg-slate-50/70">
                          <td className="py-3 px-5 text-slate-800 font-medium">{row.category}</td>
                          <td className="py-3 px-5 text-right font-mono-tabular text-slate-700">
                            {row.fullTime}
                          </td>
                          <td className="py-3 px-5 text-right font-mono-tabular text-slate-500">
                            {row.partTime}
                          </td>
                          <td className="py-3 px-5 text-right font-mono-tabular font-semibold text-slate-950">
                            {row.total}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-sky-50/60 font-bold">
                        <td className="py-3.5 px-5 text-slate-950">
                          Tổng nhân sự chuyên môn nghiệp vụ (chưa gồm 48 nhân viên dịch vụ & bảo vệ)
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono-tabular text-sky-900">235</td>
                        <td className="py-3.5 px-5 text-right font-mono-tabular text-sky-900">15</td>
                        <td className="py-3.5 px-5 text-right font-mono-tabular text-sky-900">250</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 3: TRANG THIẾT BỊ Y TẾ HIỆN ĐẠI — Asymmetric Bento Showcase */}
        <section id="thiet-bi" className="py-16 lg:py-24 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-sky-700">
                  03. Trang thiết bị Y tế & Chuyển đổi số
                </p>
                <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                  Đầu tư đồng bộ thiết bị chẩn đoán hình ảnh, xét nghiệm tự động và phòng mổ chuẩn quốc tế
                </h2>
              </div>
              <p className="text-xs text-slate-500 max-w-xs">
                Toàn bộ trang thiết bị y tế được kiểm định, hiệu chuẩn định kỳ theo đúng quy định Bộ Y tế.
              </p>
            </div>

            {/* Asymmetric Bento Grid with Real Photos */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Large Card 1: MRI 1.5T */}
              <div className="lg:col-span-7 border border-slate-200 rounded-2xl overflow-hidden bg-white flex flex-col">
                <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                  <ResilientPhoto
                    src="/assets/hospital/mri_15t.jpg"
                    alt="Hệ thống Cộng hưởng từ 1.5 Tesla tại Bệnh viện Đa khoa Quốc tế An Lão"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6">
                  <p className="text-xs font-semibold text-sky-700">Chẩn đoán hình ảnh công nghệ cao</p>
                  <h3 className="text-lg font-bold text-slate-950 mt-1">
                    Hệ thống Cộng hưởng từ (MRI) 1.5 Tesla thế hệ mới
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Cung cấp hình ảnh sắc nét cho thăm khám thần kinh, cơ xương khớp, ổ bụng và mạch
                    máu mà không sử dụng tia X; không gian phòng chụp thiết kế trần ánh sáng bầu trời
                    giúp người bệnh giảm căng thẳng.
                  </p>
                </div>
              </div>

              {/* Card 2: CT uCT 780 */}
              <div className="lg:col-span-5 border border-slate-200 rounded-2xl overflow-hidden bg-white flex flex-col">
                <div className="aspect-[16/10] lg:aspect-auto lg:h-64 bg-slate-100 overflow-hidden">
                  <ResilientPhoto
                    src="/assets/hospital/ct_780.jpg"
                    alt="Hệ thống chụp cắt lớp vi tính uCT 780 (80 dãy 160 lát)"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-sky-700">Chụp cắt lớp đa dãy tốc độ cao</p>
                    <h3 className="text-lg font-bold text-slate-950 mt-1">
                      Hệ thống chụp cắt lớp vi tính uCT 780 (80 dãy 160 lát)
                    </h3>
                    <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                      Hỗ trợ phát hiện sớm tổn thương phổi, tim mạch, đột quỵ và các bệnh lý cấp cứu
                      với liều tia tối ưu, liên thông trực tiếp hình ảnh qua hệ thống PACS toàn viện.
                    </p>
                  </div>
                </div>
              </div>

              {/* Card 3: Operating Room */}
              <div className="lg:col-span-6 border border-slate-200 rounded-2xl overflow-hidden bg-white flex flex-col">
                <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                  <ResilientPhoto
                    src="/assets/hospital/operating_room.jpg"
                    alt="Hệ thống phòng mổ hiện đại đạt chuẩn quốc tế"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6">
                  <p className="text-xs font-semibold text-sky-700">Khu phẫu thuật – Gây mê hồi sức (Tầng 4)</p>
                  <h3 className="text-lg font-bold text-slate-950 mt-1">
                    03 phòng mổ vô khuẩn chuẩn quốc tế & Nội soi Karl Storz
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Trang bị hệ thống phẫu thuật nội soi Karl Storz, máy thở Puritan Bennett 840 và
                    980, dao mổ điện cao tần hàn mạch Ligasure cùng hệ thống khí y tế trung tâm đã
                    kiểm định.
                  </p>
                </div>
              </div>

              {/* Card 4: Lab Automation */}
              <div className="lg:col-span-6 border border-slate-200 rounded-2xl overflow-hidden bg-white flex flex-col">
                <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                  <ResilientPhoto
                    src="/assets/hospital/lab_automation.jpg"
                    alt="Khoa Xét nghiệm với hệ thống vận chuyển mẫu tự động"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6">
                  <p className="text-xs font-semibold text-sky-700">Khoa Xét nghiệm trung tâm (Tầng 5)</p>
                  <h3 className="text-lg font-bold text-slate-950 mt-1">
                    Xét nghiệm tự động Beckman Coulter, Roche & Chuyển mẫu tự động
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Hệ thống phân tích sinh hóa, miễn dịch, huyết học nhập khẩu đồng bộ kết hợp dây
                    chuyền vận chuyển mẫu bệnh phẩm tự động, rút ngắn thời gian trả kết quả và đảm
                    bảo an toàn sinh học.
                  </p>
                </div>
              </div>
            </div>

            {/* Full Equipment List & HIS/PACS/LIS */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 border-t border-slate-200">
              <div className="lg:col-span-8">
                <h3 className="text-sm font-bold text-slate-950 mb-4">
                  Danh mục nhóm trang thiết bị mũi nhọn đã kiểm định
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm text-slate-700">
                  {MEDICAL_EQUIPMENT_LIST.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 leading-relaxed">
                      <Stethoscope className="w-4 h-4 text-sky-700 shrink-0 mt-1" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-slate-50/80 p-5 space-y-4">
                <h3 className="text-sm font-bold text-slate-950">
                  Nền tảng Bệnh viện thông minh
                </h3>
                <div className="space-y-3 text-xs sm:text-sm">
                  <div className="pb-3 border-b border-slate-200">
                    <p className="font-mono-tabular font-bold text-sky-800">HIS</p>
                    <p className="text-slate-600 mt-0.5">
                      Hệ thống quản lý bệnh viện & đơn thuốc điện tử chuẩn Thông tư 26/2025/TT-BYT.
                    </p>
                  </div>
                  <div className="pb-3 border-b border-slate-200">
                    <p className="font-mono-tabular font-bold text-sky-800">PACS</p>
                    <p className="text-slate-600 mt-0.5">
                      Lưu trữ và truyền tải hình ảnh y tế thông minh giữa CĐHA và phòng khám.
                    </p>
                  </div>
                  <div>
                    <p className="font-mono-tabular font-bold text-sky-800">LIS</p>
                    <p className="text-slate-600 mt-0.5">
                      Quản lý xét nghiệm kết nối trực tiếp máy phân tích tự động và hồ sơ bệnh án.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: CƠ SỞ VẬT CHẤT, KHÔNG GIAN & SƠ ĐỒ TẦNG */}
        <section id="co-so-vat-chat" className="py-16 lg:py-24 bg-slate-50/70 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold text-sky-700">
                04. Cơ sở vật chất & Chỉ dẫn khoa phòng
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                Không gian khám chữa bệnh tiện nghi theo tiêu chuẩn viện – khách sạn
              </h2>
              <p className="mt-3 text-base text-slate-600 leading-relaxed">
                Tổng diện tích mặt bằng <strong className="font-mono-tabular text-slate-900">7.693 m²</strong> với
                diện tích bình quân <strong className="font-mono-tabular text-slate-900">181,9 m²/giường bệnh</strong>,
                bố trí khoa học giữa khối nhà chính 18 tầng (<span className="font-mono-tabular">20.550 m²</span>) và
                khối phụ trợ 03 tầng + tum (<span className="font-mono-tabular">1.279,2 m²</span>).
              </p>
            </div>

            {/* Real Facility Photos Trio */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <figure className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                  <ResilientPhoto
                    src="/assets/hospital/lobby_reception.jpg"
                    alt="Sảnh đón tiếp và khu lấy số tự động tầng 1"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="p-4">
                  <p className="text-sm font-bold text-slate-900">Sảnh đón tiếp & Khám bệnh ngoại trú</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Quầy thông tin, lấy số thứ tự tự động, hệ thống 06 thang máy và 04 thang cuốn rộng thoáng.
                  </p>
                </figcaption>
              </figure>

              <figure className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                  <ResilientPhoto
                    src="/assets/hospital/inpatient_room.jpg"
                    alt="Phòng điều trị nội trú hiện đại có cửa sổ toàn cảnh"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="p-4">
                  <p className="text-sm font-bold text-slate-900">Hệ thống buồng bệnh nội trú tiện nghi</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Ánh sáng tự nhiên, giường bệnh chuẩn y tế, hệ thống đầu giường khí y tế và chuông gọi y tá.
                  </p>
                </figcaption>
              </figure>

              <figure className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                  <ResilientPhoto
                    src="/assets/hospital/courtyard.jpg"
                    alt="Cảnh quan khuôn viên cây xanh và khu vực xe cấp cứu"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="p-4">
                  <p className="text-sm font-bold text-slate-900">Cảnh quan khuôn viên xanh & Luồng cấp cứu riêng</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Tiểu cảnh sân vườn, lối tiếp cận Khu Hồi sức cấp cứu riêng biệt và bãi đỗ xe rộng rãi.
                  </p>
                </figcaption>
              </figure>
            </div>

            {/* Interactive Floor Guide & Infrastructure */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-slate-950">
                    Sơ đồ vị trí khoa phòng & Hạ tầng kỹ thuật
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tra cứu nhanh vị trí các tầng khám chữa bệnh trước khi đến viện
                  </p>
                </div>

                <div
                  className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
                  role="tablist"
                  aria-label="Chọn khu vực sơ đồ tòa nhà"
                >
                  {(
                    [
                      { id: 'building1', label: 'Tòa nhà số 1 (18 tầng)' },
                      { id: 'building2', label: 'Tòa nhà số 2 (3 tầng)' },
                      { id: 'infra', label: 'Hạ tầng kỹ thuật' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={facilityTab === tab.id}
                      onClick={() => setFacilityTab(tab.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        facilityTab === tab.id
                          ? 'bg-white text-slate-950 shadow-sm'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {facilityTab === 'building1' && (
                <div className="divide-y divide-slate-100">
                  {BUILDING_1_FLOORS.map((row) => (
                    <div
                      key={row.floor}
                      className="px-5 py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-baseline hover:bg-slate-50/70"
                    >
                      <span className="sm:col-span-3 font-mono-tabular text-xs font-bold text-sky-800">
                        {row.floor}
                      </span>
                      <span className="sm:col-span-9 text-sm text-slate-800">
                        {row.departments}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {facilityTab === 'building2' && (
                <div className="divide-y divide-slate-100">
                  {BUILDING_2_FLOORS.map((row) => (
                    <div
                      key={row.floor}
                      className="px-5 py-4 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-baseline"
                    >
                      <span className="sm:col-span-3 font-mono-tabular text-xs font-bold text-sky-800">
                        {row.floor}
                      </span>
                      <span className="sm:col-span-9 text-sm text-slate-800">
                        {row.departments}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {facilityTab === 'infra' && (
                <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {TECHNICAL_INFRASTRUCTURE.map((item) => (
                    <div key={item.title} className="space-y-1.5">
                      <h4 className="text-sm font-bold text-slate-950">{item.title}</h4>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 5: LIÊN HỆ, TRA CỨU ĐƠN THUỐC & ĐĂNG KÝ TƯ VẤN KHÁM BỆNH */}
        <section id="lien-he" className="py-16 lg:py-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
              {/* Left 5 Columns: Contact Details + Quick Actions */}
              <div className="lg:col-span-5 space-y-6">
                <div>
                  <p className="text-xs font-semibold text-sky-700">05. Liên hệ & Hỗ trợ người bệnh</p>
                  <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                    Thông tin liên hệ chính thức Bệnh viện Đa khoa Quốc tế An Lão
                  </h2>
                </div>

                <div className="space-y-4 text-sm text-slate-700 pt-2 border-t border-slate-200">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Địa chỉ cơ sở</p>
                    <p className="font-semibold text-slate-950 mt-0.5">{HOSPITAL_INFO.address}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Điện thoại liên hệ</p>
                      <a
                        href={`tel:${HOSPITAL_INFO.phone.replace(/[\s.]/g, '')}`}
                        className="font-mono-tabular font-bold text-sky-800 hover:underline mt-0.5 inline-block"
                      >
                        {HOSPITAL_INFO.phone}
                      </a>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Thư điện tử</p>
                      <a
                        href={`mailto:${HOSPITAL_INFO.email}`}
                        className="font-medium text-slate-900 hover:text-sky-700 mt-0.5 inline-block"
                      >
                        {HOSPITAL_INFO.email}
                      </a>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Đơn vị chủ quản</p>
                      <p className="text-slate-900 font-medium mt-0.5">{HOSPITAL_INFO.investor}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Mã số chi nhánh</p>
                      <p className="font-mono-tabular text-slate-900 font-medium mt-0.5">
                        {HOSPITAL_INFO.branchCode}
                      </p>
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Thời gian hoạt động</p>
                    <p className="text-slate-800 mt-0.5">
                      Khám bệnh ngoại trú: Thứ 2 – Chủ nhật (07:30 – 17:00) · Cấp cứu & Nội trú:
                      Trực 24/7
                    </p>
                  </div>
                </div>

                {/* Quick Portal Links */}
                <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row lg:flex-col gap-3">
                  <Link
                    to="/tra-cuu-don-thuoc"
                    className="inline-flex items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileSearch className="w-4 h-4" />
                      Tra cứu đơn thuốc điện tử (Dành cho bệnh nhân)
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </Link>
                </div>
              </div>

              {/* Right 7 Columns: Validated Consultation / Booking Form */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
                <h3 className="text-lg font-bold text-slate-950">
                  Đăng ký tư vấn & Đặt lịch khám bệnh
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Để lại thông tin bên dưới để bộ phận Chăm sóc khách hàng hướng dẫn khoa khám và
                  thủ tục tiếp đón tại Tầng 1.
                </p>

                {submittedTicket ? (
                  <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/70 p-6 space-y-4">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-base font-bold text-emerald-950">
                          Đã ghi nhận yêu cầu đăng ký khám
                        </h4>
                        <p className="text-sm text-emerald-900 mt-1">
                          Mã tham chiếu:{' '}
                          <strong className="font-mono-tabular">{submittedTicket.code}</strong>
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm text-slate-700 pt-3 border-t border-emerald-200">
                      <p>
                        <span className="text-slate-500">Người đăng ký:</span>{' '}
                        <strong className="text-slate-900">{submittedTicket.fullName}</strong>
                      </p>
                      <p>
                        <span className="text-slate-500">Điện thoại:</span>{' '}
                        <strong className="font-mono-tabular text-slate-900">
                          {submittedTicket.phone}
                        </strong>
                      </p>
                      <p>
                        <span className="text-slate-500">Chuyên khoa tiếp nhận:</span>{' '}
                        <strong className="text-slate-900">{submittedTicket.department}</strong>
                      </p>
                      <p>
                        <span className="text-slate-500">Ngày dự kiến:</span>{' '}
                        <strong className="text-slate-900">{submittedTicket.preferredDate}</strong>
                      </p>
                      {submittedTicket.doctorName && (
                        <p className="sm:col-span-2">
                          <span className="text-slate-500">Bác sĩ đã chọn:</span>{' '}
                          <strong className="text-sky-800">{submittedTicket.doctorName}</strong>
                        </p>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      Phiếu đặt lịch của bạn đã được chuyển tới{' '}
                      <strong className="text-slate-800">Quầy Tiếp nhận bệnh viện</strong> và đồng
                      bộ vào hàng đợi{' '}
                      <strong className="text-slate-800">{submittedTicket.department}</strong>
                      {submittedTicket.doctorName
                        ? ` (BS ${submittedTicket.doctorName})`
                        : ''}
                      . Cần hỗ trợ ngay vui lòng gọi{' '}
                      <a
                        href={`tel:${HOSPITAL_INFO.phone.replace(/[\s.]/g, '')}`}
                        className="font-mono-tabular font-bold text-sky-800 hover:underline"
                      >
                        {HOSPITAL_INFO.phone}
                      </a>
                      .
                    </p>

                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedTicket(null);
                        setFullName('');
                        setPhone('');
                        setDob('');
                        setGender('Nam');
                        setSelectedDoctorId('');
                        setNote('');
                      }}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      Tạo đăng ký mới
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleRegistrationSubmit} className="mt-6 space-y-4" noValidate>
                    {formError && (
                      <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800">
                        {formError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="reg-name"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Họ và tên người bệnh <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="reg-name"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="VD: Nguyễn Văn An"
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-700"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="reg-phone"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Số điện thoại liên hệ <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="reg-phone"
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="VD: 0912345678"
                          className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-700"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="reg-specialty"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Chuyên khoa dự kiến khám
                        </label>
                        <select
                          id="reg-specialty"
                          value={specialty}
                          onChange={(e) => handleSpecialtyChange(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-700"
                        >
                          <option value="Khoa Khám bệnh tổng quát">Khoa Khám bệnh tổng quát</option>
                          <option value="Khoa Nội">Khoa Nội tổng hợp</option>
                          <option value="Khoa Ngoại – Liên chuyên khoa">
                            Khoa Ngoại tổng hợp – Liên chuyên khoa
                          </option>
                          <option value="Khoa Nhi">Khoa Nhi</option>
                          <option value="Khoa Sản phụ khoa">Khoa Sản phụ khoa</option>
                          <option value="Khoa Tim mạch">Khoa Tim mạch</option>
                          <option value="Khoa Cấp cứu - Hồi sức">Khoa Cấp cứu - Hồi sức</option>
                          <option value="Khoa Y học cổ truyền – Phục hồi chức năng">
                            Khoa Y học cổ truyền – Phục hồi chức năng
                          </option>
                          <option value="Chẩn đoán hình ảnh (MRI / CT / Siêu âm)">
                            Chẩn đoán hình ảnh (MRI / CT / Siêu âm)
                          </option>
                          <option value="Khám sức khỏe định kỳ / Khám đoàn">
                            Khám sức khỏe định kỳ / Khám đoàn
                          </option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="reg-doctor"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Bác sĩ khám tại {mappedDepartment}
                        </label>
                        <select
                          id="reg-doctor"
                          value={selectedDoctorId}
                          onChange={(e) => setSelectedDoctorId(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-700"
                        >
                          <option value="">
                            Bác sĩ trực thuộc {mappedDepartment} (Bất kỳ)
                          </option>
                          {departmentDoctors.map((doc) => (
                            <option key={doc.uid} value={doc.uid}>
                              {doc.displayName} ({doc.department})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label
                          htmlFor="reg-date"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Ngày dự kiến đến khám
                        </label>
                        <input
                          id="reg-date"
                          type="date"
                          value={preferredDate}
                          onChange={(e) => setPreferredDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-700"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="reg-dob"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Ngày sinh (tùy chọn)
                        </label>
                        <input
                          id="reg-dob"
                          type="date"
                          value={dob}
                          onChange={(e) => setDob(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-700"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="reg-gender"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Giới tính
                        </label>
                        <select
                          id="reg-gender"
                          value={gender}
                          onChange={(e) => setGender(e.target.value as PatientGender)}
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-700"
                        >
                          <option value="Nam">Nam</option>
                          <option value="Nữ">Nữ</option>
                          <option value="Khác">Khác</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reg-note"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Nhu cầu tư vấn hoặc triệu chứng ban đầu
                      </label>
                      <textarea
                        id="reg-note"
                        rows={3}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Mô tả ngắn triệu chứng hoặc gói khám bạn quan tâm..."
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-700"
                      />
                    </div>

                    <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-slate-500">
                        Địa điểm tiếp đón: Quầy CSKH Tầng 1 · {HOSPITAL_INFO.address}
                      </p>
                      <button
                        type="submit"
                        disabled={submittingBooking}
                        className="px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 hover:bg-sky-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {submittingBooking ? 'Đang gửi phiếu...' : 'Gửi yêu cầu đăng ký'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="border-t border-slate-200 bg-slate-950 text-slate-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 border-b border-slate-800">
            <div className="md:col-span-5 space-y-2.5">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/759253931_122100941169407927_8151425816160383474_n_c454896d.jpg"
                  alt="Logo Bệnh viện Đa khoa Quốc tế An Lão"
                  className="w-10 h-10 rounded-full bg-white p-0.5 object-contain shrink-0"
                />
                <p className="text-base font-bold text-white">{HOSPITAL_INFO.fullName}</p>
              </div>
              <p className="text-xs text-sky-300">
                {HOSPITAL_INFO.investor} · {HOSPITAL_INFO.slogan}
              </p>
              <p className="text-xs text-slate-400 leading-relaxed pt-1">
                Địa chỉ: {HOSPITAL_INFO.address}
                <br />
                Điện thoại: {HOSPITAL_INFO.phone} · Email: {HOSPITAL_INFO.email}
              </p>
            </div>

            <div className="md:col-span-3 space-y-2 text-xs">
              <p className="font-semibold text-white">Thông tin bệnh viện</p>
              <div className="flex flex-col space-y-1.5 text-slate-400">
                <a href="#gioi-thieu" className="hover:text-white transition-colors">
                  Tổng quan & Pháp lý
                </a>
                <a href="#chuyen-khoa" className="hover:text-white transition-colors">
                  Ban Giám đốc & Chuyên khoa
                </a>
                <a href="#thiet-bi" className="hover:text-white transition-colors">
                  Trang thiết bị y tế
                </a>
                <a href="#co-so-vat-chat" className="hover:text-white transition-colors">
                  Cơ sở vật chất & Sơ đồ tầng
                </a>
              </div>
            </div>

            <div className="md:col-span-4 space-y-2 text-xs">
              <p className="font-semibold text-white">Cổng dịch vụ trực tuyến</p>
              <div className="flex flex-col space-y-1.5 text-slate-400">
                <Link to="/tra-cuu-don-thuoc" className="hover:text-white transition-colors">
                  Tra cứu đơn thuốc điện tử (Dành cho bệnh nhân)
                </Link>
                <Link
                  to={isLoggedIn ? '/dashboard' : '/login'}
                  className="hover:text-white transition-colors"
                >
                  {isLoggedIn
                    ? 'Hệ thống quản lý đơn thuốc & Khoa Dược'
                    : 'Đăng nhập nhân sự bệnh viện'}
                </Link>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
            <p>© {new Date().getFullYear()} Bệnh viện Đa khoa Quốc tế An Lão — Chi nhánh Tổng Công ty Hàng Kênh – CTCP.</p>
            <p>Mã số chi nhánh: {HOSPITAL_INFO.branchCode}</p>
          </div>
        </div>
      </footer>
    </div>
  );
};

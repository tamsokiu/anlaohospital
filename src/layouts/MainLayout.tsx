import React, { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FilePlus2,
  FileText,
  Globe,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  Settings,
  ShieldAlert,
  Stethoscope,
  UserCheck,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { UserAvatar } from '../components/AvatarUploader';
import { useAuth } from '../contexts/AuthContext';
import { useHospitalData } from '../hooks/useHospitalData';
import { subscribeAppointmentsForScope } from '../services/appointmentService';
import { ROLE_LABELS, type Appointment, type StaffRole } from '../types';
import { getMedicineAlertLevel } from '../utils/format';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  roles: StaffRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/dashboard',
    label: 'Tổng quan',
    icon: <LayoutDashboard className="w-[18px] h-[18px]" />,
    roles: ['admin', 'doctor', 'pharmacist', 'manager', 'receptionist'],
  },
  {
    to: '/reception',
    label: 'Tiếp nhận khám bệnh',
    icon: <UserCheck className="w-[18px] h-[18px]" />,
    roles: ['admin', 'receptionist'],
  },
  {
    to: '/doctor-queue',
    label: 'Bệnh nhân chờ khám',
    icon: <Stethoscope className="w-[18px] h-[18px]" />,
    roles: ['admin', 'doctor'],
  },
  {
    to: '/prescriptions',
    label: 'Đơn thuốc',
    icon: <FileText className="w-[18px] h-[18px]" />,
    roles: ['admin', 'doctor', 'pharmacist', 'manager'],
  },
  {
    to: '/prescriptions/create',
    label: 'Kê đơn mới',
    icon: <FilePlus2 className="w-[18px] h-[18px]" />,
    roles: ['admin', 'doctor'],
  },
  {
    to: '/dispensing',
    label: 'Tiếp nhận & Cấp phát',
    icon: <ClipboardCheck className="w-[18px] h-[18px]" />,
    roles: ['admin', 'pharmacist'],
  },
  {
    to: '/medicines',
    label: 'Kho thuốc',
    icon: <Package className="w-[18px] h-[18px]" />,
    roles: ['admin', 'doctor', 'pharmacist', 'manager'],
  },
  {
    to: '/medicines/history',
    label: 'Lịch sử nhập/xuất kho',
    icon: <ArrowLeftRight className="w-[18px] h-[18px]" />,
    roles: ['admin', 'pharmacist', 'manager'],
  },
  {
    to: '/history',
    label: 'Tra cứu lịch sử',
    icon: <History className="w-[18px] h-[18px]" />,
    roles: ['admin', 'doctor', 'pharmacist', 'manager'],
  },
  {
    to: '/reports',
    label: 'Thống kê & Báo cáo',
    icon: <BarChart3 className="w-[18px] h-[18px]" />,
    roles: ['admin', 'manager'],
  },
  {
    to: '/users',
    label: 'Quản lý tài khoản',
    icon: <Users className="w-[18px] h-[18px]" />,
    roles: ['admin'],
  },
  {
    to: '/audit-logs',
    label: 'Nhật ký hoạt động',
    icon: <Activity className="w-[18px] h-[18px]" />,
    roles: ['admin'],
  },
];

const ROUTE_BREADCRUMBS: Record<string, string> = {
  '/dashboard': 'Trang tổng quan',
  '/reception': 'Tiếp nhận phiếu đặt lịch & Bệnh nhân',
  '/doctor-queue': 'Bệnh nhân chờ khám',
  '/prescriptions': 'Danh sách đơn thuốc',
  '/prescriptions/create': 'Tạo đơn thuốc mới',
  '/dispensing': 'Tiếp nhận & Cấp phát thuốc',
  '/medicines': 'Quản lý kho thuốc',
  '/medicines/history': 'Lịch sử nhập/xuất kho thuốc',
  '/history': 'Tra cứu lịch sử đơn thuốc',
  '/reports': 'Thống kê & Báo cáo',
  '/users': 'Quản lý tài khoản',
  '/audit-logs': 'Nhật ký hoạt động',
  '/profile': 'Hồ sơ cá nhân',
  '/settings': 'Cài đặt hệ thống',
};

export const MainLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile, effectiveRole, logout, firebaseOffline } = useAuth();
  const { medicines, prescriptions } = useHospitalData();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [appointments, setAppointments] = useState<Appointment[]>([]);

  useEffect(() => {
    if (
      effectiveRole !== 'admin' &&
      effectiveRole !== 'receptionist' &&
      effectiveRole !== 'doctor'
    ) {
      setAppointments([]);
      return;
    }
    return subscribeAppointmentsForScope(
      {
        role: effectiveRole,
        uid: profile?.uid,
        department: profile?.department,
      },
      setAppointments,
      () => {}
    );
  }, [effectiveRole, profile?.uid, profile?.department]);

  const visibleNavItems = useMemo(() => {
    if (!effectiveRole) return [];
    return NAV_ITEMS.filter((item) => item.roles.includes(effectiveRole));
  }, [effectiveRole]);

  const breadcrumbLabel = useMemo(() => {
    if (ROUTE_BREADCRUMBS[location.pathname]) return ROUTE_BREADCRUMBS[location.pathname];
    if (location.pathname.startsWith('/prescriptions/')) return 'Chi tiết đơn thuốc';
    if (location.pathname.startsWith('/medicines/')) return 'Chi tiết thuốc';
    return 'Hệ thống quản lý';
  }, [location.pathname]);

  const notifications = useMemo(() => {
    const list: Array<{ id: string; title: string; subtitle: string; to: string; tone: 'amber' | 'rose' | 'sky' }> = [];

    const pendingBookings = appointments.filter((a) => a.status === 'pending').length;
    if (pendingBookings > 0 && (effectiveRole === 'receptionist' || effectiveRole === 'admin')) {
      list.push({
        id: 'pending-bookings',
        title: `${pendingBookings} phiếu đặt lịch khám mới từ Trang chủ`,
        subtitle: 'Mở Quầy Tiếp nhận để xác nhận và lập hồ sơ bệnh nhân',
        to: '/reception',
        tone: 'amber',
      });
    }

    const waitingPatients = appointments.filter((a) => a.status === 'sent_to_doctor').length;
    if (waitingPatients > 0 && (effectiveRole === 'doctor' || effectiveRole === 'admin')) {
      list.push({
        id: 'waiting-patients',
        title:
          effectiveRole === 'doctor' && profile?.department
            ? `${waitingPatients} bệnh nhân chờ khám tại ${profile.department}`
            : `${waitingPatients} bệnh nhân đã tiếp nhận đang chờ khám`,
        subtitle: 'Mở hàng đợi khám để tiếp nhận và kê đơn thuốc',
        to: '/doctor-queue',
        tone: 'sky',
      });
    }

    const scheduledForDoctor = appointments.filter(
      (a) => a.status === 'pending' || a.status === 'checked_in'
    ).length;
    if (scheduledForDoctor > 0 && effectiveRole === 'doctor') {
      list.push({
        id: 'scheduled-for-dept',
        title: `${scheduledForDoctor} phiếu đặt lịch mới vào ${profile?.department || 'khoa của bạn'}`,
        subtitle: 'Đang chờ Quầy Tiếp nhận xác nhận & chuyển sang phòng khám',
        to: '/doctor-queue',
        tone: 'amber',
      });
    }

    const pendingCount = prescriptions.filter((p) => p.status === 'pending').length;
    if (pendingCount > 0 && (effectiveRole === 'pharmacist' || effectiveRole === 'admin')) {
      list.push({
        id: 'pending-rx',
        title: `${pendingCount} đơn thuốc đang chờ tiếp nhận`,
        subtitle: 'Kiểm tra hàng đợi cấp phát tại Khoa Dược',
        to: '/dispensing',
        tone: 'sky',
      });
    }

    if (effectiveRole !== 'receptionist') {
      medicines.forEach((m) => {
        const level = getMedicineAlertLevel(m);
        if (level === 'expired') {
          list.push({
            id: `exp-${m.id}`,
            title: `${m.name} đã hết hạn`,
            subtitle: `Mã ${m.code} · HSD ${m.expiryDate}`,
            to: `/medicines/${m.id}`,
            tone: 'rose',
          });
        } else if (level === 'out_of_stock') {
          list.push({
            id: `oos-${m.id}`,
            title: `${m.name} đã hết tồn kho`,
            subtitle: `Mã ${m.code} · Tồn: 0 ${m.unit}`,
            to: `/medicines/${m.id}`,
            tone: 'rose',
          });
        } else if (level === 'low_stock' || level === 'expiring_soon') {
          list.push({
            id: `warn-${m.id}`,
            title: level === 'low_stock' ? `${m.name} sắp hết hàng` : `${m.name} sắp hết hạn`,
            subtitle: `Mã ${m.code} · Tồn ${m.stockQuantity} ${m.unit} · HSD ${m.expiryDate}`,
            to: `/medicines/${m.id}`,
            tone: 'amber',
          });
        }
      });
    }

    return list.slice(0, 8);
  }, [appointments, medicines, prescriptions, effectiveRole, profile?.department]);

  const quickResults = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return { rx: [], med: [] };
    const rx = prescriptions
      .filter(
        (p) =>
          p.code.toLowerCase().includes(q) ||
          p.patientName.toLowerCase().includes(q) ||
          p.patientCode.toLowerCase().includes(q)
      )
      .slice(0, 4);
    const med = medicines
      .filter((m) => m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q))
      .slice(0, 4);
    return { rx, med };
  }, [quickQuery, prescriptions, medicines]);

  const avatarSrc = profile?.avatarUrl || '';

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 select-none">
      <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 shrink-0">
        <Link to="/dashboard" className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full border border-slate-200 bg-white p-0.5 flex items-center justify-center overflow-hidden shrink-0">
            <img
              src="/assets/aistudio/759253931_122100941169407927_8151425816160383474_n_c454896d.jpg"
              alt="An Lao Hospital"
              className="w-full h-full object-contain"
            />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-sm font-extrabold tracking-tight text-slate-900 truncate">
                AN LAO HOSPITAL
              </p>
              <p className="text-[11px] font-medium text-sky-700 truncate">Quản lý Đơn thuốc</p>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-500 hover:bg-slate-100"
          aria-label="Đóng menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleNavItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/prescriptions' || item.to === '/medicines'}
            onClick={() => setMobileMenuOpen(false)}
            title={collapsed ? item.label : undefined}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-sky-50 text-sky-700 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
              }`
            }
          >
            <span className="shrink-0">{item.icon}</span>
            {!collapsed && <span className="truncate">{item.label}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-2 shrink-0">

        <Link
          to="/"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 transition-colors whitespace-nowrap"
          title={collapsed ? 'Trang chủ bệnh viện' : undefined}
        >
          <Globe className="w-[18px] h-[18px] shrink-0" />
          {!collapsed && <span>Trang chủ bệnh viện</span>}
        </Link>
        <NavLink
          to="/profile"
          onClick={() => setMobileMenuOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              isActive ? 'bg-sky-50 text-sky-700 font-semibold' : 'text-slate-600 hover:bg-slate-100/70'
            }`
          }
        >
          <UserCircle className="w-[18px] h-[18px] shrink-0" />
          {!collapsed && <span>Hồ sơ cá nhân</span>}
        </NavLink>
        <NavLink
          to="/settings"
          onClick={() => setMobileMenuOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              isActive ? 'bg-sky-50 text-sky-700 font-semibold' : 'text-slate-600 hover:bg-slate-100/70'
            }`
          }
        >
          <Settings className="w-[18px] h-[18px] shrink-0" />
          {!collapsed && <span>Cài đặt</span>}
        </NavLink>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 no-print ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className={`fixed top-0 bottom-0 left-0 z-30 ${collapsed ? 'w-[72px]' : 'w-64'} transition-all duration-200`}>
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-50">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          {/* Zone 1: Menu toggle + Breadcrumbs */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
              aria-label="Mở menu điều hướng"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <Link to="/dashboard" className="text-slate-500 hover:text-slate-800 whitespace-nowrap hidden sm:inline">
                Bệnh viện An Lão
              </Link>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{breadcrumbLabel}</span>
            </nav>
          </div>

          {/* Zone 2: Quick Search */}
          <div className="relative flex-1 max-w-md hidden md:block">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                placeholder="Tìm nhanh mã đơn, bệnh nhân, thuốc..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
            {searchFocused && quickQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg p-2 z-50 max-h-80 overflow-y-auto">
                {quickResults.rx.length === 0 && quickResults.med.length === 0 ? (
                  <p className="text-xs text-slate-500 px-3 py-2">Không tìm thấy kết quả phù hợp.</p>
                ) : (
                  <div className="space-y-2">
                    {quickResults.rx.length > 0 && (
                      <div>
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">Đơn thuốc</p>
                        {quickResults.rx.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onMouseDown={() => {
                              setQuickQuery('');
                              navigate(`/prescriptions/${r.id}`);
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="font-medium text-slate-900 truncate">{r.patientName}</span>
                            <span className="font-mono-tabular text-sky-700 shrink-0">{r.code}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {quickResults.med.length > 0 && (
                      <div>
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">Thuốc trong kho</p>
                        {quickResults.med.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onMouseDown={() => {
                              setQuickQuery('');
                              navigate(`/medicines/${m.id}`);
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="font-medium text-slate-900 truncate">{m.name}</span>
                            <span className="font-mono-tabular text-slate-500 shrink-0">
                              Tồn: {m.stockQuantity} {m.unit}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Zone 3: Notifications + User Profile */}
          <div className="flex items-center gap-3 shrink-0">
            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setUserMenuOpen(false);
                }}
                className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Thông báo hệ thống"
              >
                <Bell className="w-5 h-5" />
                {notifications.length > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center font-mono-tabular">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">Thông báo hệ thống</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-500 p-4 text-center">
                        Hiện chưa có cảnh báo kho thuốc hoặc đơn chờ mới.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            navigate(n.to);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors"
                        >
                          <p
                            className={`text-xs font-semibold ${
                              n.tone === 'rose'
                                ? 'text-rose-700'
                                : n.tone === 'amber'
                                  ? 'text-amber-700'
                                  : 'text-sky-700'
                            }`}
                          >
                            {n.title}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">{n.subtitle}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Bar */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 py-1 pl-1 pr-2 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <UserAvatar
                  src={avatarSrc}
                  name={profile?.displayName ?? 'Nhân viên'}
                  sizeClassName="w-8 h-8"
                />
                <div className="hidden sm:block text-left min-w-0 max-w-[160px]">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {profile?.displayName ?? 'Đang tải...'}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {effectiveRole ? ROLE_LABELS[effectiveRole] : ''}
                  </p>
                </div>
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-50">
                  <div className="px-4 py-2.5 border-b border-slate-100 flex items-center gap-3">
                    <UserAvatar
                      src={avatarSrc}
                      name={profile?.displayName ?? 'Nhân viên'}
                      sizeClassName="w-10 h-10"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{profile?.displayName}</p>
                      <p className="text-[11px] text-slate-500 truncate">{profile?.email}</p>
                      <p className="text-[11px] text-sky-700 font-medium mt-0.5 truncate">
                        {profile?.department} · {profile?.staffCode}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/profile"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <UserCircle className="w-4 h-4 text-slate-400" />
                    Hồ sơ cá nhân
                  </Link>
                  <Link
                    to="/settings"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <Settings className="w-4 h-4 text-slate-400" />
                    Cài đặt & Đổi mật khẩu
                  </Link>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={async () => {
                      setUserMenuOpen(false);
                      await logout();
                      navigate('/login');
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-rose-600 hover:bg-rose-50 text-left"
                  >
                    <LogOut className="w-4 h-4" />
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Banner when Firebase is offline */}
        {firebaseOffline && (
          <div className="bg-rose-50 border-b border-rose-200 px-6 py-2.5 flex items-center gap-2 text-xs text-rose-800 no-print">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              Không thể kết nối tới máy chủ Firestore. Vui lòng kiểm tra cấu hình mạng hoặc Firebase.
            </span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};

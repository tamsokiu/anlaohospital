import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { MainLayout } from '../layouts/MainLayout';
import { AccessDeniedPage } from '../pages/AccessDeniedPage';
import { AuditLogsPage } from '../pages/AuditLogsPage';
import { CreatePrescriptionPage } from '../pages/CreatePrescriptionPage';
import { DashboardPage } from '../pages/DashboardPage';
import { DispensingManagementPage } from '../pages/DispensingManagementPage';
import { DoctorQueuePage } from '../pages/DoctorQueuePage';
import { HospitalHomePage } from '../pages/HospitalHomePage';
import { LoginPage } from '../pages/LoginPage';
import { MedicineDetailPage } from '../pages/MedicineDetailPage';
import { MedicineInventoryPage } from '../pages/MedicineInventoryPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { PatientLookupPage } from '../pages/PatientLookupPage';
import { PrescriptionDetailPage } from '../pages/PrescriptionDetailPage';
import { PrescriptionHistoryPage } from '../pages/PrescriptionHistoryPage';
import { PrescriptionListPage } from '../pages/PrescriptionListPage';
import { ProfilePage } from '../pages/ProfilePage';
import { ReceptionDashboardPage } from '../pages/ReceptionDashboardPage';
import { ReceptionPage } from '../pages/ReceptionPage';
import { SettingsPage } from '../pages/SettingsPage';
import { StatisticsReportsPage } from '../pages/StatisticsReportsPage';
import { StockHistoryPage } from '../pages/StockHistoryPage';
import { UserManagementPage } from '../pages/UserManagementPage';
import type { StaffRole } from '../types';

const ProtectedRoute: React.FC<{
  allowedRoles?: StaffRole[];
  children: React.ReactNode;
}> = ({ allowedRoles, children }) => {
  const {
    firebaseUser,
    profile,
    accountState,
    effectiveRole,
    serverVerified,
    authReady,
    loading,
  } = useAuth();

  if (!authReady || loading || accountState === 'loading') {
    return <LoadingSpinner fullScreen label="Đang xác thực phiên đăng nhập..." />;
  }

  if (!firebaseUser || accountState === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  if (!serverVerified || accountState !== 'active' || !profile) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && (!effectiveRole || !allowedRoles.includes(effectiveRole))) {
    return (
      <MainLayout>
        <AccessDeniedPage />
      </MainLayout>
    );
  }

  return <MainLayout>{children}</MainLayout>;
};

const DashboardEntry: React.FC = () => {
  const { effectiveRole } = useAuth();
  if (effectiveRole === 'receptionist') {
    return <ReceptionDashboardPage />;
  }
  return <DashboardPage />;
};

export const AppRoutes: React.FC = () => {
  return (
    <Routes>
      <Route path="/" element={<HospitalHomePage />} />
      <Route path="/trang-chu" element={<Navigate to="/" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/tra-cuu-don-thuoc" element={<PatientLookupPage />} />
      <Route path="/tra-cuu" element={<Navigate to="/tra-cuu-don-thuoc" replace />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardEntry />
          </ProtectedRoute>
        }
      />

      <Route
        path="/reception"
        element={
          <ProtectedRoute allowedRoles={['admin', 'receptionist']}>
            <ReceptionPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/doctor-queue"
        element={
          <ProtectedRoute allowedRoles={['admin', 'doctor']}>
            <DoctorQueuePage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/prescriptions"
        element={
          <ProtectedRoute allowedRoles={['admin', 'doctor', 'pharmacist', 'manager']}>
            <PrescriptionListPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/prescriptions/create"
        element={
          <ProtectedRoute allowedRoles={['admin', 'doctor']}>
            <CreatePrescriptionPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/prescriptions/:id"
        element={
          <ProtectedRoute allowedRoles={['admin', 'doctor', 'pharmacist', 'manager']}>
            <PrescriptionDetailPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/dispensing"
        element={
          <ProtectedRoute allowedRoles={['admin', 'pharmacist']}>
            <DispensingManagementPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/medicines"
        element={
          <ProtectedRoute>
            <MedicineInventoryPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/medicines/history"
        element={
          <ProtectedRoute allowedRoles={['admin', 'pharmacist', 'manager']}>
            <StockHistoryPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/medicines/:id"
        element={
          <ProtectedRoute>
            <MedicineDetailPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/history"
        element={
          <ProtectedRoute allowedRoles={['admin', 'doctor', 'pharmacist', 'manager']}>
            <PrescriptionHistoryPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/reports"
        element={
          <ProtectedRoute allowedRoles={['admin', 'manager']}>
            <StatisticsReportsPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/users"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <UserManagementPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/audit-logs"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AuditLogsPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <ProfilePage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <SettingsPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/access-denied"
        element={
          <ProtectedRoute>
            <AccessDeniedPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="*"
        element={
          <ProtectedRoute>
            <NotFoundPage />
          </ProtectedRoute>
        }
      />
    </Routes>
  );
};

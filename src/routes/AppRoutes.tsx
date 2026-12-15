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
import { LoginPage } from '../pages/LoginPage';
import { MedicineDetailPage } from '../pages/MedicineDetailPage';
import { MedicineInventoryPage } from '../pages/MedicineInventoryPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { PatientLookupPage } from '../pages/PatientLookupPage';
import { PrescriptionDetailPage } from '../pages/PrescriptionDetailPage';
import { PrescriptionHistoryPage } from '../pages/PrescriptionHistoryPage';
import { PrescriptionListPage } from '../pages/PrescriptionListPage';
import { ProfilePage } from '../pages/ProfilePage';
import { SettingsPage } from '../pages/SettingsPage';
import { StatisticsReportsPage } from '../pages/StatisticsReportsPage';
import { UserManagementPage } from '../pages/UserManagementPage';
import type { StaffRole } from '../types';

const ProtectedRoute: React.FC<{
  allowedRoles?: StaffRole[];
  children: React.ReactNode;
}> = ({ allowedRoles, children }) => {
  const { firebaseUser, profile, accountState, effectiveRole, authReady, loading } = useAuth();

  if (!authReady || loading || accountState === 'loading') {
    return <LoadingSpinner fullScreen label="Đang xác thực phiên đăng nhập..." />;
  }

  if (!firebaseUser || accountState === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  if (accountState !== 'active' || !profile) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && effectiveRole && !allowedRoles.includes(effectiveRole)) {
    return (
      <MainLayout>
        <AccessDeniedPage />
      </MainLayout>
    );
  }

  return <MainLayout>{children}</MainLayout>;
};

export const AppRoutes: React.FC = () => {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/tra-cuu" element={<PatientLookupPage />} />
      <Route path="/" element={<Navigate to="/dashboard" replace />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/prescriptions"
        element={
          <ProtectedRoute>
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
          <ProtectedRoute>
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
          <ProtectedRoute>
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

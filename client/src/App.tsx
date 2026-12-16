import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DashboardLayout } from './components/DashboardLayout';
import { LoadingState } from './components/UiPrimitives';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AgentActivityPage } from './pages/AgentActivityPage';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { LandingPage } from './pages/LandingPage';
import { NotificationsPage } from './pages/NotificationsPage';
import {
  AdminDonationsAndLogsPage,
  AdminOrganizationsAndVerifyPage,
  AdminOverview,
  AdminSettingsPage,
} from './pages/admin/AdminPages';
import {
  NgoLifecycleListPage,
  NgoOverview,
  NgoProfileAndAvailabilityPage,
  NgoRequestsPage,
} from './pages/ngo/NgoPages';
import {
  AnalyticsPage,
  ProviderSettingsPage,
} from './pages/provider/AnalyticsAndSettingsPages';
import {
  ForecastPage,
  PreparationPlansPage,
} from './pages/provider/ForecastAndPlansPages';
import {
  InventoryPage,
  RecipesPage,
} from './pages/provider/InventoryAndRecipesPages';
import {
  DailyOperationsPage,
  ProviderDonationsPage,
  SurplusAndSafetyPage,
} from './pages/provider/OperationsAndSurplusPages';
import { ProviderOverview } from './pages/provider/ProviderOverview';
import { SalesHistoryPage } from './pages/provider/SalesHistoryPage';
import type { UserRole } from './types/domain';

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#faf9f6]">
        <LoadingState message="Verifying authentication session..." />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (!allowedRoles.includes(user.role)) {
    const target = user.role === 'ngo' ? '/ngo' : user.role === 'admin' ? '/admin' : '/provider';
    return <Navigate to={target} replace />;
  }
  return <DashboardLayout>{children}</DashboardLayout>;
}

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            {/* Provider Routes */}
            <Route
              path="/provider"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <ProviderOverview />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/sales-history"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <SalesHistoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/forecast"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <ForecastPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/plans"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <PreparationPlansPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/inventory"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <InventoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/recipes"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <RecipesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/operations"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <DailyOperationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/surplus"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <SurplusAndSafetyPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/donations"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <ProviderDonationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/agent"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <AgentActivityPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/analytics"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <AnalyticsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/notifications"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <NotificationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider/settings"
              element={
                <ProtectedRoute allowedRoles={['provider', 'admin']}>
                  <ProviderSettingsPage />
                </ProtectedRoute>
              }
            />

            {/* NGO Routes */}
            <Route
              path="/ngo"
              element={
                <ProtectedRoute allowedRoles={['ngo', 'admin']}>
                  <NgoOverview />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/requests"
              element={
                <ProtectedRoute allowedRoles={['ngo', 'admin']}>
                  <NgoRequestsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/accepted"
              element={
                <ProtectedRoute allowedRoles={['ngo', 'admin']}>
                  <NgoLifecycleListPage mode="accepted" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/pickups"
              element={
                <ProtectedRoute allowedRoles={['ngo', 'admin']}>
                  <NgoLifecycleListPage mode="pickups" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/history"
              element={
                <ProtectedRoute allowedRoles={['ngo', 'admin']}>
                  <NgoLifecycleListPage mode="history" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/availability"
              element={
                <ProtectedRoute allowedRoles={['ngo', 'admin']}>
                  <NgoProfileAndAvailabilityPage section="availability" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/notifications"
              element={
                <ProtectedRoute allowedRoles={['ngo', 'admin']}>
                  <NotificationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/profile"
              element={
                <ProtectedRoute allowedRoles={['ngo', 'admin']}>
                  <NgoProfileAndAvailabilityPage section="profile" />
                </ProtectedRoute>
              }
            />

            {/* Admin Routes */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminOverview />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/organizations"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminOrganizationsAndVerifyPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/verifications"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminOrganizationsAndVerifyPage onlyPending />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/donations"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminDonationsAndLogsPage mode="donations" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/agent"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AgentActivityPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/audit-logs"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminDonationsAndLogsPage mode="audit" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/reports"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AnalyticsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/settings"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminSettingsPage />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;

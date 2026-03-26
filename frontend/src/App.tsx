import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';

// 路由级懒加载：Vite 会自动将每个页面拆分为独立的小文件
// 首屏只需下载核心框架 + 登录页的极小代码包
const AdminLogin = React.lazy(() => import('./pages/admin/Login'));
const EmployeeLogin = React.lazy(() => import('./pages/employee/Login'));
const AdminDashboard = React.lazy(() => import('./pages/admin/Dashboard'));
const AdminEmployees = React.lazy(() => import('./pages/admin/Employees'));
const AdminRecords = React.lazy(() => import('./pages/admin/Records'));
const AdminSettings = React.lazy(() => import('./pages/admin/Settings'));
const EmployeeCheckin = React.lazy(() => import('./pages/employee/Checkin'));
const EmployeeHistory = React.lazy(() => import('./pages/employee/History'));
const AdminLayout = React.lazy(() => import('./components/shared/AdminLayout'));
const EmployeeLayout = React.lazy(() => import('./components/shared/EmployeeLayout'));
const AIHealth = React.lazy(() => import('./pages/AIHealth'));

function ProtectedAdmin({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (user.role !== 'admin') return <Navigate to="/employee/checkin" replace />;
  return <>{children}</>;
}

function ProtectedEmployee({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/employee/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Navigate to="/employee/login" replace />} />
          <Route path="/ai-health" element={<AIHealth />} />

          {/* 管理员 */}
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route
            path="/admin"
            element={
              <ProtectedAdmin>
                <AdminLayout />
              </ProtectedAdmin>
            }
          >
            <Route index element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="employees" element={<AdminEmployees />} />
            <Route path="records" element={<AdminRecords />} />
            <Route path="settings" element={<AdminSettings />} />
          </Route>

          {/* 员工 */}
          <Route path="/employee/login" element={<EmployeeLogin />} />
          <Route
            path="/employee"
            element={
              <ProtectedEmployee>
                <EmployeeLayout />
              </ProtectedEmployee>
            }
          >
            <Route index element={<Navigate to="/employee/checkin" replace />} />
            <Route path="checkin" element={<EmployeeCheckin />} />
            <Route path="history" element={<EmployeeHistory />} />
          </Route>
        </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

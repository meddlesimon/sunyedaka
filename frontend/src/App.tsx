import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import AdminLogin from './pages/admin/Login';
import EmployeeLogin from './pages/employee/Login';
import AdminDashboard from './pages/admin/Dashboard';
import AdminEmployees from './pages/admin/Employees';
import AdminRecords from './pages/admin/Records';
import AdminSettings from './pages/admin/Settings';
import EmployeeCheckin from './pages/employee/Checkin';
import EmployeeHistory from './pages/employee/History';
import AdminLayout from './components/shared/AdminLayout';
import EmployeeLayout from './components/shared/EmployeeLayout';
import AIHealth from './pages/AIHealth';
import WechatEntry from './pages/employee/WechatEntry';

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
  if (!user) return <Navigate to="/wechat-entry" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/wechat-entry" replace />} />
          <Route path="/wechat-entry" element={<WechatEntry />} />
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
      </BrowserRouter>
    </AuthProvider>
  );
}

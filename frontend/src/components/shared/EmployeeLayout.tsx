import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { ClockIcon, History, LogOut } from 'lucide-react';

export default function EmployeeLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/employee/login');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      {/* 顶部Header：只显示系统名和用户名 */}
      <header className="bg-white shadow-sm sticky top-0 z-30">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center justify-between">
          <h1 className="text-base font-semibold text-gray-800">员工打卡</h1>
          <span className="text-sm text-gray-500">{user?.name}</span>
        </div>
      </header>

      {/* 内容区：底部留出 Tab 导航高度 */}
      <main className="max-w-lg mx-auto px-4 py-4 pb-24">
        <Outlet />
      </main>

      {/* 底部固定Tab导航 */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-30 safe-area-bottom">
        <div className="max-w-lg mx-auto flex">
          <NavLink
            to="/employee/checkin"
            className={({ isActive }) =>
              `flex-1 flex flex-col items-center justify-center py-3 gap-1 text-xs transition-colors ${
                isActive ? 'text-blue-600' : 'text-gray-400'
              }`
            }
          >
            <ClockIcon size={22} />
            <span>打卡</span>
          </NavLink>
          <NavLink
            to="/employee/history"
            className={({ isActive }) =>
              `flex-1 flex flex-col items-center justify-center py-3 gap-1 text-xs transition-colors ${
                isActive ? 'text-blue-600' : 'text-gray-400'
              }`
            }
          >
            <History size={22} />
            <span>记录</span>
          </NavLink>
          <button
            onClick={handleLogout}
            className="flex-1 flex flex-col items-center justify-center py-3 gap-1 text-xs text-gray-400 hover:text-red-500 transition-colors"
          >
            <LogOut size={22} />
            <span>退出</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

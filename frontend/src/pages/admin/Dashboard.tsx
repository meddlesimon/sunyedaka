import { useEffect, useState } from 'react';
import api from '../../services/api';
import { Users, CheckCircle, AlertCircle, XCircle } from 'lucide-react';
import dayjs from 'dayjs';

interface DashboardData {
  totalEmployees: number;
  checkedIn: number;
  late: number;
  normal: number;
  absent: number;
  todayRecords: any[];
}

const statusMap: Record<string, { label: string; color: string }> = {
  normal: { label: '正常', color: 'bg-green-100 text-green-700' },
  late: { label: '迟到', color: 'bg-yellow-100 text-yellow-700' },
  absent: { label: '缺勤', color: 'bg-red-100 text-red-700' },
};

export default function AdminDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const { data: d } = await api.get('/attendance/dashboard');
      setData(d);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, []);

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="text-gray-500">加载中...</div>
      </div>
    );
  }

  const today = dayjs().format('YYYY年MM月DD日');

  return (
    <div className="p-6">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-gray-800">今日看板</h2>
        <p className="text-gray-500 text-sm mt-1">{today}</p>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard icon={<Users size={20} />} label="总员工" value={data?.totalEmployees ?? 0} color="blue" />
        <StatCard icon={<CheckCircle size={20} />} label="已打卡" value={data?.checkedIn ?? 0} color="green" />
        <StatCard icon={<AlertCircle size={20} />} label="迟到" value={data?.late ?? 0} color="yellow" />
        <StatCard icon={<XCircle size={20} />} label="缺勤" value={data?.absent ?? 0} color="red" />
      </div>

      {/* 打卡明细 */}
      <div className="bg-white rounded-xl shadow-sm">
        <div className="px-6 py-4 border-b">
          <h3 className="font-semibold text-gray-800">今日打卡明细</h3>
        </div>
        {data?.todayRecords.length === 0 ? (
          <div className="px-6 py-8 text-center text-gray-400 text-sm">今日暂无打卡记录</div>
        ) : (
          <div className="divide-y">
            {data?.todayRecords.map((r) => (
              <div key={r.id} className="px-6 py-3 flex items-center justify-between">
                <div>
                  <span className="font-medium text-gray-800">{r.name}</span>
                  <span className="text-gray-400 text-xs ml-2">@{r.username}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-gray-500">
                    {dayjs(r.checkin_at).format('HH:mm:ss')}
                  </span>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusMap[r.status]?.color}`}
                  >
                    {statusMap[r.status]?.label}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  color: 'blue' | 'green' | 'yellow' | 'red';
}) {
  const colorMap = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-green-50 text-green-600',
    yellow: 'bg-yellow-50 text-yellow-600',
    red: 'bg-red-50 text-red-600',
  };
  return (
    <div className="bg-white rounded-xl shadow-sm p-5 flex items-center gap-4">
      <div className={`p-3 rounded-lg ${colorMap[color]}`}>{icon}</div>
      <div>
        <p className="text-2xl font-bold text-gray-800">{value}</p>
        <p className="text-xs text-gray-500">{label}</p>
      </div>
    </div>
  );
}

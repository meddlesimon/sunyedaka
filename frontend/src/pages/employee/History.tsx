import { useEffect, useState } from 'react';
import api from '../../services/api';
import dayjs from 'dayjs';

const statusMap: Record<string, { label: string; color: string }> = {
  normal: { label: '正常', color: 'bg-green-100 text-green-700' },
  late: { label: '迟到', color: 'bg-yellow-100 text-yellow-700' },
  absent: { label: '缺勤', color: 'bg-red-100 text-red-700' },
};

export default function EmployeeHistory() {
  const [records, setRecords] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const limit = 20;

  const load = async (p: number) => {
    setLoading(true);
    try {
      const { data } = await api.get('/attendance/my', { params: { page: p, limit } });
      setRecords(data.records);
      setTotal(data.total);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(page); }, [page]);

  const totalPages = Math.ceil(total / limit);

  const stats = {
    normal: records.filter((r) => r.status === 'normal').length,
    late: records.filter((r) => r.status === 'late').length,
    absent: records.filter((r) => r.status === 'absent').length,
  };

  return (
    <div className="space-y-4">
      {/* 统计 */}
      {!loading && records.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white rounded-xl shadow-sm p-3 text-center">
            <p className="text-2xl font-bold text-green-600">{stats.normal}</p>
            <p className="text-xs text-gray-500">正常</p>
          </div>
          <div className="bg-white rounded-xl shadow-sm p-3 text-center">
            <p className="text-2xl font-bold text-yellow-600">{stats.late}</p>
            <p className="text-xs text-gray-500">迟到</p>
          </div>
          <div className="bg-white rounded-xl shadow-sm p-3 text-center">
            <p className="text-2xl font-bold text-red-600">{stats.absent}</p>
            <p className="text-xs text-gray-500">缺勤</p>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b">
          <h3 className="font-semibold text-gray-800 text-sm">打卡历史（共 {total} 条）</h3>
        </div>

        {loading ? (
          <div className="p-8 text-center text-gray-400 text-sm">加载中...</div>
        ) : records.length === 0 ? (
          <div className="p-8 text-center text-gray-400 text-sm">暂无打卡记录</div>
        ) : (
          <>
            <div className="divide-y">
              {records.map((r) => (
                <div key={r.id} className="px-4 py-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-800">{r.date}</p>
                    <p className="text-xs text-gray-400">
                      {r.status === 'absent' ? '未打卡' : dayjs(r.checkin_at).format('HH:mm:ss')}
                    </p>
                  </div>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-medium ${statusMap[r.status]?.color}`}
                  >
                    {statusMap[r.status]?.label}
                  </span>
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="px-4 py-3 border-t flex items-center justify-between text-xs text-gray-500">
                <button
                  onClick={() => setPage(page - 1)}
                  disabled={page === 1}
                  className="px-3 py-1.5 rounded border hover:bg-gray-50 disabled:opacity-40"
                >
                  上一页
                </button>
                <span>
                  {page} / {totalPages}
                </span>
                <button
                  onClick={() => setPage(page + 1)}
                  disabled={page === totalPages}
                  className="px-3 py-1.5 rounded border hover:bg-gray-50 disabled:opacity-40"
                >
                  下一页
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

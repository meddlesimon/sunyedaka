import { useEffect, useState } from 'react';
import api from '../../services/api';
import dayjs from 'dayjs';
import { Download, ChevronDown, ChevronRight, AlertTriangle, CheckCircle, Zap } from 'lucide-react';

const statusMap: Record<string, { label: string; color: string }> = {
  normal: { label: '正常', color: 'bg-green-100 text-green-700' },
  late: { label: '迟到', color: 'bg-yellow-100 text-yellow-700' },
  absent: { label: '缺勤', color: 'bg-red-100 text-red-700' },
};

// ── 打卡明细 Tab ──────────────────────────────────────────────────────────────
function RecordsTab() {
  const [records, setRecords] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [date, setDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [employeeName, setEmployeeName] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'late' | 'absent' | 'early'>('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const limit = 50;

  const load = async () => {
    setLoading(true);
    try {
      const params: any = { page, limit };
      if (date) params.date = date;
      if (employeeName.trim()) params.employee_name = employeeName.trim();
      if (statusFilter === 'late') params.status = 'late';
      else if (statusFilter === 'absent') params.status = 'absent';
      else if (statusFilter === 'early') params.early = '1';
      const { data } = await api.get('/attendance/all', { params });
      setRecords(data.records);
      setTotal(data.total);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [date, employeeName, statusFilter, page]);

  const totalPages = Math.ceil(total / limit);

  return (
    <div>
      {/* 筛选栏 */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="date"
          value={date}
          onChange={(e) => { setDate(e.target.value); setPage(1); }}
          className="border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <input
          type="text"
          value={employeeName}
          onChange={(e) => { setEmployeeName(e.target.value); setPage(1); }}
          placeholder="按员工名搜索..."
          className="border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-44"
        />
        {(['all', 'late', 'absent', 'early'] as const).map((f) => (
          <button
            key={f}
            onClick={() => { setStatusFilter(f); setPage(1); }}
            className={`px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              statusFilter === f
                ? f === 'all' ? 'bg-blue-600 text-white border-blue-600'
                  : f === 'late' ? 'bg-yellow-500 text-white border-yellow-500'
                  : f === 'absent' ? 'bg-red-500 text-white border-red-500'
                  : 'bg-indigo-500 text-white border-indigo-500'
                : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
            }`}
          >
            {f === 'all' ? '全部' : f === 'late' ? '迟到' : f === 'absent' ? '缺勤' : '早班'}
          </button>
        ))}
        <button
          onClick={() => { setDate(''); setEmployeeName(''); setStatusFilter('all'); setPage(1); }}
          className="text-sm text-gray-500 hover:text-gray-700 border rounded-lg px-3 py-2"
        >
          清除筛选
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-gray-400">加载中...</div>
        ) : records.length === 0 ? (
          <div className="p-8 text-center text-gray-400">暂无记录</div>
        ) : (
          <>
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="text-left px-6 py-3 text-gray-500 font-medium">员工</th>
                  <th className="text-left px-6 py-3 text-gray-500 font-medium">日期</th>
                  <th className="text-left px-6 py-3 text-gray-500 font-medium">班次</th>
                  <th className="text-left px-6 py-3 text-gray-500 font-medium">实际打卡</th>
                  <th className="text-left px-6 py-3 text-gray-500 font-medium">状态</th>
                  <th className="text-left px-6 py-3 text-gray-500 font-medium">备注</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {records.map((r) => (
                  <>
                    <tr
                      key={r.id}
                      className={`hover:bg-gray-50 cursor-pointer ${expandedId === r.id ? 'bg-gray-50' : ''}`}
                      onClick={() => setExpandedId(expandedId === r.id ? null : r.id)}
                    >
                      <td className="px-6 py-3">
                        <span className="font-medium text-gray-800">{r.name}</span>
                        <span className="text-gray-400 text-xs ml-1">@{r.username}</span>
                      </td>
                      <td className="px-6 py-3 text-gray-600">{r.date}</td>
                      <td className="px-6 py-3">
                        {r.is_temporary ? (
                          <span className="flex items-center gap-1 text-purple-600 text-xs font-medium">
                            <Zap size={12} />临时上播
                          </span>
                        ) : (
                          <span className="text-gray-600">{r.shift_time || '-'}</span>
                        )}
                      </td>
                      <td className="px-6 py-3 text-gray-600">
                        {r.status === 'absent' ? '-' : dayjs(r.checkin_at).format('HH:mm:ss')}
                      </td>
                      <td className="px-6 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusMap[r.status]?.color}`}>
                            {statusMap[r.status]?.label}
                          </span>
                          {r.status !== 'absent' && (() => {
                            const t = r.checkin_at ? r.checkin_at.slice(11, 16) : '';
                            const mins = t ? parseInt(t.slice(0, 2)) * 60 + parseInt(t.slice(3, 5)) : -1;
                            return mins >= 300 && mins <= 450 ? (
                              <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-indigo-100 text-indigo-700">早班</span>
                            ) : null;
                          })()}
                        </div>
                      </td>
                      <td className="px-6 py-3 text-gray-400 text-xs max-w-xs truncate">
                        {r.is_temporary && r.temporary_reason ? (
                          <span className="text-purple-600">{r.temporary_reason}</span>
                        ) : r.late_reason ? (
                          <span className="text-yellow-600">迟到说明 ▼</span>
                        ) : '-'}
                      </td>
                    </tr>
                    {expandedId === r.id && (r.late_reason || r.is_temporary) && (
                      <tr key={`${r.id}-expand`} className="bg-yellow-50">
                        <td colSpan={6} className="px-8 py-3 text-sm">
                          {r.late_reason && (
                            <div className="text-yellow-700">
                              <span className="font-medium">迟到申请说明：</span>{r.late_reason}
                            </div>
                          )}
                          {r.is_temporary && r.temporary_reason && (
                            <div className="text-purple-700">
                              <span className="font-medium">临时上播原因：</span>{r.temporary_reason}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>

            {totalPages > 1 && (
              <div className="px-6 py-3 border-t flex items-center justify-between text-sm text-gray-500">
                <span>共 {total} 条</span>
                <div className="flex gap-2">
                  <button onClick={() => setPage(page - 1)} disabled={page === 1} className="px-3 py-1 rounded border hover:bg-gray-50 disabled:opacity-40">上一页</button>
                  <span className="px-2 py-1">{page} / {totalPages}</span>
                  <button onClick={() => setPage(page + 1)} disabled={page === totalPages} className="px-3 py-1 rounded border hover:bg-gray-50 disabled:opacity-40">下一页</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── 月度统计 Tab ──────────────────────────────────────────────────────────────
function MonthlyTab() {
  const [year, setYear] = useState(dayjs().year());
  const [month, setMonth] = useState(dayjs().month() + 1);
  const [stats, setStats] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedEmp, setExpandedEmp] = useState<number | null>(null);
  const [nameFilter, setNameFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'late' | 'absent' | 'early'>('all');

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/attendance/monthly', { params: { year, month } });
      setStats(data.stats || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [year, month]);

  const handleExport = async () => {
    try {
      const response = await api.get('/attendance/export', {
        params: { year, month },
        responseType: 'blob',
      });
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `考勤记录_${year}年${month}月.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert('导出失败，请重试');
    }
  };

  // 两层筛选：先按名字，再按状态
  const filteredStats = stats.filter((empStat) => {
    const nameMatch = nameFilter.trim() === '' || empStat.employee.name.includes(nameFilter.trim());
    if (!nameMatch) return false;
    if (statusFilter === 'all') return true;
    if (statusFilter === 'late') return empStat.lateCount > 0;
    if (statusFilter === 'absent') return empStat.dailyDetails.some((d: any) => d.records.some((r: any) => r.status === 'absent'));
    if (statusFilter === 'early') return empStat.earlyCount > 0;
    return true;
  });

  return (
    <div>
      {/* 月份选择 + 导出 */}
      <div className="flex items-center gap-3 mb-3">
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {[2024, 2025, 2026, 2027].map((y) => (
            <option key={y} value={y}>{y}年</option>
          ))}
        </select>
        <select
          value={month}
          onChange={(e) => setMonth(Number(e.target.value))}
          className="border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <option key={m} value={m}>{m}月</option>
          ))}
        </select>
        <button
          onClick={handleExport}
          className="flex items-center gap-2 bg-green-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-green-700 ml-auto"
        >
          <Download size={15} />
          导出 Excel
        </button>
      </div>

      {/* 员工名搜索 + 状态筛选 */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <input
          type="text"
          value={nameFilter}
          onChange={(e) => setNameFilter(e.target.value)}
          placeholder="搜索员工姓名..."
          className="border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-44"
        />
        {(['all', 'late', 'absent', 'early'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setStatusFilter(f)}
            className={`px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              statusFilter === f
                ? f === 'all' ? 'bg-blue-600 text-white border-blue-600'
                  : f === 'late' ? 'bg-yellow-500 text-white border-yellow-500'
                  : f === 'absent' ? 'bg-red-500 text-white border-red-500'
                  : 'bg-indigo-500 text-white border-indigo-500'
                : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
            }`}
          >
            {f === 'all' ? '全部' : f === 'late' ? '迟到' : f === 'absent' ? '缺勤' : '早班'}
          </button>
        ))}
        <span className="text-xs text-gray-400 ml-1">共 {filteredStats.length} 人</span>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl p-8 text-center text-gray-400">加载中...</div>
      ) : filteredStats.length === 0 ? (
        <div className="bg-white rounded-xl p-8 text-center text-gray-400">暂无匹配数据</div>
      ) : (
        <div className="space-y-3">
          {filteredStats.map((empStat) => (
            <div key={empStat.employee.id} className="bg-white rounded-xl shadow-sm overflow-hidden">
              {/* 员工汇总行 */}
              <div
                className="flex items-center justify-between px-6 py-4 cursor-pointer hover:bg-gray-50"
                onClick={() => setExpandedEmp(expandedEmp === empStat.employee.id ? null : empStat.employee.id)}
              >
                <div className="flex items-center gap-3">
                  {expandedEmp === empStat.employee.id ? <ChevronDown size={16} className="text-gray-400" /> : <ChevronRight size={16} className="text-gray-400" />}
                  <span className="font-semibold text-gray-800">{empStat.employee.name}</span>
                  <span className="text-xs text-gray-400">@{empStat.employee.username}</span>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <span className="text-gray-500">总打卡 <strong className="text-gray-800">{empStat.totalCheckins}</strong> 次</span>
                  <span className="text-yellow-600">迟到 <strong>{empStat.lateCount}</strong> 次</span>
                  {empStat.earlyCount > 0 && (
                    <span className="text-indigo-600">早班 <strong>{empStat.earlyCount}</strong> 次</span>
                  )}
                  {empStat.temporaryCount > 0 && (
                    <span className="text-purple-600">临时 <strong>{empStat.temporaryCount}</strong> 次</span>
                  )}
                  {empStat.abnormalDays > 0 ? (
                    <span className="flex items-center gap-1 text-red-500 bg-red-50 px-2 py-0.5 rounded-full text-xs">
                      <AlertTriangle size={12} />
                      异常 {empStat.abnormalDays} 天
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-green-600 bg-green-50 px-2 py-0.5 rounded-full text-xs">
                      <CheckCircle size={12} />
                      无异常
                    </span>
                  )}
                </div>
              </div>

              {/* 展开日期详情 */}
              {expandedEmp === empStat.employee.id && (
                <div className="border-t divide-y">
                  {empStat.dailyDetails.length === 0 ? (
                    <p className="px-6 py-4 text-sm text-gray-400">该月无打卡记录</p>
                  ) : (
                    empStat.dailyDetails.map((day: any) => (
                      <div key={day.date} className={`px-6 py-3 ${day.isAbnormal ? 'bg-red-50' : ''}`}>
                        <div className="flex items-center justify-between mb-2">
                          <span className={`text-sm font-medium ${day.isAbnormal ? 'text-red-600' : 'text-gray-700'}`}>
                            {day.date}
                            {day.isAbnormal && (
                              <span className="ml-2 text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full">
                                {day.count === 1 ? '出勤不足(1次)' : `出勤异常(${day.count}次)`}
                              </span>
                            )}
                          </span>
                          <span className="text-xs text-gray-400">共 {day.count} 次打卡</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {day.records.map((r: any) => {
                            const timePart = r.checkin_at ? r.checkin_at.slice(11, 16) : '';
                            const mins = timePart ? parseInt(timePart.slice(0, 2)) * 60 + parseInt(timePart.slice(3, 5)) : -1;
                            const isEarly = r.status !== 'absent' && mins >= 300 && mins <= 450;
                            return (
                              <div
                                key={r.id}
                                className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border ${
                                  r.is_temporary
                                    ? 'bg-purple-50 border-purple-200 text-purple-700'
                                    : r.status === 'late'
                                    ? 'bg-yellow-50 border-yellow-200 text-yellow-700'
                                    : 'bg-green-50 border-green-200 text-green-700'
                                }`}
                              >
                                {r.is_temporary && <Zap size={11} />}
                                <span>{r.is_temporary ? '临时' : r.shift_time}</span>
                                <span className="opacity-70">{dayjs(r.checkin_at).format('HH:mm')}</span>
                                {r.status === 'late' && <span className="text-yellow-500">迟</span>}
                                {isEarly && <span className="bg-indigo-100 text-indigo-600 px-1 rounded">早</span>}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 主组件 ────────────────────────────────────────────────────────────────────
export default function AdminRecords() {
  const [tab, setTab] = useState<'records' | 'monthly'>('records');

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-gray-800">签到记录</h2>

        {/* Tab 切换 */}
        <div className="flex bg-gray-100 rounded-lg p-1">
          <button
            onClick={() => setTab('records')}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${tab === 'records' ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
          >
            打卡明细
          </button>
          <button
            onClick={() => setTab('monthly')}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${tab === 'monthly' ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
          >
            月度统计
          </button>
        </div>
      </div>

      {tab === 'records' ? <RecordsTab /> : <MonthlyTab />}
    </div>
  );
}

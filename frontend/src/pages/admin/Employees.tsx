import { useEffect, useState } from 'react';
import api from '../../services/api';
import { Plus, Pencil, Trash2, X, Clock } from 'lucide-react';

interface Employee {
  id: number;
  username: string;
  name: string;
  checkin_time: string;
  shift_times: string;
  wechat_openid: string | null;
  created_at: string;
}

interface FormData {
  username: string;
  password: string;
  name: string;
  shift_times: string[]; // 多班次时间数组
}

function parseShiftTimes(raw: string): string[] {
  try {
    const arr = JSON.parse(raw || '[]');
    if (Array.isArray(arr) && arr.length > 0) return arr;
  } catch {}
  return [];
}

export default function AdminEmployees() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editTarget, setEditTarget] = useState<Employee | null>(null);
  const [form, setForm] = useState<FormData>({ username: '', password: '', name: '', shift_times: ['09:00'] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    const { data } = await api.get('/employees');
    setEmployees(data);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const openCreate = () => {
    setEditTarget(null);
    setForm({ username: '', password: '', name: '', shift_times: ['09:00'] });
    setError('');
    setShowModal(true);
  };

  const openEdit = (emp: Employee) => {
    setEditTarget(emp);
    const shifts = parseShiftTimes(emp.shift_times);
    setForm({
      username: emp.username,
      password: '',
      name: emp.name,
      shift_times: shifts.length > 0 ? shifts : [emp.checkin_time || '09:00'],
    });
    setError('');
    setShowModal(true);
  };

  const addShift = () => {
    if (form.shift_times.length >= 6) return;
    setForm({ ...form, shift_times: [...form.shift_times, '09:00'] });
  };

  const removeShift = (index: number) => {
    if (form.shift_times.length <= 1) return;
    const updated = form.shift_times.filter((_, i) => i !== index);
    setForm({ ...form, shift_times: updated });
  };

  const updateShift = (index: number, value: string) => {
    const updated = [...form.shift_times];
    updated[index] = value;
    setForm({ ...form, shift_times: updated });
  };

  const handleSave = async () => {
    if (!form.name) return setError('请填写姓名');
    if (!editTarget && (!form.username || !form.password)) return setError('新员工需填写用户名和密码');
    const validShifts = form.shift_times.filter((s) => s.trim());
    if (validShifts.length === 0) return setError('请至少添加一个班次时间');

    setSaving(true);
    setError('');
    try {
      const payload = {
        name: form.name,
        password: form.password,
        shift_times: validShifts,
        checkin_time: validShifts[0],
        ...(editTarget ? {} : { username: form.username }),
      };
      if (editTarget) {
        await api.put(`/employees/${editTarget.id}`, payload);
      } else {
        await api.post('/employees', { ...payload, username: form.username });
      }
      setShowModal(false);
      load();
    } catch (e: any) {
      setError(e.response?.data?.error || '操作失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!confirm(`确认删除员工「${name}」？将同时删除其所有打卡记录。`)) return;
    await api.delete(`/employees/${id}`);
    load();
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-gray-800">员工管理</h2>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700 transition-colors"
        >
          <Plus size={16} />
          添加员工
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-gray-400">加载中...</div>
        ) : employees.length === 0 ? (
          <div className="p-8 text-center text-gray-400">暂无员工，点击右上角添加</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-6 py-3 text-gray-500 font-medium">姓名</th>
                <th className="text-left px-6 py-3 text-gray-500 font-medium">用户名</th>
                <th className="text-left px-6 py-3 text-gray-500 font-medium">微信绑定</th>
                <th className="text-left px-6 py-3 text-gray-500 font-medium">班次时间池</th>
                <th className="text-left px-6 py-3 text-gray-500 font-medium">创建时间</th>
                <th className="text-right px-6 py-3 text-gray-500 font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {employees.map((emp) => {
                const shifts = parseShiftTimes(emp.shift_times);
                const displayShifts = shifts.length > 0 ? shifts : [emp.checkin_time];
                return (
                  <tr key={emp.id} className="hover:bg-gray-50">
                    <td className="px-6 py-3 font-medium text-gray-800">{emp.name}</td>
                    <td className="px-6 py-3 text-gray-500">@{emp.username}</td>
                    <td className="px-6 py-3">
                      {emp.wechat_openid ? (
                        <span className="bg-green-100 text-green-700 text-xs px-2 py-0.5 rounded-full">已绑定</span>
                      ) : (
                        <span className="bg-gray-100 text-gray-400 text-xs px-2 py-0.5 rounded-full">未绑定</span>
                      )}
                    </td>
                    <td className="px-6 py-3">
                      <div className="flex flex-wrap gap-1">
                        {displayShifts.map((s, i) => (
                          <span key={i} className="bg-blue-100 text-blue-700 text-xs px-2 py-0.5 rounded-full">
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-6 py-3 text-gray-400">{emp.created_at.slice(0, 10)}</td>
                    <td className="px-6 py-3 text-right">
                      <button
                        onClick={() => openEdit(emp)}
                        className="text-blue-500 hover:text-blue-700 mr-3"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(emp.id, emp.name)}
                        className="text-red-400 hover:text-red-600"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold text-gray-800 mb-4">
              {editTarget ? '编辑员工' : '添加员工'}
            </h3>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-600 rounded-lg px-3 py-2 text-sm mb-4">
                {error}
              </div>
            )}

            <div className="space-y-3">
              {!editTarget && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">用户名</label>
                  <input
                    type="text"
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {editTarget ? '新密码（留空不修改）' : '密码'}
                </label>
                <input
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">姓名</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* 班次时间池 */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-gray-700">班次时间池</label>
                  <button
                    type="button"
                    onClick={addShift}
                    disabled={form.shift_times.length >= 6}
                    className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 disabled:opacity-40"
                  >
                    <Plus size={12} />
                    添加班次
                  </button>
                </div>
                <p className="text-xs text-gray-400 mb-2">最多6个班次，员工可在班次时间前30分钟至当天结束前打卡</p>
                <div className="space-y-2">
                  {form.shift_times.map((shift, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <div className="flex items-center gap-2 flex-1 border rounded-lg px-3 py-2 bg-gray-50">
                        <Clock size={14} className="text-gray-400" />
                        <span className="text-xs text-gray-500 w-14 shrink-0">班次 {index + 1}</span>
                        <input
                          type="time"
                          value={shift}
                          onChange={(e) => updateShift(index, e.target.value)}
                          className="flex-1 bg-transparent text-sm focus:outline-none"
                        />
                      </div>
                      {form.shift_times.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeShift(index)}
                          className="text-red-400 hover:text-red-600 p-1"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-3 mt-5">
              <button
                onClick={() => setShowModal(false)}
                className="flex-1 border rounded-lg py-2 text-sm text-gray-600 hover:bg-gray-50"
              >
                取消
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 bg-blue-600 text-white rounded-lg py-2 text-sm hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? '保存中...' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

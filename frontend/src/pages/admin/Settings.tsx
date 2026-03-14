import { useEffect, useState } from 'react';
import api from '../../services/api';
import { Plus, Trash2, Save } from 'lucide-react';

export default function AdminSettings() {
  const [ranges, setRanges] = useState<string[]>([]);
  const [newRange, setNewRange] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.get('/settings').then(({ data }) => {
      setRanges(data.allowed_ip_ranges || []);
      setLoading(false);
    });
  }, []);

  const addRange = () => {
    const trimmed = newRange.trim();
    if (!trimmed || ranges.includes(trimmed)) return;
    setRanges([...ranges, trimmed]);
    setNewRange('');
  };

  const removeRange = (r: string) => {
    setRanges(ranges.filter((x) => x !== r));
  };

  const save = async () => {
    setSaving(true);
    setMsg('');
    try {
      await api.put('/settings/ip-ranges', { ranges });
      setMsg('✅ 保存成功');
    } catch {
      setMsg('❌ 保存失败');
    } finally {
      setSaving(false);
      setTimeout(() => setMsg(''), 3000);
    }
  };

  return (
    <div className="p-6">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">系统设置</h2>

      <div className="bg-white rounded-xl shadow-sm p-6 max-w-xl">
        <h3 className="font-semibold text-gray-800 mb-1">允许打卡的 IP 段</h3>
        <p className="text-sm text-gray-500 mb-4">
          支持 CIDR 格式（如 192.168.1.0/24）或单个 IP。员工只能在这些网段内打卡。
        </p>

        {loading ? (
          <div className="text-gray-400 text-sm">加载中...</div>
        ) : (
          <>
            <div className="space-y-2 mb-4">
              {ranges.length === 0 && (
                <p className="text-gray-400 text-sm">暂无配置，所有 IP 均可打卡</p>
              )}
              {ranges.map((r) => (
                <div
                  key={r}
                  className="flex items-center justify-between bg-gray-50 border rounded-lg px-3 py-2"
                >
                  <span className="font-mono text-sm text-gray-700">{r}</span>
                  <button onClick={() => removeRange(r)} className="text-red-400 hover:text-red-600">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2 mb-4">
              <input
                type="text"
                value={newRange}
                onChange={(e) => setNewRange(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addRange()}
                placeholder="192.168.1.0/24"
                className="flex-1 border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
              <button
                onClick={addRange}
                className="flex items-center gap-1.5 bg-gray-100 text-gray-700 px-3 py-2 rounded-lg text-sm hover:bg-gray-200"
              >
                <Plus size={14} />
                添加
              </button>
            </div>

            {msg && <p className="text-sm mb-3">{msg}</p>}

            <button
              onClick={save}
              disabled={saving}
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
            >
              <Save size={14} />
              {saving ? '保存中...' : '保存设置'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

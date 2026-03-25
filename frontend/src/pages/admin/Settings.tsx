import { useEffect, useState } from 'react';
import api from '../../services/api';
import { Plus, Trash2, Save, Globe } from 'lucide-react';

export default function AdminSettings() {
  const [loading, setLoading] = useState(true);

  // IPv6 前缀配置状态
  const [ipv6Prefixes, setIpv6Prefixes] = useState<string[]>([]);
  const [newPrefix, setNewPrefix] = useState('');
  const [ipv6Saving, setIpv6Saving] = useState(false);
  const [ipv6Msg, setIpv6Msg] = useState('');

  useEffect(() => {
    api.get('/settings/ipv6-prefixes').then((res) => {
      setIpv6Prefixes(res.data.prefixes || []);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const addPrefix = () => {
    const trimmed = newPrefix.trim().toLowerCase();
    if (!trimmed || ipv6Prefixes.includes(trimmed)) return;
    setIpv6Prefixes([...ipv6Prefixes, trimmed]);
    setNewPrefix('');
  };

  const saveIpv6 = async () => {
    setIpv6Saving(true);
    setIpv6Msg('');
    try {
      await api.put('/settings/ipv6-prefixes', { prefixes: ipv6Prefixes });
      setIpv6Msg('✅ 保存成功');
    } catch {
      setIpv6Msg('❌ 保存失败');
    } finally {
      setIpv6Saving(false);
      setTimeout(() => setIpv6Msg(''), 3000);
    }
  };

  return (
    <div className="p-6 space-y-6">
      <h2 className="text-2xl font-bold text-gray-800">系统设置</h2>

      {/* IPv6 前缀配置（微信打卡网络验证） */}
      <div className="bg-white rounded-xl shadow-sm p-6 max-w-xl">
        <div className="flex items-center gap-2 mb-1">
          <Globe size={18} className="text-purple-500" />
          <h3 className="font-semibold text-gray-800">公司 IPv6 前缀白名单（微信打卡验证）</h3>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          员工在微信中打卡时，系统通过 IPv6 地址前缀验证是否在公司网络。
          <br />
          <span className="text-purple-600 font-medium">前缀格式如: 240e:37d:2137:a4ba，匹配方式为前缀开头匹配</span>
        </p>

        {loading ? (
          <div className="text-gray-400 text-sm">加载中...</div>
        ) : (
          <>
            <div className="space-y-2 mb-4">
              {ipv6Prefixes.length === 0 && (
                <p className="text-gray-400 text-xs">未配置，所有网络均可打卡</p>
              )}
              {ipv6Prefixes.map((p) => (
                <div key={p} className="flex items-center justify-between bg-purple-50 border border-purple-100 rounded-lg px-3 py-2">
                  <span className="font-mono text-sm text-purple-800">{p}</span>
                  <button onClick={() => setIpv6Prefixes(ipv6Prefixes.filter((x) => x !== p))} className="text-red-400 hover:text-red-600">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2 mb-4">
              <input
                type="text"
                value={newPrefix}
                onChange={(e) => setNewPrefix(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addPrefix()}
                placeholder="例如: 240e:37d:2137:a4ba"
                className="flex-1 border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono"
              />
              <button onClick={addPrefix} className="flex items-center gap-1.5 bg-gray-100 text-gray-700 px-3 py-2 rounded-lg text-sm hover:bg-gray-200">
                <Plus size={14} />添加
              </button>
            </div>

            {ipv6Msg && <p className="text-sm mb-3">{ipv6Msg}</p>}

            <button
              onClick={saveIpv6}
              disabled={ipv6Saving}
              className="flex items-center gap-2 bg-purple-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-purple-700 disabled:opacity-50"
            >
              <Save size={14} />
              {ipv6Saving ? '保存中...' : '保存 IPv6 配置'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

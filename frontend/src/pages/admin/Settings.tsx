import { useEffect, useState } from 'react';
import api from '../../services/api';
import { Plus, Trash2, Save, Wifi } from 'lucide-react';

export default function AdminSettings() {
  const [ranges, setRanges] = useState<string[]>([]);
  const [newRange, setNewRange] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  // Wi-Fi 配置状态
  const [ssids, setSsids] = useState<string[]>([]);
  const [bssids, setBssids] = useState<string[]>([]);
  const [newSsid, setNewSsid] = useState('');
  const [newBssid, setNewBssid] = useState('');
  const [wifiSaving, setWifiSaving] = useState(false);
  const [wifiMsg, setWifiMsg] = useState('');

  useEffect(() => {
    Promise.all([
      api.get('/settings'),
      api.get('/settings/wifi'),
    ]).then(([settingsRes, wifiRes]) => {
      setRanges(settingsRes.data.allowed_ip_ranges || []);
      setSsids(wifiRes.data.ssids || []);
      setBssids(wifiRes.data.bssids || []);
      setLoading(false);
    }).catch(() => setLoading(false));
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

  const addSsid = () => {
    const trimmed = newSsid.trim();
    if (!trimmed || ssids.includes(trimmed)) return;
    setSsids([...ssids, trimmed]);
    setNewSsid('');
  };

  const addBssid = () => {
    const trimmed = newBssid.trim().toLowerCase();
    if (!trimmed || bssids.includes(trimmed)) return;
    setBssids([...bssids, trimmed]);
    setNewBssid('');
  };

  const saveWifi = async () => {
    setWifiSaving(true);
    setWifiMsg('');
    try {
      await api.put('/settings/wifi', { ssids, bssids });
      setWifiMsg('✅ 保存成功');
    } catch {
      setWifiMsg('❌ 保存失败');
    } finally {
      setWifiSaving(false);
      setTimeout(() => setWifiMsg(''), 3000);
    }
  };

  return (
    <div className="p-6 space-y-6">
      <h2 className="text-2xl font-bold text-gray-800">系统设置</h2>

      {/* Wi-Fi 打卡校验配置（主要） */}
      <div className="bg-white rounded-xl shadow-sm p-6 max-w-xl">
        <div className="flex items-center gap-2 mb-1">
          <Wifi size={18} className="text-blue-500" />
          <h3 className="font-semibold text-gray-800">公司 Wi-Fi 白名单（打卡校验）</h3>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          员工打卡时，系统通过飞书 JSAPI 获取 Wi-Fi 信息，与下方白名单比对。SSID 和 BSSID 任一匹配即可通过。
          <br />
          <span className="text-blue-600 font-medium">SSID = Wi-Fi 名称；BSSID = 路由器 MAC 地址（更精准，推荐同时配置）</span>
        </p>

        {loading ? (
          <div className="text-gray-400 text-sm">加载中...</div>
        ) : (
          <>
            {/* SSID 列表 */}
            <div className="mb-4">
              <p className="text-xs font-medium text-gray-600 mb-2">Wi-Fi 名称（SSID）</p>
              <div className="space-y-2 mb-2">
                {ssids.length === 0 && (
                  <p className="text-gray-400 text-xs">未配置，所有 Wi-Fi 均可打卡</p>
                )}
                {ssids.map((s) => (
                  <div key={s} className="flex items-center justify-between bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                    <span className="font-mono text-sm text-blue-800">{s}</span>
                    <button onClick={() => setSsids(ssids.filter((x) => x !== s))} className="text-red-400 hover:text-red-600">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSsid}
                  onChange={(e) => setNewSsid(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addSsid()}
                  placeholder="例如: CompanyWiFi"
                  className="flex-1 border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button onClick={addSsid} className="flex items-center gap-1.5 bg-gray-100 text-gray-700 px-3 py-2 rounded-lg text-sm hover:bg-gray-200">
                  <Plus size={14} />添加
                </button>
              </div>
            </div>

            {/* BSSID 列表 */}
            <div className="mb-4">
              <p className="text-xs font-medium text-gray-600 mb-2">路由器 MAC 地址（BSSID）</p>
              <div className="space-y-2 mb-2">
                {bssids.length === 0 && (
                  <p className="text-gray-400 text-xs">未配置</p>
                )}
                {bssids.map((b) => (
                  <div key={b} className="flex items-center justify-between bg-green-50 border border-green-100 rounded-lg px-3 py-2">
                    <span className="font-mono text-sm text-green-800">{b}</span>
                    <button onClick={() => setBssids(bssids.filter((x) => x !== b))} className="text-red-400 hover:text-red-600">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newBssid}
                  onChange={(e) => setNewBssid(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addBssid()}
                  placeholder="例如: 0a:23:5b:9c:d6:50"
                  className="flex-1 border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 font-mono"
                />
                <button onClick={addBssid} className="flex items-center gap-1.5 bg-gray-100 text-gray-700 px-3 py-2 rounded-lg text-sm hover:bg-gray-200">
                  <Plus size={14} />添加
                </button>
              </div>
            </div>

            {wifiMsg && <p className="text-sm mb-3">{wifiMsg}</p>}

            <button
              onClick={saveWifi}
              disabled={wifiSaving}
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
            >
              <Save size={14} />
              {wifiSaving ? '保存中...' : '保存 Wi-Fi 配置'}
            </button>
          </>
        )}
      </div>

      {/* IP 段配置（保留旧功能） */}
      <div className="bg-white rounded-xl shadow-sm p-6 max-w-xl">
        <h3 className="font-semibold text-gray-800 mb-1">允许打卡的 IP 段（旧版，已停用）</h3>
        <p className="text-sm text-gray-500 mb-4">
          此功能已由上方 Wi-Fi 白名单取代，可忽略。
        </p>

        {loading ? (
          <div className="text-gray-400 text-sm">加载中...</div>
        ) : (
          <>
            <div className="space-y-2 mb-4">
              {ranges.length === 0 && (
                <p className="text-gray-400 text-sm">暂无配置</p>
              )}
              {ranges.map((r) => (
                <div key={r} className="flex items-center justify-between bg-gray-50 border rounded-lg px-3 py-2">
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
              <button onClick={addRange} className="flex items-center gap-1.5 bg-gray-100 text-gray-700 px-3 py-2 rounded-lg text-sm hover:bg-gray-200">
                <Plus size={14} />添加
              </button>
            </div>

            {msg && <p className="text-sm mb-3">{msg}</p>}

            <button
              onClick={save}
              disabled={saving}
              className="flex items-center gap-2 bg-gray-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-700 disabled:opacity-50"
            >
              <Save size={14} />
              {saving ? '保存中...' : '保存 IP 设置'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

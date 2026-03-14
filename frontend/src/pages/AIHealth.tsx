import { useEffect, useState } from 'react';

const GEMINI_API_KEY = 'import.meta.env.VITE_AI_API_KEY || ''';
const GEMINI_BASE_URL = 'https://cn2us02.opapi.win';
const GEMINI_MODEL = 'gemini-3.1-flash-lite-preview';

type Status = 'pending' | 'checking' | 'ok' | 'warn' | 'error';

interface CheckItem {
  id: string;
  label: string;
  status: Status;
  detail: string;
}

function StatusBadge({ status }: { status: Status }) {
  const map: Record<Status, { bg: string; text: string; label: string }> = {
    pending: { bg: 'bg-gray-100', text: 'text-gray-500', label: '等待' },
    checking: { bg: 'bg-blue-100', text: 'text-blue-600', label: '检测中...' },
    ok:      { bg: 'bg-green-100', text: 'text-green-700', label: '✓ 正常' },
    warn:    { bg: 'bg-yellow-100', text: 'text-yellow-700', label: '⚠ 警告' },
    error:   { bg: 'bg-red-100', text: 'text-red-700', label: '✗ 失败' },
  };
  const s = map[status];
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${s.bg} ${s.text}`}>
      {s.label}
    </span>
  );
}

function Spinner() {
  return (
    <div className="w-4 h-4 border-2 border-blue-300 border-t-blue-600 rounded-full animate-spin inline-block" />
  );
}

export default function AIHealth() {
  const [items, setItems] = useState<CheckItem[]>([
    { id: 'reach', label: '第1层 — 中转站可达性', status: 'pending', detail: '' },
    { id: 'model', label: '第2层 — 目标模型存在', status: 'pending', detail: '' },
    { id: 'chat',  label: '第3层 — 对话接口调用', status: 'pending', detail: '' },
  ]);
  const [aiReply, setAiReply] = useState('');
  const [rawLog, setRawLog] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [startTime] = useState(Date.now());
  const [elapsed, setElapsed] = useState(0);

  function update(id: string, patch: Partial<CheckItem>) {
    setItems(prev => prev.map(it => it.id === id ? { ...it, ...patch } : it));
  }

  function log(msg: string) {
    setRawLog(prev => [...prev, `[${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] ${msg}`]);
  }

  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startTime) / 1000)), 500);
    return () => clearInterval(t);
  }, [done, startTime]);

  useEffect(() => {
    runCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runCheck() {
    // ── 第1层：可达性 & Key 鉴权 ──
    update('reach', { status: 'checking', detail: `GET ${GEMINI_BASE_URL}/v1/models` });
    log(`开始检测中转站: ${GEMINI_BASE_URL}`);

    let models: string[] = [];
    try {
      const t0 = Date.now();
      const res = await fetch(`${GEMINI_BASE_URL}/v1/models`, {
        headers: { Authorization: `Bearer ${GEMINI_API_KEY}` },
      });
      const cost = Date.now() - t0;
      log(`GET /v1/models → HTTP ${res.status}  耗时 ${cost}ms`);

      if (res.status === 401) {
        update('reach', { status: 'error', detail: 'HTTP 401 — API Key 无效或已过期' });
        update('model', { status: 'error', detail: 'API Key 无效，跳过' });
        update('chat',  { status: 'error', detail: 'API Key 无效，跳过' });
        setDone(true);
        return;
      }

      if (!res.ok) {
        const body = await res.text();
        update('reach', { status: 'error', detail: `HTTP ${res.status} — ${body.slice(0, 200)}` });
        update('model', { status: 'error', detail: '无法获取模型列表，跳过' });
        update('chat',  { status: 'error', detail: '无法获取模型列表，跳过' });
        setDone(true);
        return;
      }

      const json = await res.json();
      models = (json.data || []).map((m: any) => m.id as string);
      log(`获取到 ${models.length} 个模型`);
      update('reach', { status: 'ok', detail: `HTTP 200  耗时 ${cost}ms  共 ${models.length} 个可用模型` });
    } catch (e: any) {
      update('reach', { status: 'error', detail: `网络错误: ${e.message}` });
      update('model', { status: 'error', detail: '中转站不可达，跳过' });
      update('chat',  { status: 'error', detail: '中转站不可达，跳过' });
      log(`网络错误: ${e.message}`);
      setDone(true);
      return;
    }

    // ── 第2层：目标模型是否存在 ──
    update('model', { status: 'checking', detail: `查找 ${GEMINI_MODEL}` });
    log(`查找模型: ${GEMINI_MODEL}`);
    const exists = models.includes(GEMINI_MODEL);
    if (exists) {
      update('model', { status: 'ok', detail: `${GEMINI_MODEL} 在列表中 ✓` });
      log(`模型 ${GEMINI_MODEL} 存在`);
    } else {
      const hint = models.filter(m => m.includes('gemini')).slice(0, 5).join(', ');
      update('model', {
        status: 'warn',
        detail: `${GEMINI_MODEL} 不在列表中！\n可用 Gemini 模型: ${hint || '（无）'}`,
      });
      log(`模型不在列表中，可用: ${hint}`);
    }

    // ── 第3层：实际对话 ──
    update('chat', { status: 'checking', detail: `POST ${GEMINI_BASE_URL}/v1/chat/completions` });
    log('发起对话请求: "你好，请用一句话介绍你自己"');
    try {
      const t0 = Date.now();
      const res = await fetch(`${GEMINI_BASE_URL}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${GEMINI_API_KEY}`,
        },
        body: JSON.stringify({
          model: GEMINI_MODEL,
          messages: [{ role: 'user', content: '你好，请用一句话介绍你自己。' }],
          max_tokens: 100,
        }),
      });
      const cost = Date.now() - t0;
      log(`POST /v1/chat/completions → HTTP ${res.status}  耗时 ${cost}ms`);

      if (!res.ok) {
        const body = await res.text();
        log(`错误响应: ${body.slice(0, 500)}`);
        update('chat', { status: 'error', detail: `HTTP ${res.status}\n${body.slice(0, 400)}` });
        setDone(true);
        return;
      }

      const json = await res.json();
      const reply = json.choices?.[0]?.message?.content?.trim() || '（空响应）';
      log(`AI 回复: ${reply}`);
      setAiReply(reply);
      update('chat', { status: 'ok', detail: `HTTP 200  耗时 ${cost}ms  tokens: ${json.usage?.total_tokens ?? '?'}` });
    } catch (e: any) {
      update('chat', { status: 'error', detail: `请求异常: ${e.message}` });
      log(`对话请求异常: ${e.message}`);
    }

    setDone(true);
  }

  const allOk = done && items.every(i => i.status === 'ok');
  const hasError = done && items.some(i => i.status === 'error');

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center py-10 px-4">
      <div className="w-full max-w-xl">
        {/* 标题 */}
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-800">AI 接口健康检测</h1>
          <p className="text-gray-400 text-sm mt-1">
            {GEMINI_BASE_URL} · {GEMINI_MODEL}
          </p>
        </div>

        {/* 总体状态横幅 */}
        {done ? (
          <div className={`rounded-2xl p-4 mb-6 text-center font-semibold text-base ${
            allOk ? 'bg-green-100 text-green-800' :
            hasError ? 'bg-red-100 text-red-800' :
            'bg-yellow-100 text-yellow-800'
          }`}>
            {allOk ? '✅ 全部正常，API 健康可用' :
             hasError ? '❌ 检测到异常，请查看下方详情' :
             '⚠️ 部分检测有警告，AI 功能可能受限'}
            <span className="ml-2 text-xs font-normal opacity-70">耗时 {elapsed}s</span>
          </div>
        ) : (
          <div className="rounded-2xl p-4 mb-6 text-center text-blue-700 bg-blue-50 font-semibold flex items-center justify-center gap-2">
            <Spinner />
            检测中... {elapsed}s
          </div>
        )}

        {/* 三层检测卡片 */}
        <div className="space-y-3 mb-6">
          {items.map(item => (
            <div key={item.id} className="bg-white rounded-xl shadow-sm p-4 border border-gray-100">
              <div className="flex items-center justify-between mb-2">
                <span className="font-medium text-gray-700 text-sm">{item.label}</span>
                <div className="flex items-center gap-2">
                  {item.status === 'checking' && <Spinner />}
                  <StatusBadge status={item.status} />
                </div>
              </div>
              {item.detail && (
                <pre className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2 whitespace-pre-wrap break-all leading-relaxed">
                  {item.detail}
                </pre>
              )}
            </div>
          ))}
        </div>

        {/* AI 实际回复 */}
        {aiReply && (
          <div className="bg-white rounded-xl shadow-sm p-4 border border-green-100 mb-6">
            <p className="text-xs font-semibold text-green-700 mb-2">AI 实际回复内容</p>
            <p className="text-gray-700 text-sm leading-relaxed">{aiReply}</p>
          </div>
        )}

        {/* 详细日志 */}
        <div className="bg-gray-900 rounded-xl p-4">
          <p className="text-xs font-semibold text-gray-400 mb-2">详细日志</p>
          <div className="space-y-1 max-h-60 overflow-y-auto">
            {rawLog.length === 0 ? (
              <p className="text-gray-600 text-xs">等待检测...</p>
            ) : (
              rawLog.map((line, i) => (
                <p key={i} className="text-green-400 text-xs font-mono">{line}</p>
              ))
            )}
          </div>
        </div>

        {/* 重新检测 */}
        {done && (
          <button
            onClick={() => window.location.reload()}
            className="mt-6 w-full bg-blue-600 text-white rounded-xl py-3 text-sm font-medium hover:bg-blue-700"
          >
            重新检测
          </button>
        )}
      </div>
    </div>
  );
}

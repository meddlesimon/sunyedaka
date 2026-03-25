import express from 'express';
import cors from 'cors';
import path from 'path';
import { initDatabase } from './database/init';
import authRoutes from './routes/auth';
import employeeRoutes from './routes/employees';
import attendanceRoutes from './routes/attendance';
import settingsRoutes from './routes/settings';
import feishuRoutes from './routes/feishu';
import wechatRoutes from './routes/wechat';
import { startCronJobs } from './utils/cron';

const app = express();
const PORT = parseInt(process.env.PORT || '8080', 10);

app.set('trust proxy', true);
app.use(cors());
app.use(express.json());

// 调试接口：查看后端实际读到的客户端 IP
app.get('/api/myip', (req, res) => {
  const clientIp =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    '';
  res.json({ ip: clientIp.replace('::ffff:', ''), headers: req.headers });
});

// WebRTC 调试页面
app.get('/webrtc-debug', (_req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>WebRTC IP 调试工具</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0f172a; color: #e2e8f0; min-height: 100vh; padding: 24px; }
  h1 { font-size: 20px; font-weight: 700; color: #38bdf8; margin-bottom: 24px; }
  .card { background: #1e293b; border-radius: 12px; padding: 20px; margin-bottom: 16px; border: 1px solid #334155; }
  .card-title { font-size: 13px; font-weight: 600; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 12px; }
  .ip-item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; background: #0f172a; border-radius: 8px; margin-bottom: 8px; font-family: monospace; font-size: 14px; }
  .ip-item.match { background: #052e16; border: 1px solid #16a34a; }
  .badge { font-size: 11px; padding: 2px 8px; border-radius: 99px; font-weight: 600; white-space: nowrap; }
  .badge-ipv6 { background: #1d4ed8; color: #bfdbfe; }
  .badge-ipv4 { background: #92400e; color: #fde68a; }
  .badge-match { background: #15803d; color: #bbf7d0; }
  .badge-server { background: #7e22ce; color: #e9d5ff; }
  .server-ip { font-family: monospace; font-size: 16px; font-weight: 700; color: #a78bfa; }
  .status { font-size: 13px; color: #64748b; margin-top: 8px; }
  .status.ok { color: #4ade80; }
  .status.warn { color: #fb923c; }
  button { background: #0ea5e9; color: white; border: none; padding: 10px 20px; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer; margin-top: 12px; }
  button:hover { background: #0284c7; }
  pre { font-size: 11px; color: #64748b; overflow-x: auto; white-space: pre-wrap; word-break: break-all; }
  .divider { border: none; border-top: 1px solid #334155; margin: 8px 0; }
</style>
</head>
<body>
<h1>🔍 WebRTC IP 调试工具</h1>

<div class="card">
  <div class="card-title">服务端看到的客户端 IP</div>
  <div class="server-ip" id="server-ip">加载中...</div>
  <div class="status" id="server-status"></div>
</div>

<div class="card">
  <div class="card-title">WebRTC 采集到的本地 IP</div>
  <div id="webrtc-ips"><div class="status">采集中...</div></div>
  <button onclick="collectIPs()">重新采集</button>
</div>

<div class="card">
  <div class="card-title">打卡 IP 匹配结果</div>
  <div id="match-result" class="status">等待采集...</div>
</div>

<div class="card">
  <div class="card-title">完整请求头（供调试）</div>
  <pre id="headers">加载中...</pre>
</div>

<script>
const TARGET_PREFIX = '240e:37d:2137:a4ba';

async function fetchServerIP() {
  try {
    const res = await fetch('/api/myip');
    const data = await res.json();
    document.getElementById('server-ip').textContent = data.ip || '未知';
    document.getElementById('headers').textContent = JSON.stringify(data.headers, null, 2);
    const status = document.getElementById('server-status');
    if (data.ip && data.ip.includes(':')) {
      status.className = 'status ok';
      status.textContent = '✅ 服务端看到了 IPv6 地址';
    } else {
      status.className = 'status warn';
      status.textContent = '⚠️ 服务端只看到 IPv4，打卡需靠 WebRTC 采集 IPv6';
    }
  } catch(e) {
    document.getElementById('server-ip').textContent = '请求失败: ' + e.message;
  }
}

function collectIPs() {
  const container = document.getElementById('webrtc-ips');
  const matchResult = document.getElementById('match-result');
  container.innerHTML = '<div class="status">采集中...</div>';
  matchResult.textContent = '等待采集...';
  matchResult.className = 'status';

  const ips = new Set();
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] });
  pc.createDataChannel('');

  pc.onicecandidate = e => {
    if (!e.candidate) {
      pc.close();
      renderIPs(Array.from(ips));
      return;
    }
    // ICE candidate 格式: "candidate:xxx component proto priority IP port typ type ..."
    // 第5个字段（index=4）就是 IP 地址
    const parts = e.candidate.candidate.split(' ');
    const ip = parts[4];
    if (ip && ip !== '0.0.0.0' && !ip.startsWith('0:') && !ip.endsWith('.local')) {
      ips.add(ip);
    }
  };

  pc.createOffer().then(o => pc.setLocalDescription(o));

  setTimeout(() => {
    pc.close();
    renderIPs(Array.from(ips));
  }, 5000);
}

function renderIPs(ips) {
  const container = document.getElementById('webrtc-ips');
  const matchResult = document.getElementById('match-result');

  if (!ips.length) {
    container.innerHTML = '<div class="status warn">⚠️ 未采集到任何 IP，可能被浏览器阻止</div>';
    return;
  }

  let html = '';
  let matchedIP = null;

  ips.forEach(ip => {
    const isIPv6 = ip.includes(':');
    const isMatch = ip.toLowerCase().startsWith(TARGET_PREFIX.toLowerCase());
    if (isMatch) matchedIP = ip;
    html += \`<div class="ip-item \${isMatch ? 'match' : ''}">
      <span class="badge \${isIPv6 ? 'badge-ipv6' : 'badge-ipv4'}">\${isIPv6 ? 'IPv6' : 'IPv4'}</span>
      <span>\${ip}</span>
      \${isMatch ? '<span class="badge badge-match">✅ 匹配公司Wi-Fi</span>' : ''}
    </div>\`;
  });

  container.innerHTML = html;

  if (matchedIP) {
    matchResult.className = 'status ok';
    matchResult.textContent = '✅ 找到匹配 IP：' + matchedIP + ' — 打卡应该可以成功';
  } else {
    matchResult.className = 'status warn';
    matchResult.textContent = '❌ 未找到前缀为 ' + TARGET_PREFIX + ' 的 IPv6 地址 — 打卡可能会失败';
  }
}

fetchServerIP();
collectIPs();
</script>
</body>
</html>`);
});

// 网络诊断页面 - 用于在飞书/微信中测试 IPv6 识别
app.get('/network-test', (req, res) => {
  const clientIp =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    '';
  const cleanIp = clientIp.replace('::ffff:', '');

  res.send(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<title>网络诊断工具</title>
<style>
  :root {
    --bg-primary: #0a0e1a;
    --bg-card: #111827;
    --bg-card-hover: #1a2332;
    --bg-tag: #1e293b;
    --border: #1e293b;
    --border-active: #3b82f6;
    --text-primary: #f1f5f9;
    --text-secondary: #94a3b8;
    --text-muted: #64748b;
    --accent-blue: #3b82f6;
    --accent-cyan: #06b6d4;
    --accent-green: #10b981;
    --accent-orange: #f59e0b;
    --accent-red: #ef4444;
    --accent-purple: #8b5cf6;
    --gradient-blue: linear-gradient(135deg, #3b82f6, #06b6d4);
    --gradient-green: linear-gradient(135deg, #10b981, #34d399);
    --gradient-orange: linear-gradient(135deg, #f59e0b, #fb923c);
    --gradient-red: linear-gradient(135deg, #ef4444, #f87171);
    --gradient-purple: linear-gradient(135deg, #8b5cf6, #a78bfa);
  }

  * { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, sans-serif;
    background: var(--bg-primary);
    color: var(--text-primary);
    min-height: 100vh;
    padding: 16px;
    -webkit-font-smoothing: antialiased;
  }

  .header {
    text-align: center;
    padding: 24px 0 20px;
  }

  .header-icon {
    font-size: 40px;
    margin-bottom: 8px;
    display: block;
  }

  .header h1 {
    font-size: 22px;
    font-weight: 700;
    background: var(--gradient-blue);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
    margin-bottom: 4px;
  }

  .header p {
    font-size: 13px;
    color: var(--text-muted);
  }

  .card {
    background: var(--bg-card);
    border-radius: 16px;
    padding: 18px;
    margin-bottom: 14px;
    border: 1px solid var(--border);
    transition: all 0.3s ease;
    position: relative;
    overflow: hidden;
  }

  .card::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 3px;
    border-radius: 16px 16px 0 0;
    opacity: 0.8;
  }

  .card.blue::before { background: var(--gradient-blue); }
  .card.green::before { background: var(--gradient-green); }
  .card.orange::before { background: var(--gradient-orange); }
  .card.purple::before { background: var(--gradient-purple); }

  .card-header {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 14px;
  }

  .card-icon {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    flex-shrink: 0;
  }

  .card-icon.blue { background: rgba(59,130,246,0.15); }
  .card-icon.green { background: rgba(16,185,129,0.15); }
  .card-icon.orange { background: rgba(245,158,11,0.15); }
  .card-icon.purple { background: rgba(139,92,246,0.15); }

  .card-title {
    font-size: 15px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .card-subtitle {
    font-size: 11px;
    color: var(--text-muted);
    margin-top: 2px;
  }

  .info-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    background: var(--bg-primary);
    border-radius: 10px;
    margin-bottom: 8px;
  }

  .info-label {
    font-size: 13px;
    color: var(--text-secondary);
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .info-value {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary);
    font-family: 'SF Mono', 'Fira Code', monospace;
    word-break: break-all;
    text-align: right;
    max-width: 60%;
  }

  .badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    font-weight: 600;
    padding: 3px 10px;
    border-radius: 99px;
    white-space: nowrap;
  }

  .badge-ipv6 { background: rgba(59,130,246,0.15); color: #60a5fa; }
  .badge-ipv4 { background: rgba(245,158,11,0.15); color: #fbbf24; }
  .badge-success { background: rgba(16,185,129,0.15); color: #34d399; }
  .badge-warning { background: rgba(245,158,11,0.15); color: #fbbf24; }
  .badge-error { background: rgba(239,68,68,0.15); color: #f87171; }
  .badge-info { background: rgba(139,92,246,0.15); color: #a78bfa; }

  .badge-wechat { background: rgba(7,193,96,0.15); color: #07c160; }
  .badge-feishu { background: rgba(59,130,246,0.15); color: #3370ff; }
  .badge-browser { background: rgba(148,163,184,0.15); color: #94a3b8; }

  .ip-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    background: var(--bg-primary);
    border-radius: 10px;
    margin-bottom: 8px;
    font-family: 'SF Mono', 'Fira Code', monospace;
    font-size: 13px;
    transition: all 0.2s;
  }

  .ip-item.match {
    background: rgba(16,185,129,0.1);
    border: 1px solid rgba(16,185,129,0.3);
  }

  .ip-text { flex: 1; word-break: break-all; }

  .status-block {
    padding: 14px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 14px;
    font-weight: 500;
  }

  .status-block.success {
    background: rgba(16,185,129,0.1);
    border: 1px solid rgba(16,185,129,0.25);
    color: #34d399;
  }

  .status-block.warning {
    background: rgba(245,158,11,0.1);
    border: 1px solid rgba(245,158,11,0.25);
    color: #fbbf24;
  }

  .status-block.error {
    background: rgba(239,68,68,0.1);
    border: 1px solid rgba(239,68,68,0.25);
    color: #f87171;
  }

  .status-block.loading {
    background: rgba(59,130,246,0.1);
    border: 1px solid rgba(59,130,246,0.25);
    color: #60a5fa;
  }

  .status-icon { font-size: 20px; flex-shrink: 0; }

  button {
    width: 100%;
    padding: 14px;
    border-radius: 12px;
    border: none;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin-top: 14px;
    background: var(--gradient-blue);
    color: white;
  }

  button:active { transform: scale(0.98); opacity: 0.9; }

  .loading-spinner {
    display: inline-block;
    width: 16px;
    height: 16px;
    border: 2px solid rgba(255,255,255,0.3);
    border-top-color: white;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin { to { transform: rotate(360deg); } }

  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .card { animation: fadeIn 0.4s ease forwards; }
  .card:nth-child(2) { animation-delay: 0.05s; }
  .card:nth-child(3) { animation-delay: 0.1s; }
  .card:nth-child(4) { animation-delay: 0.15s; }
  .card:nth-child(5) { animation-delay: 0.2s; }

  .detail-toggle {
    font-size: 12px;
    color: var(--text-muted);
    text-align: center;
    padding: 8px;
    cursor: pointer;
    margin-top: 4px;
  }

  .detail-content {
    display: none;
    padding: 12px;
    background: var(--bg-primary);
    border-radius: 10px;
    margin-top: 8px;
    font-size: 11px;
    color: var(--text-muted);
    font-family: 'SF Mono', monospace;
    word-break: break-all;
    white-space: pre-wrap;
    max-height: 200px;
    overflow-y: auto;
  }

  .detail-content.show { display: block; }

  .timestamp {
    text-align: center;
    font-size: 11px;
    color: var(--text-muted);
    padding: 16px 0 8px;
  }
</style>
</head>
<body>

<div class="header">
  <span class="header-icon">🌐</span>
  <h1>网络诊断工具</h1>
  <p>检测 IPv6 连接 · 适配飞书 / 微信</p>
</div>

<!-- 浏览器环境 -->
<div class="card purple">
  <div class="card-header">
    <div class="card-icon purple">📱</div>
    <div>
      <div class="card-title">浏览器环境</div>
      <div class="card-subtitle">识别当前运行环境</div>
    </div>
  </div>
  <div class="info-row">
    <span class="info-label">运行环境</span>
    <span id="browser-env" class="badge badge-browser">检测中...</span>
  </div>
  <div class="info-row">
    <span class="info-label">UA 标识</span>
    <span id="browser-ua" class="info-value" style="font-size:11px;">-</span>
  </div>
</div>

<!-- 服务端检测 -->
<div class="card blue">
  <div class="card-header">
    <div class="card-icon blue">🖥️</div>
    <div>
      <div class="card-title">服务端检测</div>
      <div class="card-subtitle">服务器直接读取的客户端 IP</div>
    </div>
  </div>
  <div id="server-ip-section">
    <div class="info-row">
      <span class="info-label">客户端 IP</span>
      <span id="server-ip" class="info-value">${cleanIp || '未知'}</span>
    </div>
    <div class="info-row">
      <span class="info-label">IP 类型</span>
      <span id="server-ip-type" class="badge">${cleanIp.includes(':') ? '<span class="badge badge-ipv6">IPv6</span>' : '<span class="badge badge-ipv4">IPv4</span>'}</span>
    </div>
    <div id="server-match-row" class="info-row" style="display:none;">
      <span class="info-label">公司匹配</span>
      <span id="server-match" class="badge"></span>
    </div>
  </div>
  <div class="detail-toggle" onclick="toggleDetail('server-headers')">▼ 查看完整请求头</div>
  <div id="server-headers" class="detail-content"></div>
</div>

<!-- 第三方 API 检测 -->
<div class="card green">
  <div class="card-header">
    <div class="card-icon green">🌍</div>
    <div>
      <div class="card-title">公网 IPv6 检测</div>
      <div class="card-subtitle">通过第三方 API 检测（不依赖 WebRTC）</div>
    </div>
  </div>
  <div id="api-result">
    <div class="status-block loading">
      <span class="status-icon"><div class="loading-spinner"></div></span>
      <span>正在检测公网 IPv6 地址...</span>
    </div>
  </div>
</div>

<!-- WebRTC 采集 -->
<div class="card orange">
  <div class="card-header">
    <div class="card-icon orange">📡</div>
    <div>
      <div class="card-title">WebRTC 本地 IP 采集</div>
      <div class="card-subtitle">通过 STUN 服务器采集（部分浏览器可能限制）</div>
    </div>
  </div>
  <div id="webrtc-result">
    <div class="status-block loading">
      <span class="status-icon"><div class="loading-spinner"></div></span>
      <span>正在通过 WebRTC 采集...</span>
    </div>
  </div>
</div>

<!-- 综合诊断结果 -->
<div class="card" style="border-color: var(--border-active);">
  <div class="card-header">
    <div class="card-icon" style="background:rgba(59,130,246,0.15);">🎯</div>
    <div>
      <div class="card-title">综合诊断结果</div>
      <div class="card-subtitle">公司 IPv6 前缀: 240e:37d:2137:a4ba</div>
    </div>
  </div>
  <div id="final-result">
    <div class="status-block loading">
      <span class="status-icon"><div class="loading-spinner"></div></span>
      <span>等待所有检测完成...</span>
    </div>
  </div>
</div>

<button onclick="runAllTests()">🔄 重新检测</button>

<div class="timestamp" id="timestamp"></div>

<script>
const TARGET_PREFIX = '240e:37d:2137:a4ba';
const SERVER_IP = '${cleanIp}';
let apiIPv6 = null;
let webrtcIPs = [];
let testsCompleted = 0;
const TOTAL_TESTS = 2; // API + WebRTC

// ===== 浏览器环境识别 =====
function detectBrowser() {
  const ua = navigator.userAgent;
  const envEl = document.getElementById('browser-env');
  const uaEl = document.getElementById('browser-ua');

  uaEl.textContent = ua;

  if (/Lark|Feishu/i.test(ua)) {
    envEl.className = 'badge badge-feishu';
    envEl.textContent = '🔵 飞书内置浏览器';
  } else if (/MicroMessenger/i.test(ua)) {
    envEl.className = 'badge badge-wechat';
    envEl.textContent = '🟢 微信内置浏览器';
  } else if (/DingTalk/i.test(ua)) {
    envEl.className = 'badge badge-info';
    envEl.textContent = '🔷 钉钉内置浏览器';
  } else if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) {
    envEl.className = 'badge badge-browser';
    envEl.textContent = '🧭 Safari 浏览器';
  } else if (/Chrome/i.test(ua)) {
    envEl.className = 'badge badge-browser';
    envEl.textContent = '🌐 Chrome 浏览器';
  } else {
    envEl.className = 'badge badge-browser';
    envEl.textContent = '🌐 其他浏览器';
  }
}

// ===== 服务端 IP 匹配检查 =====
function checkServerIP() {
  const matchRow = document.getElementById('server-match-row');
  const matchEl = document.getElementById('server-match');
  const headersEl = document.getElementById('server-headers');

  // 获取完整请求头
  fetch('/api/myip')
    .then(r => r.json())
    .then(data => {
      headersEl.textContent = JSON.stringify(data.headers, null, 2);

      if (SERVER_IP && SERVER_IP.includes(':')) {
        matchRow.style.display = 'flex';
        if (SERVER_IP.toLowerCase().startsWith(TARGET_PREFIX.toLowerCase())) {
          matchEl.className = 'badge badge-success';
          matchEl.textContent = '✅ 匹配公司网络';
        } else {
          matchEl.className = 'badge badge-warning';
          matchEl.textContent = '⚠️ IPv6 但非公司前缀';
        }
      }
    })
    .catch(() => {
      headersEl.textContent = '获取失败';
    });
}

// ===== 第三方 API 检测 =====
async function checkAPIv6() {
  const container = document.getElementById('api-result');

  // 尝试多个纯 IPv6 API
  const apis = [
    { name: 'ipify (v6)', url: 'https://api6.ipify.org?format=json', parse: d => d.ip },
    { name: 'ident.me (v6)', url: 'https://v6.ident.me/', parse: d => d },
  ];

  let found = false;

  for (const api of apis) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(api.url, { signal: controller.signal });
      clearTimeout(timeout);

      let ip;
      if (api.url.includes('ipify')) {
        const data = await res.json();
        ip = api.parse(data);
      } else {
        const text = await res.text();
        ip = text.trim();
      }

      if (ip && ip.includes(':')) {
        apiIPv6 = ip;
        const isMatch = ip.toLowerCase().startsWith(TARGET_PREFIX.toLowerCase());
        found = true;

        container.innerHTML = \`
          <div class="ip-item \${isMatch ? 'match' : ''}">
            <span class="badge badge-ipv6">IPv6</span>
            <span class="ip-text">\${ip}</span>
            \${isMatch ? '<span class="badge badge-success">匹配</span>' : ''}
          </div>
          <div class="status-block \${isMatch ? 'success' : 'warning'}" style="margin-top:8px;">
            <span class="status-icon">\${isMatch ? '✅' : 'ℹ️'}</span>
            <span>\${isMatch ? '公网 IPv6 匹配公司网络！' : '检测到公网 IPv6，但非公司前缀'}</span>
          </div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:6px;padding:0 4px;">来源: \${api.name}</div>
        \`;
        break;
      }
    } catch(e) {
      // 继续尝试下一个 API
    }
  }

  if (!found) {
    container.innerHTML = \`
      <div class="status-block warning">
        <span class="status-icon">⚠️</span>
        <span>未检测到公网 IPv6（可能当前网络不支持 IPv6 出口，或 API 被拦截）</span>
      </div>
    \`;
  }

  testsCompleted++;
  if (testsCompleted >= TOTAL_TESTS) updateFinalResult();
}

// ===== WebRTC 采集 =====
function collectWebRTC() {
  const container = document.getElementById('webrtc-result');
  let ips = new Set();
  let pcClosed = false;

  try {
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    });
    pc.createDataChannel('');

    pc.onicecandidate = e => {
      if (!e.candidate) {
        if (!pcClosed) { pcClosed = true; pc.close(); renderWebRTC(Array.from(ips)); }
        return;
      }
      const parts = e.candidate.candidate.split(' ');
      const ip = parts[4];
      if (ip && ip !== '0.0.0.0' && !ip.startsWith('0:') && !ip.endsWith('.local')) {
        ips.add(ip);
      }
    };

    pc.createOffer().then(o => pc.setLocalDescription(o)).catch(() => {
      container.innerHTML = '<div class="status-block error"><span class="status-icon">❌</span><span>WebRTC 不可用（当前浏览器可能不支持）</span></div>';
      testsCompleted++;
      if (testsCompleted >= TOTAL_TESTS) updateFinalResult();
    });

    setTimeout(() => {
      if (!pcClosed) { pcClosed = true; pc.close(); renderWebRTC(Array.from(ips)); }
    }, 6000);

  } catch(e) {
    container.innerHTML = \`
      <div class="status-block error">
        <span class="status-icon">❌</span>
        <span>WebRTC 初始化失败: \${e.message}</span>
      </div>
    \`;
    testsCompleted++;
    if (testsCompleted >= TOTAL_TESTS) updateFinalResult();
  }
}

function renderWebRTC(ips) {
  const container = document.getElementById('webrtc-result');
  webrtcIPs = ips;

  if (!ips.length) {
    container.innerHTML = \`
      <div class="status-block warning">
        <span class="status-icon">⚠️</span>
        <span>未采集到 IP（当前浏览器可能限制了 WebRTC，或需要用户授权）</span>
      </div>
    \`;
  } else {
    let html = '';
    ips.forEach(ip => {
      const isIPv6 = ip.includes(':');
      const isMatch = ip.toLowerCase().startsWith(TARGET_PREFIX.toLowerCase());
      html += \`
        <div class="ip-item \${isMatch ? 'match' : ''}">
          <span class="badge \${isIPv6 ? 'badge-ipv6' : 'badge-ipv4'}">\${isIPv6 ? 'IPv6' : 'IPv4'}</span>
          <span class="ip-text">\${ip}</span>
          \${isMatch ? '<span class="badge badge-success">匹配</span>' : ''}
        </div>
      \`;
    });
    container.innerHTML = html;
  }

  testsCompleted++;
  if (testsCompleted >= TOTAL_TESTS) updateFinalResult();
}

// ===== 综合诊断 =====
function updateFinalResult() {
  const container = document.getElementById('final-result');

  // 从所有来源汇总检查
  const allIPs = [];
  if (SERVER_IP) allIPs.push({ ip: SERVER_IP, source: '服务端' });
  if (apiIPv6) allIPs.push({ ip: apiIPv6, source: '公网API' });
  webrtcIPs.forEach(ip => allIPs.push({ ip, source: 'WebRTC' }));

  const matchedIPs = allIPs.filter(item =>
    item.ip.includes(':') && item.ip.toLowerCase().startsWith(TARGET_PREFIX.toLowerCase())
  );

  const hasIPv6 = allIPs.some(item => item.ip.includes(':'));

  if (matchedIPs.length > 0) {
    const sources = matchedIPs.map(m => m.source).join('、');
    container.innerHTML = \`
      <div class="status-block success">
        <span class="status-icon">✅</span>
        <div>
          <div style="font-weight:600;margin-bottom:4px;">已识别公司 IPv6 地址</div>
          <div style="font-size:12px;opacity:0.8;">通过 \${sources} 检测 · 匹配前缀 \${TARGET_PREFIX}</div>
          <div style="font-size:12px;opacity:0.8;margin-top:2px;">IP: \${matchedIPs[0].ip}</div>
        </div>
      </div>
    \`;
  } else if (hasIPv6) {
    const ipv6Items = allIPs.filter(i => i.ip.includes(':'));
    container.innerHTML = \`
      <div class="status-block warning">
        <span class="status-icon">⚠️</span>
        <div>
          <div style="font-weight:600;margin-bottom:4px;">检测到 IPv6 但不匹配公司前缀</div>
          <div style="font-size:12px;opacity:0.8;">期望前缀: \${TARGET_PREFIX}</div>
          <div style="font-size:12px;opacity:0.8;margin-top:2px;">实际: \${ipv6Items.map(i => i.ip + '(' + i.source + ')').join(', ')}</div>
        </div>
      </div>
    \`;
  } else {
    container.innerHTML = \`
      <div class="status-block error">
        <span class="status-icon">❌</span>
        <div>
          <div style="font-weight:600;margin-bottom:4px;">未检测到任何 IPv6 地址</div>
          <div style="font-size:12px;opacity:0.8;">当前网络可能不支持 IPv6，或所有检测方式均被限制</div>
        </div>
      </div>
    \`;
  }
}

// ===== 工具函数 =====
function toggleDetail(id) {
  const el = document.getElementById(id);
  el.classList.toggle('show');
}

function updateTimestamp() {
  const now = new Date();
  document.getElementById('timestamp').textContent =
    '检测时间: ' + now.toLocaleString('zh-CN', { hour12: false });
}

// ===== 运行所有测试 =====
function runAllTests() {
  testsCompleted = 0;
  apiIPv6 = null;
  webrtcIPs = [];

  // 重置 UI
  document.getElementById('api-result').innerHTML = '<div class="status-block loading"><span class="status-icon"><div class="loading-spinner"></div></span><span>正在检测公网 IPv6 地址...</span></div>';
  document.getElementById('webrtc-result').innerHTML = '<div class="status-block loading"><span class="status-icon"><div class="loading-spinner"></div></span><span>正在通过 WebRTC 采集...</span></div>';
  document.getElementById('final-result').innerHTML = '<div class="status-block loading"><span class="status-icon"><div class="loading-spinner"></div></span><span>等待所有检测完成...</span></div>';

  detectBrowser();
  checkServerIP();
  checkAPIv6();
  collectWebRTC();
  updateTimestamp();
}

// 页面加载后自动运行
runAllTests();
</script>
</body>
</html>`);
});

// API 路由
app.use('/api/auth', authRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/feishu', feishuRoutes);
app.use('/api/wechat', wechatRoutes);

// 健康检查
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
// 托管前端静态文件
const distPath = path.join(__dirname, '../frontend-dist');

// ⚡ 微信快速跳转（必须在 express.static 之前，否则 index.html 会被 static 直接返回）
const WECHAT_APPID = process.env.WECHAT_APPID || 'wx218dc6cca1d33a7c';
app.get(['/', '/wechat-entry'], (req, res) => {
  const ua = req.headers['user-agent'] || '';
  const isWeChat = /MicroMessenger/i.test(ua);
  const hasParams = req.query.token || req.query.openid || req.query.error || req.query.bind;

  // 检查 cookie 中是否有 logged_in 标记
  const cookieStr = req.headers.cookie || '';
  const hasLoginCookie = cookieStr.includes('logged_in=1');

  // 已登录用户 或 带回调参数 → 直接返回前端 HTML
  if (hasLoginCookie || hasParams) {
    return res.sendFile(path.join(distPath, 'index.html'));
  }

  // 微信环境 + 首次用户 → 直接 302 到微信授权（跳过 JS 加载）
  if (isWeChat) {
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers.host || 'daka.sunyeupupup.com';
    const redirectUri = encodeURIComponent(`${protocol}://${host}/api/wechat/redirect`);
    const authUrl = `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${WECHAT_APPID}&redirect_uri=${redirectUri}&response_type=code&scope=snsapi_base&state=STATE#wechat_redirect`;
    return res.redirect(authUrl);
  }

  // 非微信环境 → 返回前端 SPA
  res.sendFile(path.join(distPath, 'index.html'));
});

// 静态文件（JS/CSS/图片等，不会匹配 / 了因为上面已经处理）
app.use(express.static(distPath));

// 兜底：所有未匹配的路由返回 SPA
app.get('*', (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

// 初始化
initDatabase();
startCronJobs();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 服务已启动: http://0.0.0.0:${PORT}`);
});

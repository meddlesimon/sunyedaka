"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const path_1 = __importDefault(require("path"));
const init_1 = require("./database/init");
const auth_1 = __importDefault(require("./routes/auth"));
const employees_1 = __importDefault(require("./routes/employees"));
const attendance_1 = __importDefault(require("./routes/attendance"));
const settings_1 = __importDefault(require("./routes/settings"));
const feishu_1 = __importDefault(require("./routes/feishu"));
const cron_1 = require("./utils/cron");
const app = (0, express_1.default)();
const PORT = parseInt(process.env.PORT || '8080', 10);
app.set('trust proxy', true);
app.use((0, cors_1.default)());
app.use(express_1.default.json());
// 调试接口：查看后端实际读到的客户端 IP
app.get('/api/myip', (req, res) => {
    const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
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
const TARGET_PREFIX = '240e:379:204c:168a';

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
// API 路由
app.use('/api/auth', auth_1.default);
app.use('/api/employees', employees_1.default);
app.use('/api/attendance', attendance_1.default);
app.use('/api/settings', settings_1.default);
app.use('/api/feishu', feishu_1.default);
// 健康检查
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
// 托管前端静态文件
// __dirname = /app/dist, frontend-dist = /app/frontend-dist
const distPath = path_1.default.join(__dirname, '../frontend-dist');
app.use(express_1.default.static(distPath));
app.get('*', (_req, res) => {
    res.sendFile(path_1.default.join(distPath, 'index.html'));
});
// 初始化
(0, init_1.initDatabase)();
(0, cron_1.startCronJobs)();
app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 服务已启动: http://0.0.0.0:${PORT}`);
});

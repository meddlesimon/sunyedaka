import express from 'express';
import cors from 'cors';
import path from 'path';
import { initDatabase } from './database/init';
import authRoutes from './routes/auth';
import employeeRoutes from './routes/employees';
import attendanceRoutes from './routes/attendance';
import settingsRoutes from './routes/settings';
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

// API 路由
app.use('/api/auth', authRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/settings', settingsRoutes);

// 健康检查
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

// 托管前端静态文件
// __dirname = /app/dist, frontend-dist = /app/frontend-dist
const distPath = path.join(__dirname, '../frontend-dist');
app.use(express.static(distPath));
app.get('*', (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

// 初始化
initDatabase();
startCronJobs();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 服务已启动: http://0.0.0.0:${PORT}`);
});

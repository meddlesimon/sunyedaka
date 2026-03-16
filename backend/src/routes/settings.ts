import { Router, Response } from 'express';
import { db } from '../database/init';
import { authMiddleware, adminOnly, AuthRequest } from '../middleware/auth';

const router = Router();

router.get('/', authMiddleware, adminOnly, (_req: AuthRequest, res: Response) => {
  const rows = db.prepare('SELECT key, value FROM settings').all() as any[];
  const result: Record<string, any> = {};
  for (const row of rows) {
    try {
      result[row.key] = JSON.parse(row.value);
    } catch {
      result[row.key] = row.value;
    }
  }
  res.json(result);
});

router.put('/ip-ranges', authMiddleware, adminOnly, (req: AuthRequest, res: Response) => {
  const { ranges } = req.body;
  if (!Array.isArray(ranges)) {
    return res.status(400).json({ error: 'ranges 必须是数组' });
  }
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
    'allowed_ip_ranges',
    JSON.stringify(ranges)
  );
  res.json({ success: true, ranges });
});

// 获取 Wi-Fi 白名单
router.get('/wifi', authMiddleware, adminOnly, (_req: AuthRequest, res: Response) => {
  const ssidRow = db.prepare("SELECT value FROM settings WHERE key = 'allowed_wifi_ssids'").get() as any;
  const bssidRow = db.prepare("SELECT value FROM settings WHERE key = 'allowed_wifi_bssids'").get() as any;
  res.json({
    ssids: ssidRow ? JSON.parse(ssidRow.value) : [],
    bssids: bssidRow ? JSON.parse(bssidRow.value) : [],
  });
});

// 更新 Wi-Fi 白名单
router.put('/wifi', authMiddleware, adminOnly, (req: AuthRequest, res: Response) => {
  const { ssids, bssids } = req.body;
  if (!Array.isArray(ssids) || !Array.isArray(bssids)) {
    return res.status(400).json({ error: 'ssids 和 bssids 必须是数组' });
  }
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
    'allowed_wifi_ssids',
    JSON.stringify(ssids)
  );
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
    'allowed_wifi_bssids',
    JSON.stringify(bssids)
  );
  res.json({ success: true, ssids, bssids });
});

export default router;

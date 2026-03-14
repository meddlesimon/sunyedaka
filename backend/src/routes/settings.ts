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

export default router;

import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../database/init';
import { authMiddleware, adminOnly, superAdminOnly, AuthRequest } from '../middleware/auth';

const router = Router();

// 获取所有员工（管理员）
router.get('/', authMiddleware, adminOnly, (_req: AuthRequest, res: Response) => {
  const employees = db
    .prepare(
      "SELECT id, username, name, role, checkin_time, shift_times, wechat_openid, created_at FROM users WHERE role = 'employee' ORDER BY created_at DESC"
    )
    .all();
  res.json(employees);
});

// 创建员工（管理员）
router.post('/', authMiddleware, adminOnly, (req: AuthRequest, res: Response) => {
  const { username, password, name, checkin_time, shift_times } = req.body;
  if (!username || !password || !name) {
    return res.status(400).json({ error: '用户名、密码、姓名不能为空' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    return res.status(409).json({ error: '用户名已存在' });
  }

  const hash = bcrypt.hashSync(password, 10);
  // shift_times 优先，兼容旧 checkin_time
  let shiftTimesVal = '[]';
  if (shift_times && Array.isArray(shift_times) && shift_times.length > 0) {
    shiftTimesVal = JSON.stringify(shift_times);
  } else if (checkin_time) {
    shiftTimesVal = JSON.stringify([checkin_time]);
  }

  const result = db
    .prepare(
      "INSERT INTO users (username, password_hash, name, role, checkin_time, shift_times) VALUES (?, ?, ?, 'employee', ?, ?)"
    )
    .run(username, hash, name, checkin_time || '09:00', shiftTimesVal) as any;

  res.json({
    id: result.lastInsertRowid,
    username,
    name,
    checkin_time: checkin_time || '09:00',
    shift_times: shiftTimesVal,
  });
});

// 更新员工（管理员）
router.put('/:id', authMiddleware, adminOnly, (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const { name, checkin_time, shift_times, password } = req.body;

  const user = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'employee'").get(id);
  if (!user) return res.status(404).json({ error: '员工不存在' });

  let shiftTimesVal = '[]';
  if (shift_times && Array.isArray(shift_times) && shift_times.length > 0) {
    shiftTimesVal = JSON.stringify(shift_times);
  } else if (checkin_time) {
    shiftTimesVal = JSON.stringify([checkin_time]);
  }

  if (password) {
    const hash = bcrypt.hashSync(password, 10);
    db.prepare('UPDATE users SET name = ?, checkin_time = ?, shift_times = ?, password_hash = ? WHERE id = ?').run(
      name, checkin_time || '09:00', shiftTimesVal, hash, id
    );
  } else {
    db.prepare('UPDATE users SET name = ?, checkin_time = ?, shift_times = ? WHERE id = ?').run(
      name, checkin_time || '09:00', shiftTimesVal, id
    );
  }

  res.json({ success: true });
});

// 删除员工（管理员）
router.delete('/:id', authMiddleware, superAdminOnly, (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const user = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'employee'").get(id);
  if (!user) return res.status(404).json({ error: '员工不存在' });

  // 删除迟到申请
  db.prepare(`
    DELETE FROM late_applications WHERE record_id IN (
      SELECT id FROM attendance_records WHERE user_id = ?
    )
  `).run(id);
  db.prepare('DELETE FROM attendance_records WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ success: true });
});

// 获取个人信息（员工自用）
router.get('/me', authMiddleware, (req: AuthRequest, res: Response) => {
  const user = db
    .prepare('SELECT id, username, name, role, checkin_time, shift_times FROM users WHERE id = ?')
    .get(req.user!.id) as any;
  res.json(user);
});

export default router;

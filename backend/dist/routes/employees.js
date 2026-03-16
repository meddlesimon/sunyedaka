"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const init_1 = require("../database/init");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
// 获取所有员工（管理员）
router.get('/', auth_1.authMiddleware, auth_1.adminOnly, (_req, res) => {
    const employees = init_1.db
        .prepare("SELECT id, username, name, role, checkin_time, shift_times, created_at FROM users WHERE role = 'employee' ORDER BY created_at DESC")
        .all();
    res.json(employees);
});
// 创建员工（管理员）
router.post('/', auth_1.authMiddleware, auth_1.adminOnly, (req, res) => {
    const { username, password, name, checkin_time, shift_times } = req.body;
    if (!username || !password || !name) {
        return res.status(400).json({ error: '用户名、密码、姓名不能为空' });
    }
    const existing = init_1.db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) {
        return res.status(409).json({ error: '用户名已存在' });
    }
    const hash = bcryptjs_1.default.hashSync(password, 10);
    // shift_times 优先，兼容旧 checkin_time
    let shiftTimesVal = '[]';
    if (shift_times && Array.isArray(shift_times) && shift_times.length > 0) {
        shiftTimesVal = JSON.stringify(shift_times);
    }
    else if (checkin_time) {
        shiftTimesVal = JSON.stringify([checkin_time]);
    }
    const result = init_1.db
        .prepare("INSERT INTO users (username, password_hash, name, role, checkin_time, shift_times) VALUES (?, ?, ?, 'employee', ?, ?)")
        .run(username, hash, name, checkin_time || '09:00', shiftTimesVal);
    res.json({
        id: result.lastInsertRowid,
        username,
        name,
        checkin_time: checkin_time || '09:00',
        shift_times: shiftTimesVal,
    });
});
// 更新员工（管理员）
router.put('/:id', auth_1.authMiddleware, auth_1.adminOnly, (req, res) => {
    const { id } = req.params;
    const { name, checkin_time, shift_times, password } = req.body;
    const user = init_1.db.prepare("SELECT id FROM users WHERE id = ? AND role = 'employee'").get(id);
    if (!user)
        return res.status(404).json({ error: '员工不存在' });
    let shiftTimesVal = '[]';
    if (shift_times && Array.isArray(shift_times) && shift_times.length > 0) {
        shiftTimesVal = JSON.stringify(shift_times);
    }
    else if (checkin_time) {
        shiftTimesVal = JSON.stringify([checkin_time]);
    }
    if (password) {
        const hash = bcryptjs_1.default.hashSync(password, 10);
        init_1.db.prepare('UPDATE users SET name = ?, checkin_time = ?, shift_times = ?, password_hash = ? WHERE id = ?').run(name, checkin_time || '09:00', shiftTimesVal, hash, id);
    }
    else {
        init_1.db.prepare('UPDATE users SET name = ?, checkin_time = ?, shift_times = ? WHERE id = ?').run(name, checkin_time || '09:00', shiftTimesVal, id);
    }
    res.json({ success: true });
});
// 删除员工（管理员）
router.delete('/:id', auth_1.authMiddleware, auth_1.adminOnly, (req, res) => {
    const { id } = req.params;
    const user = init_1.db.prepare("SELECT id FROM users WHERE id = ? AND role = 'employee'").get(id);
    if (!user)
        return res.status(404).json({ error: '员工不存在' });
    // 删除迟到申请
    init_1.db.prepare(`
    DELETE FROM late_applications WHERE record_id IN (
      SELECT id FROM attendance_records WHERE user_id = ?
    )
  `).run(id);
    init_1.db.prepare('DELETE FROM attendance_records WHERE user_id = ?').run(id);
    init_1.db.prepare('DELETE FROM users WHERE id = ?').run(id);
    res.json({ success: true });
});
// 获取个人信息（员工自用）
router.get('/me', auth_1.authMiddleware, (req, res) => {
    const user = init_1.db
        .prepare('SELECT id, username, name, role, checkin_time, shift_times FROM users WHERE id = ?')
        .get(req.user.id);
    res.json(user);
});
exports.default = router;

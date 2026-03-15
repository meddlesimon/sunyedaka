import { Router, Response } from 'express';
import { db } from '../database/init';
import { authMiddleware, adminOnly, AuthRequest } from '../middleware/auth';
import { isIpInRanges } from '../utils/ip';
import * as XLSX from 'xlsx';

const router = Router();

// 工具：解析班次时间数组
function parseShiftTimes(raw: any): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return arr.filter((s: any) => typeof s === 'string' && s.trim());
    return [];
  } catch {
    return [];
  }
}

// 工具：获取北京时间的 Date 对象
function getBeijingDate(): Date {
  // 服务器可能是 UTC 时区，统一转换为北京时间（UTC+8）
  const now = new Date();
  const offset = 8 * 60; // 北京时间 UTC+8，偏移分钟数
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60 * 1000;
  return new Date(utcMs + offset * 60 * 1000);
}

// 工具：将北京时间 Date 对象格式化为本地时间字符串（不带时区后缀，避免前端二次转换）
function formatBeijingTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// 工具：获取今天日期字符串（北京时间）
function getToday(): string {
  const bj = getBeijingDate();
  const y = bj.getFullYear();
  const m = String(bj.getMonth() + 1).padStart(2, '0');
  const d = String(bj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// 工具：将 "HH:MM" 转为当天的分钟数
function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

// 工具：找到最近且在窗口内的班次（提前30分钟~不限迟到），返回 { shift, isLate }
function findNearestShift(shiftTimes: string[], now: Date): { shift: string; isLate: boolean } | null {
  // now 必须是北京时间的 Date 对象
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let best: { shift: string; isLate: boolean; diff: number } | null = null;

  for (const shift of shiftTimes) {
    const shiftMinutes = timeToMinutes(shift);
    // 允许提前最多 30 分钟打卡
    const diffFromShift = nowMinutes - shiftMinutes; // 正=迟到, 负=提前
    if (diffFromShift < -30) continue; // 提前超过30分钟，不能打这个班次

    const absDiff = Math.abs(diffFromShift);
    if (!best || absDiff < best.diff) {
      best = { shift, isLate: diffFromShift > 0, diff: absDiff };
    }
  }
  return best ? { shift: best.shift, isLate: best.isLate } : null;
}

// 工具：校验 IPv6 地址是否属于公司 Wi-Fi（前 64 位匹配 240e:37d:2176:35ae）
function isCompanyIPv6(ip: string): boolean {
  // 公司 IPv6 前缀（前4组），允许各组补零后对比
  const COMPANY_PREFIX = ['240e', '037d', '2176', '35ae'];
  const lower = ip.toLowerCase().trim();
  // 仅处理完整 IPv6（含冒号），跳过 IPv4
  if (!lower.includes(':')) return false;
  // 去掉可能的 [] 包裹（如 [::1]）
  const clean = lower.replace(/^\[|\]$/g, '');
  const parts = clean.split(':');
  if (parts.length < 4) return false;
  // 对比前4组（左补零至4位后比较）
  for (let i = 0; i < 4; i++) {
    const a = parts[i].padStart(4, '0');
    const b = COMPANY_PREFIX[i];
    if (a !== b) return false;
  }
  return true;
}

// 工具：IP 检查
// clientIpFromBody: 前端通过 WebRTC 采集的本地 IPv6（可选），优先用于公司网络判断
function checkIp(req: AuthRequest, clientIpFromBody?: string): { ip: string; allowed: boolean; error?: string } {
  const serverSideIp =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    '';
  const serverIp = serverSideIp.replace('::ffff:', '');

  // 优先用前端 WebRTC 上报的本地 IPv6 做公司网络判断
  if (clientIpFromBody && isCompanyIPv6(clientIpFromBody)) {
    return { ip: clientIpFromBody, allowed: true };
  }

  // 兜底：服务端 IP 也尝试匹配（未来服务器支持 IPv6 时可用）
  if (isCompanyIPv6(serverIp)) {
    return { ip: serverIp, allowed: true };
  }

  // 没有检测到公司 Wi-Fi IPv6，拒绝打卡
  return {
    ip: clientIpFromBody || serverIp,
    allowed: false,
    error: '未检测到公司 Wi-Fi 网络，请连接公司 Wi-Fi 后再打卡',
  };
}

// ─── 员工打卡（多班次）────────────────────────────────────────────────────────
router.post('/checkin', authMiddleware, (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { shiftOverride, clientIp } = req.body; // clientIp: 前端 WebRTC 采集的本地 IPv6

  const ipResult = checkIp(req, clientIp);
  if (!ipResult.allowed) {
    return res.status(403).json({ error: ipResult.error });
  }

  const today = getToday();
  const now = getBeijingDate();

  // 获取员工班次时间池
  const user = db.prepare('SELECT shift_times, checkin_time FROM users WHERE id = ?').get(userId) as any;
  let shiftTimes = parseShiftTimes(user?.shift_times);
  // 兼容旧数据：如果没设置 shift_times，用 checkin_time 作为唯一班次
  if (shiftTimes.length === 0 && user?.checkin_time) {
    shiftTimes = [user.checkin_time];
  }
  if (shiftTimes.length === 0) {
    return res.status(400).json({ error: '未配置班次时间，请联系管理员' });
  }

  let targetShift: string;
  let isLate: boolean;

  if (shiftOverride) {
    // 指定班次（不做时间窗口限制，管理员手动录入时使用）
    targetShift = shiftOverride;
    const shiftMinutes = timeToMinutes(shiftOverride);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    isLate = nowMinutes > shiftMinutes;
  } else {
    const nearest = findNearestShift(shiftTimes, now);
    if (!nearest) {
      return res.status(400).json({ error: '当前时间不在任何班次的打卡时间范围内（需在班次时间30分钟前至当天结束前打卡）' });
    }
    targetShift = nearest.shift;
    isLate = nearest.isLate;
  }

  // 检查该班次今天是否已打过
  const existing = db
    .prepare('SELECT id, status FROM attendance_records WHERE user_id = ? AND date = ? AND shift_time = ?')
    .get(userId, today, targetShift) as any;
  if (existing) {
    return res.status(409).json({ error: `${targetShift} 班次今日已打卡`, record: existing });
  }

  const status = isLate ? 'late' : 'normal';
  const result = db.prepare(
    'INSERT INTO attendance_records (user_id, date, checkin_at, status, ip_address, shift_time, is_temporary) VALUES (?, ?, ?, ?, ?, ?, 0)'
  ).run(userId, today, formatBeijingTime(now), status, ipResult.ip, targetShift) as any;

  res.json({
    success: true,
    status,
    checkin_at: formatBeijingTime(now),
    ip: ipResult.ip,
    shift_time: targetShift,
    record_id: result.lastInsertRowid,
    isLate,
  });
});

// ─── 临时上播打卡 ─────────────────────────────────────────────────────────────
router.post('/temporary', authMiddleware, (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { reason } = req.body;

  if (!reason || !reason.trim()) {
    return res.status(400).json({ error: '请填写临时上播原因' });
  }

  const { clientIp: tempClientIp } = req.body;
  const ipResult = checkIp(req, tempClientIp);
  if (!ipResult.allowed) {
    return res.status(403).json({ error: ipResult.error });
  }

  const now = getBeijingDate();
  const today = getToday();
  // 临时上播用时间戳做唯一 shift_time，防止同一天多次临时上播冲突
  const tempShift = `tmp_${now.getTime()}`;

  const result = db.prepare(
    'INSERT INTO attendance_records (user_id, date, checkin_at, status, ip_address, shift_time, is_temporary, temporary_reason) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
  ).run(userId, today, formatBeijingTime(now), 'normal', ipResult.ip, tempShift, reason.trim()) as any;

  res.json({
    success: true,
    record_id: result.lastInsertRowid,
    checkin_at: formatBeijingTime(now),
    reason: reason.trim(),
  });
});

// ─── 提交迟到申请 ─────────────────────────────────────────────────────────────
router.post('/late-apply', authMiddleware, (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { record_id, reason } = req.body;

  if (!record_id || !reason || !reason.trim()) {
    return res.status(400).json({ error: '请提供打卡记录ID和申请原因' });
  }

  // 验证记录属于该用户且状态为迟到
  const record = db
    .prepare('SELECT id, status FROM attendance_records WHERE id = ? AND user_id = ?')
    .get(record_id, userId) as any;
  if (!record) return res.status(404).json({ error: '打卡记录不存在' });
  if (record.status !== 'late') return res.status(400).json({ error: '只有迟到记录才能提交申请' });

  // 检查是否已提交过
  const existing = db.prepare('SELECT id FROM late_applications WHERE record_id = ?').get(record_id);
  if (existing) return res.status(409).json({ error: '该记录已提交过申请' });

  db.prepare('INSERT INTO late_applications (record_id, reason) VALUES (?, ?)').run(record_id, reason.trim());
  res.json({ success: true });
});

// ─── 今日所有班次状态（员工）──────────────────────────────────────────────────
router.get('/today', authMiddleware, (req: AuthRequest, res: Response) => {
  const today = getToday();
  const userId = req.user!.id;

  const user = db.prepare('SELECT shift_times, checkin_time FROM users WHERE id = ?').get(userId) as any;
  let shiftTimes = parseShiftTimes(user?.shift_times);
  if (shiftTimes.length === 0 && user?.checkin_time) {
    shiftTimes = [user.checkin_time];
  }

  const todayRecords = db
    .prepare('SELECT * FROM attendance_records WHERE user_id = ? AND date = ? ORDER BY checkin_at ASC')
    .all(userId, today) as any[];

  // 构建每个班次的状态
  const shiftStatus = shiftTimes.map((shift) => {
    const record = todayRecords.find((r) => r.shift_time === shift && r.is_temporary === 0);
    const shiftMinutes = timeToMinutes(shift);
    const now = getBeijingDate();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const canCheckin = nowMinutes >= shiftMinutes - 30; // 提前30分钟可打
    return { shift, record: record || null, canCheckin };
  });

  // 临时上播记录
  const temporaryRecords = todayRecords.filter((r) => r.is_temporary === 1);

  res.json({ shiftStatus, temporaryRecords, shiftTimes });
});

// ─── 员工查询自己的打卡记录 ───────────────────────────────────────────────────
router.get('/my', authMiddleware, (req: AuthRequest, res: Response) => {
  const { page = 1, limit = 30 } = req.query;
  const offset = (Number(page) - 1) * Number(limit);
  const userId = req.user!.id;

  const records = db
    .prepare(
      `SELECT ar.*, la.reason as late_reason
       FROM attendance_records ar
       LEFT JOIN late_applications la ON la.record_id = ar.id
       WHERE ar.user_id = ?
       ORDER BY ar.date DESC, ar.checkin_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(userId, Number(limit), offset) as any[];

  const total = (
    db.prepare('SELECT COUNT(*) as cnt FROM attendance_records WHERE user_id = ?').get(userId) as any
  ).cnt;

  res.json({ records, total, page: Number(page), limit: Number(limit) });
});

// ─── 管理员查询所有记录（带日期/员工名/状态/早班筛选）────────────────────────
router.get('/all', authMiddleware, adminOnly, (req: AuthRequest, res: Response) => {
  const { date, employee_name, status, early, page = 1, limit = 50 } = req.query;
  const offset = (Number(page) - 1) * Number(limit);

  const conditions: string[] = ['1=1'];
  const params: any[] = [];

  if (date) { conditions.push('ar.date = ?'); params.push(date); }
  if (employee_name) { conditions.push('u.name LIKE ?'); params.push(`%${employee_name}%`); }
  // status 筛选：late / absent
  if (status === 'late' || status === 'absent') {
    conditions.push('ar.status = ?'); params.push(status);
  }
  // 早班筛选：checkin_at 时间部分在 05:00~07:30 之间
  if (early === '1') {
    conditions.push("time(ar.checkin_at) >= '05:00:00' AND time(ar.checkin_at) <= '07:30:00'");
  }

  const where = conditions.join(' AND ');

  const records = db
    .prepare(
      `SELECT ar.*, u.name, u.username, u.checkin_time, u.shift_times,
              la.reason as late_reason
       FROM attendance_records ar
       JOIN users u ON ar.user_id = u.id
       LEFT JOIN late_applications la ON la.record_id = ar.id
       WHERE ${where}
       ORDER BY ar.date DESC, ar.checkin_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, Number(limit), offset) as any[];

  const total = (
    db.prepare(`SELECT COUNT(*) as cnt FROM attendance_records ar JOIN users u ON ar.user_id = u.id WHERE ${where}`)
      .get(...params) as any
  ).cnt;

  res.json({ records, total });
});

// ─── 今日看板（管理员）────────────────────────────────────────────────────────
router.get('/dashboard', authMiddleware, adminOnly, (_req: AuthRequest, res: Response) => {
  const today = getToday();

  const totalEmployees = (
    db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'employee'").get() as any
  ).cnt;

  // 今日有打卡的员工数（去重）
  const checkedInEmployees = (
    db.prepare("SELECT COUNT(DISTINCT user_id) as cnt FROM attendance_records WHERE date = ?").get(today) as any
  ).cnt;

  // 今日迟到打卡次数
  const late = (
    db.prepare("SELECT COUNT(*) as cnt FROM attendance_records WHERE date = ? AND status = 'late'").get(today) as any
  ).cnt;

  // 今日正常打卡次数
  const normal = (
    db.prepare("SELECT COUNT(*) as cnt FROM attendance_records WHERE date = ? AND status = 'normal'").get(today) as any
  ).cnt;

  const todayRecords = db
    .prepare(
      `SELECT ar.*, u.name, u.username,
              la.reason as late_reason
       FROM attendance_records ar
       JOIN users u ON ar.user_id = u.id
       LEFT JOIN late_applications la ON la.record_id = ar.id
       WHERE ar.date = ?
       ORDER BY ar.checkin_at ASC`
    )
    .all(today) as any[];

  res.json({
    totalEmployees,
    checkedInEmployees,
    late,
    normal,
    totalCheckins: todayRecords.length,
    todayRecords,
  });
});

// ─── 月度统计（管理员）────────────────────────────────────────────────────────
router.get('/monthly', authMiddleware, adminOnly, (req: AuthRequest, res: Response) => {
  const { year, month } = req.query;
  if (!year || !month) return res.status(400).json({ error: '请提供 year 和 month 参数' });

  const ym = `${year}-${String(month).padStart(2, '0')}`;

  // 获取该月所有员工打卡记录
  const records = db.prepare(
    `SELECT ar.*, u.name, u.username,
            la.reason as late_reason
     FROM attendance_records ar
     JOIN users u ON ar.user_id = u.id
     LEFT JOIN late_applications la ON la.record_id = ar.id
     WHERE ar.date LIKE ?
     ORDER BY u.name ASC, ar.date ASC, ar.checkin_at ASC`
  ).all(`${ym}-%`) as any[];

  // 获取所有员工
  const employees = db.prepare("SELECT id, name, username FROM users WHERE role = 'employee' ORDER BY name ASC").all() as any[];

  // 按员工分组统计
  const stats = employees.map((emp) => {
    const empRecords = records.filter((r) => r.user_id === emp.id);

    // 按日期分组
    const byDate: Record<string, any[]> = {};
    for (const r of empRecords) {
      if (!byDate[r.date]) byDate[r.date] = [];
      byDate[r.date].push(r);
    }

    let totalCheckins = 0;
    let normalCount = 0;
    let lateCount = 0;
    let temporaryCount = 0;
    let abnormalDays = 0;
    let earlyCount = 0; // 早班次数：05:00~07:30 之间打卡
    const dailyDetails: any[] = [];

    for (const [date, dayRecords] of Object.entries(byDate)) {
      totalCheckins += dayRecords.length;
      const lateOnes = dayRecords.filter((r) => r.status === 'late');
      const normalOnes = dayRecords.filter((r) => r.status === 'normal');
      const tmpOnes = dayRecords.filter((r) => r.is_temporary === 1);
      lateCount += lateOnes.length;
      normalCount += normalOnes.length;
      temporaryCount += tmpOnes.length;

      // 早班统计：checkin_at 时间在 05:00~07:30 之间（北京时间字符串格式 "YYYY-MM-DD HH:MM:SS"）
      for (const r of dayRecords) {
        if (r.checkin_at && r.status !== 'absent') {
          const timePart = r.checkin_at.slice(11, 16); // "HH:MM"
          const mins = parseInt(timePart.slice(0, 2)) * 60 + parseInt(timePart.slice(3, 5));
          if (mins >= 300 && mins <= 450) earlyCount++; // 05:00=300, 07:30=450
        }
      }

      // 异常判断：当天打卡次数 1次 或 4次及以上
      const cnt = dayRecords.length;
      const isAbnormal = cnt === 1 || cnt >= 4;
      if (isAbnormal) abnormalDays++;

      dailyDetails.push({
        date,
        count: cnt,
        isAbnormal,
        records: dayRecords,
      });
    }

    return {
      employee: emp,
      totalCheckins,
      normalCount,
      lateCount,
      temporaryCount,
      abnormalDays,
      earlyCount,
      dailyDetails,
    };
  });

  res.json({ year, month, stats });
});

// ─── 导出 Excel ───────────────────────────────────────────────────────────────
router.get('/export', authMiddleware, adminOnly, (req: AuthRequest, res: Response) => {
  const { year, month, start_date, end_date } = req.query;

  let dateCondition = '1=1';
  const dateParams: any[] = [];

  if (start_date && end_date) {
    dateCondition = 'ar.date >= ? AND ar.date <= ?';
    dateParams.push(start_date, end_date);
  } else if (year && month) {
    const ym = `${year}-${String(month).padStart(2, '0')}`;
    dateCondition = 'ar.date LIKE ?';
    dateParams.push(`${ym}-%`);
  }

  const records = db.prepare(
    `SELECT ar.*, u.name, u.username,
            la.reason as late_reason
     FROM attendance_records ar
     JOIN users u ON ar.user_id = u.id
     LEFT JOIN late_applications la ON la.record_id = ar.id
     WHERE ${dateCondition}
     ORDER BY u.name ASC, ar.date ASC, ar.checkin_at ASC`
  ).all(...dateParams) as any[];

  // Sheet1：打卡明细
  const detailData = records.map((r) => {
    // checkin_at 已是北京时间字符串，直接用，不走 new Date() 转换
    const checkinDisplay = r.status === 'absent' ? '-' : (r.checkin_at || '-');
    const timePart = r.checkin_at ? r.checkin_at.slice(11, 16) : '';
    const mins = timePart ? parseInt(timePart.slice(0, 2)) * 60 + parseInt(timePart.slice(3, 5)) : -1;
    const isEarly = r.status !== 'absent' && mins >= 300 && mins <= 450;
    return {
      '员工姓名': r.name,
      '用户名': r.username,
      '日期': r.date,
      '班次时间': r.is_temporary ? '临时上播' : (r.shift_time || '-'),
      '实际打卡时间': checkinDisplay,
      '状态': r.status === 'normal' ? '正常' : r.status === 'late' ? '迟到' : '缺勤',
      '是否早班': isEarly ? '是' : '',
      '是否临时上播': r.is_temporary ? '是' : '否',
      '临时上播原因': r.is_temporary ? (r.temporary_reason || '') : '',
      '迟到申请说明': r.late_reason || '',
    };
  });

  // Sheet2：月度汇总（按员工+日期聚合）
  const summaryMap: Record<string, any> = {};
  for (const r of records) {
    const key = r.name;
    if (!summaryMap[key]) {
      summaryMap[key] = { '员工姓名': r.name, '总打卡次数': 0, '正常次数': 0, '迟到次数': 0, '早班次数': 0, '临时上播次数': 0, '异常天数': 0 };
      summaryMap[key]._byDate = {};
    }
    summaryMap[key]['总打卡次数']++;
    if (r.status === 'normal') summaryMap[key]['正常次数']++;
    if (r.status === 'late') summaryMap[key]['迟到次数']++;
    if (r.is_temporary) summaryMap[key]['临时上播次数']++;
    // 早班统计
    if (r.checkin_at && r.status !== 'absent') {
      const tp = r.checkin_at.slice(11, 16);
      const m = parseInt(tp.slice(0, 2)) * 60 + parseInt(tp.slice(3, 5));
      if (m >= 300 && m <= 450) summaryMap[key]['早班次数']++;
    }
    if (!summaryMap[key]._byDate[r.date]) summaryMap[key]._byDate[r.date] = 0;
    summaryMap[key]._byDate[r.date]++;
  }
  // 计算异常天数
  for (const key of Object.keys(summaryMap)) {
    const byDate = summaryMap[key]._byDate;
    let abnormalDays = 0;
    for (const cnt of Object.values(byDate) as number[]) {
      if (cnt === 1 || cnt >= 4) abnormalDays++;
    }
    summaryMap[key]['异常天数'] = abnormalDays;
    delete summaryMap[key]._byDate;
  }

  const summaryData = Object.values(summaryMap);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailData), '打卡明细');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryData), '月度汇总');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const filename = year && month
    ? `打卡记录_${year}年${month}月.xlsx`
    : `打卡记录_${start_date}_${end_date}.xlsx`;

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
  res.send(buf);
});

export default router;

import cron from 'node-cron';
import { db, DB_PATH, DATA_DIR } from '../database/init';
import fs from 'fs';
import path from 'path';

// 获取北京时间日期字符串
function getBeijingToday(): string {
  const now = new Date();
  const offset = 8 * 60;
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60 * 1000;
  const bj = new Date(utcMs + offset * 60 * 1000);
  const y = bj.getFullYear();
  const m = String(bj.getMonth() + 1).padStart(2, '0');
  const d = String(bj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// 备份数据库到 backups/ 目录，保留最近 30 天
function backupDatabase() {
  try {
    const backupDir = path.join(DATA_DIR, 'backups');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const today = getBeijingToday();
    const backupPath = path.join(backupDir, `attendance_${today}.db`);

    // 使用 better-sqlite3 的 backup API 做热备份（不影响在线写入）
    (db as any).backup(backupPath)
      .then(() => {
        console.log(`✅ [Backup] 数据库已备份至: ${backupPath}`);

        // 清理 30 天前的备份
        const files = fs.readdirSync(backupDir)
          .filter((f) => f.startsWith('attendance_') && f.endsWith('.db'))
          .sort();
        if (files.length > 30) {
          const toDelete = files.slice(0, files.length - 30);
          for (const f of toDelete) {
            fs.unlinkSync(path.join(backupDir, f));
            console.log(`🗑️  [Backup] 清理过期备份: ${f}`);
          }
        }
      })
      .catch((err: any) => {
        console.error('❌ [Backup] 数据库备份失败:', err);
      });
  } catch (err) {
    console.error('❌ [Backup] 备份异常:', err);
  }
}

export function startCronJobs() {
  // 每天北京时间 23:59 自动标记未打卡员工为缺勤
  // 容器是 UTC，23:59 北京时间 = 15:59 UTC
  cron.schedule('59 15 * * *', () => {
    const today = getBeijingToday();

    const employees = db
      .prepare("SELECT id FROM users WHERE role = 'employee'")
      .all() as any[];

    for (const emp of employees) {
      const existing = db
        .prepare('SELECT id FROM attendance_records WHERE user_id = ? AND date = ?')
        .get(emp.id, today);

      if (!existing) {
        db.prepare(
          "INSERT INTO attendance_records (user_id, date, checkin_at, status, ip_address, shift_time, is_temporary) VALUES (?, ?, ?, 'absent', '', '', 0)"
        ).run(emp.id, today, new Date().toISOString());
      }
    }
    console.log(`[Cron] ${today} 缺勤标记完成`);

    // 缺勤标记完成后立即备份
    backupDatabase();
  });

  // 每天北京时间 02:00 额外备份一次（UTC 18:00 前一天）
  cron.schedule('0 18 * * *', () => {
    console.log('[Cron] 凌晨定时备份...');
    backupDatabase();
  });

  // 启动时立即备份一次，保留启动前的快照
  console.log('[Cron] 启动时备份数据库...');
  backupDatabase();

  console.log('✅ Cron 任务已启动（时区：北京时间）');
}

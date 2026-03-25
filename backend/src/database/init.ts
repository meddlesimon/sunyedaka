import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import path from 'path';
import fs from 'fs';

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../../../data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'attendance.db');
console.log(`📂 数据库路径: ${DB_PATH}`);
export const db = new Database(DB_PATH);
export { DATA_DIR, DB_PATH };

export function initDatabase() {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'employee')),
      checkin_time TEXT DEFAULT '09:00',
      shift_times TEXT DEFAULT '[]',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      checkin_at DATETIME NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('normal', 'late', 'absent')),
      ip_address TEXT,
      shift_time TEXT DEFAULT '',
      is_temporary INTEGER DEFAULT 0,
      temporary_reason TEXT DEFAULT '',
      FOREIGN KEY (user_id) REFERENCES users(id),
      UNIQUE(user_id, date, shift_time)
    );

    CREATE TABLE IF NOT EXISTS late_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      record_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (record_id) REFERENCES attendance_records(id)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // 迁移：给旧 attendance_records 表添加新字段（如果不存在）
  try {
    db.exec(`ALTER TABLE attendance_records ADD COLUMN shift_time TEXT DEFAULT ''`);
  } catch (_) { }
  try {
    db.exec(`ALTER TABLE attendance_records ADD COLUMN is_temporary INTEGER DEFAULT 0`);
  } catch (_) { }
  try {
    db.exec(`ALTER TABLE attendance_records ADD COLUMN temporary_reason TEXT DEFAULT ''`);
  } catch (_) { }

  // 迁移：给旧 users 表添加 shift_times 字段
  try {
    db.exec(`ALTER TABLE users ADD COLUMN shift_times TEXT DEFAULT '[]'`);
  } catch (_) { }

  // 迁移：给 users 表添加 wechat_openid 字段（微信 OpenID 绑定）
  try {
    db.exec(`ALTER TABLE users ADD COLUMN wechat_openid TEXT`);
  } catch (_) { }
  // 创建索引加速 openid 查询
  try {
    db.exec(`CREATE INDEX IF NOT EXISTS idx_users_wechat_openid ON users(wechat_openid)`);
  } catch (_) { }

  // 迁移：旧的 UNIQUE(user_id, date) 约束在 SQLite 中无法直接删除
  // 通过创建新表、迁移数据、重命名来处理（只有在旧约束存在时才做）
  const tableInfo = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='attendance_records'").get() as any;
  if (tableInfo && tableInfo.sql && tableInfo.sql.includes('UNIQUE(user_id, date)') && !tableInfo.sql.includes('UNIQUE(user_id, date, shift_time)')) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS attendance_records_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        date TEXT NOT NULL,
        checkin_at DATETIME NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('normal', 'late', 'absent')),
        ip_address TEXT,
        shift_time TEXT DEFAULT '',
        is_temporary INTEGER DEFAULT 0,
        temporary_reason TEXT DEFAULT '',
        FOREIGN KEY (user_id) REFERENCES users(id),
        UNIQUE(user_id, date, shift_time)
      );
      INSERT OR IGNORE INTO attendance_records_new
        (id, user_id, date, checkin_at, status, ip_address, shift_time, is_temporary, temporary_reason)
      SELECT id, user_id, date, checkin_at, status, ip_address,
        COALESCE(shift_time, ''), COALESCE(is_temporary, 0), COALESCE(temporary_reason, '')
      FROM attendance_records;
      DROP TABLE attendance_records;
      ALTER TABLE attendance_records_new RENAME TO attendance_records;
    `);
    console.log('✅ attendance_records 表结构迁移完成');
  }

  // 初始化默认设置
  const existingSetting = db.prepare('SELECT key FROM settings WHERE key = ?').get('allowed_ip_ranges');
  if (!existingSetting) {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(
      'allowed_ip_ranges',
      JSON.stringify(['192.168.1.0/24', '10.0.0.0/8'])
    );
  }

  // 初始化默认 Wi-Fi 白名单（若未配置则写入初始值，可在管理端修改）
  const existingWifiSsids = db.prepare("SELECT key FROM settings WHERE key = 'allowed_wifi_ssids'").get();
  if (!existingWifiSsids) {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(
      'allowed_wifi_ssids',
      JSON.stringify(['BypassTONG_5G'])
    );
  }
  const existingWifiBssids = db.prepare("SELECT key FROM settings WHERE key = 'allowed_wifi_bssids'").get();
  if (!existingWifiBssids) {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(
      'allowed_wifi_bssids',
      JSON.stringify(['0a:23:5b:9c:d6:50'])
    );
  }

  // 初始化默认 IPv6 前缀白名单（用于微信打卡时的网络验证）
  const existingIpv6Prefixes = db.prepare("SELECT key FROM settings WHERE key = 'allowed_ipv6_prefixes'").get();
  if (!existingIpv6Prefixes) {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(
      'allowed_ipv6_prefixes',
      JSON.stringify(['240e:37d:2137:a4ba'])
    );
  }

  // 初始化管理员账号（强制确保正确账号存在）
  const ADMIN_USERNAME = '18611979493';
  const ADMIN_PASSWORD = '230101';
  const adminHash = bcrypt.hashSync(ADMIN_PASSWORD, 10);

  // 删除旧的 admin 账号（如果存在）
  db.prepare("DELETE FROM users WHERE username = 'admin' AND role = 'admin'").run();

  const existingAdmin = db.prepare('SELECT id FROM users WHERE username = ?').get(ADMIN_USERNAME);
  if (!existingAdmin) {
    db.prepare(
      'INSERT INTO users (username, password_hash, name, role) VALUES (?, ?, ?, ?)'
    ).run(ADMIN_USERNAME, adminHash, '管理员', 'admin');
    console.log(`✅ 管理员账号已创建: ${ADMIN_USERNAME}`);
  } else {
    db.prepare(
      'UPDATE users SET password_hash = ?, role = ? WHERE username = ?'
    ).run(adminHash, 'admin', ADMIN_USERNAME);
    console.log(`✅ 管理员账号已更新: ${ADMIN_USERNAME}`);
  }

  console.log(`✅ 数据库初始化完成: ${DB_PATH}`);

  // 启动时打印数据统计，确认数据完整
  const userCount = (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as any).cnt;
  const recordCount = (db.prepare('SELECT COUNT(*) as cnt FROM attendance_records').get() as any).cnt;
  console.log(`📊 当前数据库状态: 用户 ${userCount} 人，打卡记录 ${recordCount} 条`);
  if (userCount <= 1 && recordCount === 0) {
    console.warn('⚠️  警告：数据库仅含管理员账号，无员工数据。如有数据丢失，请从备份恢复。');
  }
}

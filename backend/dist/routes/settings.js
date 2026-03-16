"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const init_1 = require("../database/init");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
router.get('/', auth_1.authMiddleware, auth_1.adminOnly, (_req, res) => {
    const rows = init_1.db.prepare('SELECT key, value FROM settings').all();
    const result = {};
    for (const row of rows) {
        try {
            result[row.key] = JSON.parse(row.value);
        }
        catch {
            result[row.key] = row.value;
        }
    }
    res.json(result);
});
router.put('/ip-ranges', auth_1.authMiddleware, auth_1.adminOnly, (req, res) => {
    const { ranges } = req.body;
    if (!Array.isArray(ranges)) {
        return res.status(400).json({ error: 'ranges 必须是数组' });
    }
    init_1.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('allowed_ip_ranges', JSON.stringify(ranges));
    res.json({ success: true, ranges });
});
// 获取 Wi-Fi 白名单
router.get('/wifi', auth_1.authMiddleware, auth_1.adminOnly, (_req, res) => {
    const ssidRow = init_1.db.prepare("SELECT value FROM settings WHERE key = 'allowed_wifi_ssids'").get();
    const bssidRow = init_1.db.prepare("SELECT value FROM settings WHERE key = 'allowed_wifi_bssids'").get();
    res.json({
        ssids: ssidRow ? JSON.parse(ssidRow.value) : [],
        bssids: bssidRow ? JSON.parse(bssidRow.value) : [],
    });
});
// 更新 Wi-Fi 白名单
router.put('/wifi', auth_1.authMiddleware, auth_1.adminOnly, (req, res) => {
    const { ssids, bssids } = req.body;
    if (!Array.isArray(ssids) || !Array.isArray(bssids)) {
        return res.status(400).json({ error: 'ssids 和 bssids 必须是数组' });
    }
    init_1.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('allowed_wifi_ssids', JSON.stringify(ssids));
    init_1.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('allowed_wifi_bssids', JSON.stringify(bssids));
    res.json({ success: true, ssids, bssids });
});
exports.default = router;

"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const crypto = __importStar(require("crypto"));
const https = __importStar(require("https"));
const router = (0, express_1.Router)();
const FEISHU_APP_ID = process.env.FEISHU_APP_ID || 'cli_a93cf7d17b781bcc';
const FEISHU_APP_SECRET = process.env.FEISHU_APP_SECRET || 'tcGUWkbrD5jkVOwzJyIIIdJXxAlY34wN';
// 内存缓存
let accessTokenCache = null;
let jsapiTicketCache = null;
function httpsGet(url) {
    return new Promise((resolve, reject) => {
        https.get(url, (resp) => {
            let data = '';
            resp.on('data', (chunk) => { data += chunk; });
            resp.on('end', () => {
                try {
                    resolve(JSON.parse(data));
                }
                catch (e) {
                    reject(e);
                }
            });
        }).on('error', reject);
    });
}
function httpsPost(url, body) {
    return new Promise((resolve, reject) => {
        const bodyStr = JSON.stringify(body);
        const urlObj = new URL(url);
        const options = {
            hostname: urlObj.hostname,
            path: urlObj.pathname + urlObj.search,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(bodyStr),
            },
        };
        const req = https.request(options, (resp) => {
            let data = '';
            resp.on('data', (chunk) => { data += chunk; });
            resp.on('end', () => {
                try {
                    resolve(JSON.parse(data));
                }
                catch (e) {
                    reject(e);
                }
            });
        });
        req.on('error', reject);
        req.write(bodyStr);
        req.end();
    });
}
async function getAccessToken() {
    const now = Date.now();
    if (accessTokenCache && accessTokenCache.expireAt > now + 60000) {
        return accessTokenCache.token;
    }
    const res = await httpsPost('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
        app_id: FEISHU_APP_ID,
        app_secret: FEISHU_APP_SECRET,
    });
    if (res.code !== 0)
        throw new Error(`获取 access_token 失败: ${res.msg}`);
    accessTokenCache = {
        token: res.tenant_access_token,
        expireAt: now + res.expire * 1000,
    };
    return res.tenant_access_token;
}
async function getJsapiTicket() {
    const now = Date.now();
    if (jsapiTicketCache && jsapiTicketCache.expireAt > now + 60000) {
        return jsapiTicketCache.ticket;
    }
    const token = await getAccessToken();
    const res = await httpsGet(`https://open.feishu.cn/open-apis/jssdk/ticket/get?access_token=${token}`);
    if (res.code !== 0)
        throw new Error(`获取 jsapi_ticket 失败: ${res.msg}`);
    jsapiTicketCache = {
        ticket: res.data.ticket,
        expireAt: now + res.data.expire_in * 1000,
    };
    return res.data.ticket;
}
// GET /api/feishu/jsapi-signature?url=...
router.get('/jsapi-signature', async (req, res) => {
    const { url } = req.query;
    if (!url || typeof url !== 'string') {
        return res.status(400).json({ error: '缺少 url 参数' });
    }
    try {
        const ticket = await getJsapiTicket();
        const nonceStr = Math.random().toString(36).slice(2, 18);
        const timestamp = Math.floor(Date.now() / 1000);
        // 签名字符串：按字典序拼接
        const signStr = `jsapi_ticket=${ticket}&noncestr=${nonceStr}&timestamp=${timestamp}&url=${url}`;
        const signature = crypto.createHash('sha1').update(signStr).digest('hex');
        res.json({
            appId: FEISHU_APP_ID,
            timestamp,
            nonceStr,
            signature,
        });
    }
    catch (err) {
        console.error('[feishu] jsapi-signature error:', err.message);
        res.status(500).json({ error: err.message || 'JSAPI 签名失败' });
    }
});
exports.default = router;

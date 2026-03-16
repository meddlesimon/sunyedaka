import { Router, Request, Response } from 'express';
import * as crypto from 'crypto';
import * as https from 'https';

const router = Router();

const FEISHU_APP_ID = process.env.FEISHU_APP_ID || 'cli_a93cf7d17b781bcc';
const FEISHU_APP_SECRET = process.env.FEISHU_APP_SECRET || 'tcGUWkbrD5jkVOwzJyIIIdJXxAlY34wN';

// 内存缓存
let accessTokenCache: { token: string; expireAt: number } | null = null;
let jsapiTicketCache: { ticket: string; expireAt: number } | null = null;

function httpsGet(url: string): Promise<any> {
  return new Promise((resolve, reject) => {
    https.get(url, (resp) => {
      let data = '';
      resp.on('data', (chunk) => { data += chunk; });
      resp.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

function httpsPost(url: string, body: any): Promise<any> {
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
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

async function getAccessToken(): Promise<string> {
  const now = Date.now();
  if (accessTokenCache && accessTokenCache.expireAt > now + 60000) {
    return accessTokenCache.token;
  }
  const res = await httpsPost('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
    app_id: FEISHU_APP_ID,
    app_secret: FEISHU_APP_SECRET,
  });
  if (res.code !== 0) throw new Error(`获取 access_token 失败: ${res.msg}`);
  accessTokenCache = {
    token: res.tenant_access_token,
    expireAt: now + res.expire * 1000,
  };
  return res.tenant_access_token;
}

async function getJsapiTicket(): Promise<string> {
  const now = Date.now();
  if (jsapiTicketCache && jsapiTicketCache.expireAt > now + 60000) {
    return jsapiTicketCache.ticket;
  }
  const token = await getAccessToken();
  const res = await httpsGet(`https://open.feishu.cn/open-apis/jssdk/ticket/get?access_token=${token}`);
  if (res.code !== 0) throw new Error(`获取 jsapi_ticket 失败: ${res.msg}`);
  jsapiTicketCache = {
    ticket: res.data.ticket,
    expireAt: now + res.data.expire_in * 1000,
  };
  return res.data.ticket;
}

// GET /api/feishu/jsapi-signature?url=...
router.get('/jsapi-signature', async (req: Request, res: Response) => {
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
  } catch (err: any) {
    console.error('[feishu] jsapi-signature error:', err.message);
    res.status(500).json({ error: err.message || 'JSAPI 签名失败' });
  }
});

export default router;

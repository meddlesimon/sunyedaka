import { Router, Request, Response } from 'express';
import { db } from '../database/init';
import { generateToken } from '../middleware/auth';

const router = Router();

const WECHAT_APPID = process.env.WECHAT_APPID || 'wx218dc6cca1d33a7c';
const WECHAT_APPSECRET = process.env.WECHAT_APPSECRET || '';

// ============================
// GET /wechat/auth
// 服务端直接 302 跳转微信授权页（比前端跳转快，省一次 JS 加载）
// ============================
router.get('/auth', (req: Request, res: Response) => {
  const host = req.headers.host || 'daka.sunyeupupup.com';
  const protocol = req.headers['x-forwarded-proto'] || 'https';
  const redirectUri = encodeURIComponent(`${protocol}://${host}/api/wechat/redirect`);
  const authUrl = `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${WECHAT_APPID}&redirect_uri=${redirectUri}&response_type=code&scope=snsapi_base&state=STATE#wechat_redirect`;
  res.redirect(authUrl);
});

// ============================
// GET /wechat/redirect?code=xxx
// 微信回调 → 服务端换 openid → 302 到前端（带参数）
// 整个流程在服务端完成，前端只需要处理 URL 参数
// ============================
router.get('/redirect', async (req: Request, res: Response) => {
  try {
    const code = req.query.code as string;
    if (!code) {
      return res.redirect('/wechat-entry?error=' + encodeURIComponent('微信授权失败'));
    }

    if (!WECHAT_APPSECRET) {
      return res.redirect('/wechat-entry?error=' + encodeURIComponent('微信配置错误'));
    }

    // 调用微信接口换 openid
    const wxUrl = `https://api.weixin.qq.com/sns/oauth2/access_token?appid=${WECHAT_APPID}&secret=${WECHAT_APPSECRET}&code=${code}&grant_type=authorization_code`;
    const wxRes = await fetch(wxUrl);
    const wxData = (await wxRes.json()) as any;

    if (wxData.errcode || !wxData.openid) {
      console.error('[WeChat redirect] 获取 openid 失败:', wxData);
      return res.redirect('/wechat-entry?error=' + encodeURIComponent('微信授权已过期，请重新打开'));
    }

    const openid = wxData.openid;

    // 检查是否已绑定
    const user = db.prepare('SELECT * FROM users WHERE wechat_openid = ?').get(openid) as any;
    if (user) {
      // 已绑定 → 生成 token → 通过 cookie 传递 → 直接跳打卡页
      const token = generateToken({
        id: user.id,
        username: user.username,
        role: user.role,
        name: user.name,
      });
      const userData = JSON.stringify({ id: user.id, username: user.username, name: user.name, role: user.role });
      // 设置 cookie（前端读取后存入 localStorage）
      res.cookie('wechat_token', token, { maxAge: 60000, httpOnly: false, path: '/' });
      res.cookie('wechat_user', userData, { maxAge: 60000, httpOnly: false, path: '/' });
      // 持久标记（7天），下次打开直接跳过 OAuth
      res.cookie('logged_in', '1', { maxAge: 7 * 24 * 3600 * 1000, httpOnly: false, path: '/' });
      return res.redirect('/employee/checkin');
    }

    // 未绑定 → 重定向到绑定页
    return res.redirect(`/wechat-entry?openid=${openid}&bind=1`);
  } catch (error: any) {
    console.error('[WeChat Redirect Error]', error);
    return res.redirect('/wechat-entry?error=' + encodeURIComponent('系统繁忙'));
  }
});

// ============================
// GET /wechat/callback?code=xxx
// 微信 OAuth 回调：用 code 换 openid（前端 API 调用方式，保留兼容）
// ============================
router.get('/callback', async (req: Request, res: Response) => {
  try {
    const code = req.query.code as string;
    if (!code) {
      return res.status(400).json({ success: false, message: '缺少 code 参数' });
    }

    if (!WECHAT_APPSECRET) {
      console.error('[WeChat] 缺少环境变量 WECHAT_APPSECRET');
      return res.status(500).json({ success: false, message: '微信配置错误' });
    }

    // 调用微信接口：code → access_token + openid
    const wxUrl = `https://api.weixin.qq.com/sns/oauth2/access_token?appid=${WECHAT_APPID}&secret=${WECHAT_APPSECRET}&code=${code}&grant_type=authorization_code`;
    const wxRes = await fetch(wxUrl);
    const wxData = (await wxRes.json()) as any;

    if (wxData.errcode) {
      console.error('[WeChat] 获取 openid 失败:', wxData);
      return res.json({
        success: false,
        needReauth: true,
        message: '微信授权已过期，请重新打开',
      });
    }

    const openid = wxData.openid;
    if (!openid) {
      return res.status(500).json({ success: false, message: '获取 openid 失败' });
    }

    // 查询该 openid 是否已绑定用户
    const user = db.prepare('SELECT * FROM users WHERE wechat_openid = ?').get(openid) as any;

    if (user) {
      // 已绑定 → 直接生成 JWT token 返回（自动登录）
      const token = generateToken({
        id: user.id,
        username: user.username,
        role: user.role,
        name: user.name,
      });
      return res.json({
        success: true,
        bindStatus: 'bound',
        openid,
        token,
        user: { id: user.id, username: user.username, name: user.name, role: user.role },
      });
    }

    // 未绑定 → 返回 openid，让前端引导用户绑定姓名
    return res.json({
      success: true,
      bindStatus: 'unbound',
      openid,
    });
  } catch (error: any) {
    console.error('[WeChat Callback Error]', error);
    return res.status(500).json({ success: false, message: '系统繁忙' });
  }
});

// ============================
// POST /wechat/bind
// 绑定微信 openid 到员工（通过姓名匹配）
// body: { openid, name }
// ============================
router.post('/bind', (req: Request, res: Response) => {
  try {
    const { openid, name } = req.body;

    if (!openid) {
      return res.status(400).json({ success: false, message: '缺少微信身份标识' });
    }
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: '请输入您的真实姓名' });
    }

    const trimmedName = name.trim();

    // 检查 openid 是否已绑定其他用户
    const existingBind = db.prepare('SELECT id, name FROM users WHERE wechat_openid = ?').get(openid) as any;
    if (existingBind) {
      // 已绑定，直接返回 token
      const token = generateToken({
        id: existingBind.id,
        username: existingBind.username,
        role: existingBind.role,
        name: existingBind.name,
      });
      return res.json({
        success: true,
        message: '已绑定',
        token,
        user: existingBind,
      });
    }

    // 按姓名查找员工（必须是管理员预录入的 employee 角色）
    const employee = db.prepare(
      "SELECT * FROM users WHERE name = ? AND role = 'employee' AND (wechat_openid IS NULL OR wechat_openid = '')"
    ).get(trimmedName) as any;

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: '未找到对应员工，请确认姓名是否与管理员录入的一致',
      });
    }

    // 绑定 openid
    db.prepare('UPDATE users SET wechat_openid = ? WHERE id = ?').run(openid, employee.id);
    console.log(`✅ [微信绑定] ${employee.name}(ID:${employee.id}) 绑定 openid: ${openid}`);

    // 生成 token
    const token = generateToken({
      id: employee.id,
      username: employee.username,
      role: employee.role,
      name: employee.name,
    });

    // 设置持久标记，下次打开跳过 OAuth
    res.cookie('logged_in', '1', { maxAge: 7 * 24 * 3600 * 1000, httpOnly: false, path: '/' });

    return res.json({
      success: true,
      message: '绑定成功',
      token,
      user: { id: employee.id, username: employee.username, name: employee.name, role: employee.role },
    });
  } catch (error: any) {
    console.error('[WeChat Bind Error]', error);
    return res.status(500).json({ success: false, message: '系统繁忙' });
  }
});

// ============================
// GET /wechat/check?openid=xxx
// 检查 openid 绑定状态
// ============================
router.get('/check', (req: Request, res: Response) => {
  const openid = req.query.openid as string;
  if (!openid) {
    return res.status(400).json({ success: false, message: '缺少 openid' });
  }

  const user = db.prepare('SELECT id, username, name, role FROM users WHERE wechat_openid = ?').get(openid) as any;
  if (user) {
    const token = generateToken({
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
    });
    return res.json({ success: true, bound: true, token, user });
  }
  return res.json({ success: true, bound: false });
});

export default router;

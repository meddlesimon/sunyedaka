import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import api from '../../services/api';

// 检测是否在微信浏览器中
function isWeChatBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  return /MicroMessenger/i.test(navigator.userAgent);
}

type Stage = 'detecting' | 'not_wechat' | 'redirecting' | 'bind' | 'binding' | 'ready' | 'error';

export default function WechatEntry() {
  const [stage, setStage] = useState<Stage>('detecting');
  const [openid, setOpenid] = useState('');
  const [bindName, setBindName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    // 1. 检测微信环境
    if (!isWeChatBrowser()) {
      setStage('not_wechat');
      return;
    }

    // 2. 已有登录态 → 直接进入打卡
    const savedToken = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');
    if (savedToken && savedUser) {
      try {
        const u = JSON.parse(savedUser);
        if (u.role === 'employee') {
          setStage('ready');
          navigate('/employee/checkin', { replace: true });
          return;
        }
      } catch { }
    }

    // 3. 检查 URL 参数（后端 /api/wechat/redirect 重定向过来的）
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('token');
    const userStr = urlParams.get('user');
    const urlOpenid = urlParams.get('openid');
    const needBind = urlParams.get('bind');
    const errorParam = urlParams.get('error');

    // 清除 URL 参数（防止刷新重复处理）
    if (urlParams.toString()) {
      window.history.replaceState({}, '', window.location.pathname);
    }

    // 3a. 有错误
    if (errorParam) {
      setErrorMsg(errorParam);
      setStage('error');
      return;
    }

    // 3b. 已绑定，带 token 回来 → 直接登录
    if (token && userStr) {
      try {
        const user = JSON.parse(userStr);
        login(user, token);
        setStage('ready');
        navigate('/employee/checkin', { replace: true });
        return;
      } catch {
        setErrorMsg('登录数据异常');
        setStage('error');
        return;
      }
    }

    // 3c. 未绑定，带 openid 回来 → 显示绑定页
    if (urlOpenid && needBind) {
      setOpenid(urlOpenid);
      setStage('bind');
      return;
    }

    // 4. 没有任何参数 → 跳转后端 OAuth 入口（服务端直接 302，最快）
    setStage('redirecting');
    window.location.href = '/api/wechat/auth';
  }, []);

  // 提交绑定姓名
  const handleBind = async () => {
    if (!bindName.trim()) return;
    setStage('binding');
    setErrorMsg('');
    try {
      const { data } = await api.post('/wechat/bind', { openid, name: bindName.trim() });
      if (data.success) {
        login(data.user, data.token);
        setStage('ready');
        navigate('/employee/checkin', { replace: true });
      } else {
        setErrorMsg(data.message || '绑定失败');
        setStage('bind');
      }
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || '绑定失败，请重试');
      setStage('bind');
    }
  };

  // ===== 渲染 =====

  // 非微信环境
  if (stage === 'not_wechat') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-8 text-center">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg viewBox="0 0 1024 1024" className="w-10 h-10" fill="#07C160">
              <path d="M690.1 377.4c5.9 0 11.8.3 17.5.8C681.8 252.9 559.8 163 416.4 163c-166.8 0-302.3 117.5-302.3 275.6 0 91 49.5 166.3 132.1 215.8l-33 99.1 115.2-57.6c41.3 8.2 74.5 16.5 115.8 16.5 5.7 0 11.3-.2 16.9-.5-3.5-12.2-5.6-24.9-5.6-38.1 0-147.6 127.1-296.4 234.6-296.4zM319.6 310.7c-24.8 0-49.5-16.5-49.5-41.3 0-24.8 24.8-41.3 49.5-41.3 16.5 0 41.3 16.5 41.3 41.3 0 24.8-24.8 41.3-41.3 41.3zm206.3 0c-24.8 0-41.3-16.5-41.3-41.3 0-24.8 16.5-41.3 41.3-41.3s49.5 16.5 49.5 41.3c0 24.8-24.8 41.3-49.5 41.3zm293.5 183.8c0-132.1 127.1-239.4 269.2-239.4 148.1 0 269.2 107.3 269.2 239.4S1236.7 734 1088.6 734c-33 0-66-8.2-99.1-16.5l-90.6 49.5 24.8-82.5c-66-49.5-107.3-115.8-107.3-190.5v.5zm181.3-49.5c-16.5 0-33-16.5-33-33s16.5-33 33-33c24.8 0 41.3 16.5 41.3 33s-16.5 33-41.3 33zm181.3 0c-16.5 0-33-16.5-33-33s16.5-33 33-33c24.8 0 41.3 16.5 41.3 33s-16.5 33-41.3 33z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-gray-800 mb-2">请在微信中打开</h2>
          <p className="text-gray-500 text-sm mb-6">
            打卡系统需要在微信中使用
          </p>
          <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-600 break-all font-mono">
            {window.location.origin}
          </div>
          <p className="text-center text-xs text-gray-400 mt-6">
            管理员请从{' '}
            <a href="/admin/login" className="text-blue-500 hover:underline">管理后台</a>{' '}
            登录
          </p>
        </div>
      </div>
    );
  }

  // 加载/跳转状态
  if (stage === 'detecting' || stage === 'redirecting') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-500 text-sm">正在验证身份...</p>
        </div>
      </div>
    );
  }

  // 错误状态
  if (stage === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-8 text-center">
          <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <span className="text-2xl">❌</span>
          </div>
          <h2 className="text-xl font-bold text-gray-800 mb-2">出错了</h2>
          <p className="text-red-500 text-sm mb-6">{errorMsg}</p>
          <button
            onClick={() => { window.location.href = '/api/wechat/auth'; }}
            className="w-full bg-blue-600 text-white py-3 rounded-xl font-medium hover:bg-blue-700 transition-colors"
          >
            重新尝试
          </button>
        </div>
      </div>
    );
  }

  // 绑定姓名页面
  if (stage === 'bind' || stage === 'binding') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-8">
          <div className="text-center mb-6">
            <div className="w-14 h-14 bg-blue-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
              <svg viewBox="0 0 24 24" className="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4-4v2" />
                <circle cx="10" cy="7" r="4" />
                <line x1="19" y1="8" x2="19" y2="14" />
                <line x1="22" y1="11" x2="16" y2="11" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-gray-800">首次使用</h2>
            <p className="text-sm text-gray-500 mt-1">请输入您的真实姓名完成绑定</p>
          </div>

          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-600 rounded-lg px-4 py-2.5 text-sm mb-4">
              {errorMsg}
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">真实姓名</label>
              <input
                type="text"
                value={bindName}
                onChange={(e) => setBindName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleBind()}
                placeholder="请输入管理员录入的姓名"
                className="w-full border rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue-500"
                autoFocus
                disabled={stage === 'binding'}
              />
            </div>
            <button
              onClick={handleBind}
              disabled={!bindName.trim() || stage === 'binding'}
              className="w-full bg-blue-600 text-white py-3.5 rounded-xl text-base font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {stage === 'binding' ? '绑定中...' : '确认绑定'}
            </button>
          </div>

          <p className="text-center text-xs text-gray-400 mt-5">
            姓名需与管理员录入的完全一致
          </p>
        </div>
      </div>
    );
  }

  // ready 状态（理论上已经 navigate 走了）
  return null;
}

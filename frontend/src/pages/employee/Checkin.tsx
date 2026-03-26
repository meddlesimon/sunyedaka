import { useEffect, useState, useRef } from 'react';
import api from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { CheckCircle, Clock, AlertCircle, Lock, X, Zap } from 'lucide-react';

const GEMINI_API_KEY = import.meta.env.VITE_AI_API_KEY || '';
const GEMINI_BASE_URL = 'https://cn2us02.opapi.win';
const GEMINI_MODEL = 'gemini-3.1-flash-lite-preview';

// 微信 OAuth 配置（静默获取 openid 用于防代打卡）
const WECHAT_APPID = 'wx218dc6cca1d33a7c';
function isWeChatBrowser(): boolean {
  return /MicroMessenger/i.test(navigator.userAgent);
}

async function callGeminiAI(prompt: string): Promise<string> {
  const resp = await fetch(`${GEMINI_BASE_URL}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${GEMINI_API_KEY}`,
    },
    body: JSON.stringify({
      model: GEMINI_MODEL,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 200,
      temperature: 0.9,
    }),
  });
  if (!resp.ok) throw new Error('AI 请求失败');
  const json = await resp.json();
  return json.choices?.[0]?.message?.content?.trim() || '祝您工作愉快！';
}

// 每次打卡实时采集 IPv6（不做缓存，防止切换网络后用旧 IP 蒙混过关）

// 通过第三方 API 获取公网 IPv6
async function fetchPublicIPv6(): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://api6.ipify.org?format=json', { signal: controller.signal });
    clearTimeout(timeout);
    const data = await res.json();
    if (data.ip && data.ip.includes(':')) return data.ip;
  } catch { }
  return null;
}

// 通过 WebRTC STUN 采集本地 IPv6
function collectWebRTCIPs(): Promise<string[]> {
  return new Promise((resolve) => {
    const ips = new Set<string>();
    let closed = false;
    try {
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      });
      pc.createDataChannel('');
      pc.onicecandidate = (e) => {
        if (!e.candidate) {
          if (!closed) { closed = true; pc.close(); resolve(Array.from(ips)); }
          return;
        }
        const parts = e.candidate.candidate.split(' ');
        const ip = parts[4];
        if (ip && ip.includes(':') && !ip.endsWith('.local') && ip !== '::1') {
          ips.add(ip);
        }
      };
      pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(() => resolve([]));
      setTimeout(() => { if (!closed) { closed = true; pc.close(); resolve(Array.from(ips)); } }, 5000);
    } catch {
      resolve([]);
    }
  });
}

// 实时采集 IPv6 地址（无缓存）
async function collectIpv6Addresses(): Promise<string[]> {
  const [publicIp, webrtcIps] = await Promise.all([
    fetchPublicIPv6(),
    collectWebRTCIPs(),
  ]);

  const result: string[] = [];
  if (publicIp) result.push(publicIp);
  for (const ip of webrtcIps) {
    if (!result.includes(ip)) result.push(ip);
  }
  return result;
}

interface ShiftItem {
  shift: string;
  record: any | null;
  canCheckin: boolean;
}

interface TempRecord {
  id: number;
  checkin_at: string;
  temporary_reason: string;
}

export default function EmployeeCheckin() {
  const { user } = useAuth();
  const [shiftStatus, setShiftStatus] = useState<ShiftItem[]>([]);
  const [temporaryRecords, setTemporaryRecords] = useState<TempRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingShift, setCheckingShift] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(new Date());

  // 迟到专用 AI 弹窗
  const [lateAiModal, setLateAiModal] = useState<{ recordId: number; shift: string } | null>(null);
  const [lateAiText, setLateAiText] = useState('');
  const [lateReasonExpanded, setLateReasonExpanded] = useState(false);
  const [lateReason, setLateReason] = useState('');
  const [submittingLate, setSubmittingLate] = useState(false);
  const [lateSubmitted, setLateSubmitted] = useState<number[]>([]); // 已提交申请的 record_id

  // 历史迟到记录「提交说明」入口弹窗（班次卡片上的按钮）
  const [lateModal, setLateModal] = useState<{ recordId: number; shift: string } | null>(null);
  const [lateModalReason, setLateModalReason] = useState('');
  const [submittingLateModal, setSubmittingLateModal] = useState(false);

  // 临时上播弹窗
  const [tempModal, setTempModal] = useState(false);
  const [tempReason, setTempReason] = useState('');
  const [submittingTemp, setSubmittingTemp] = useState(false);

  // 打卡 loading 遮罩（AI生成期间显示）
  const [checkinLoading, setCheckinLoading] = useState(false);

  // AI 祝福弹窗（正常打卡 / 临时上播）
  const [aiModal, setAiModal] = useState<{ title: string; icon: string } | null>(null);
  const [aiText, setAiText] = useState('');
  const aiTextRef = useRef<HTMLDivElement>(null);

  const showAiModal = async (title: string, icon: string, prompt: string) => {
    setCheckinLoading(true);
    try {
      const text = await callGeminiAI(prompt);
      setAiText(text);
      setAiModal({ title, icon });
    } catch {
      setAiText('祝您工作顺利，加油！');
      setAiModal({ title, icon });
    } finally {
      setCheckinLoading(false);
    }
  };

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const load = async () => {
    try {
      const { data } = await api.get('/attendance/today');
      setShiftStatus(data.shiftStatus || []);
      setTemporaryRecords(data.temporaryRecords || []);
    } catch { }
    setLoading(false);
  };

  useEffect(() => {
    load();
    // 微信静默授权：获取 openid 存入 sessionStorage（整个会话只触发一次跳转）
    if (isWeChatBrowser()) {
      const urlParams = new URLSearchParams(window.location.search);
      const code = urlParams.get('code');
      if (code) {
        // 有 code → 用它换 openid
        window.history.replaceState({}, '', window.location.pathname); // 清掉 URL 里的 code
        api.get(`/wechat/callback?code=${code}`)
          .then(({ data }) => {
            if (data.success && data.openid) {
              sessionStorage.setItem('wechat_openid', data.openid);
            }
          })
          .catch(() => {});
      } else if (!sessionStorage.getItem('wechat_openid')) {
        // 没有 code 也没有缓存 → 发起静默授权跳转（snsapi_base，无弹窗）
        const redirectUri = encodeURIComponent(window.location.href.split('?')[0]);
        const authUrl = `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${WECHAT_APPID}&redirect_uri=${redirectUri}&response_type=code&scope=snsapi_base&state=checkin#wechat_redirect`;
        window.location.href = authUrl;
      }
    }
  }, []);

  const handleCheckin = async (shift: string) => {
    setError('');
    setCheckingShift(shift);
    // 在发起请求前先记录当前班次列表顺序，避免 load() 后 state 异步问题
    const shiftListSnapshot = shiftStatus.map((s) => s.shift);
    try {
      // 采集 IPv6 地址用于网络验证
      const ipv6List = await collectIpv6Addresses();
      const openid = sessionStorage.getItem('wechat_openid') || '';
      const { data } = await api.post('/attendance/checkin', {
        shiftOverride: shift,
        ipv6List,
        openid,
      });
      await load();
      const name = user?.name || '同学';

      // 随机切入角度池（正常打卡）
      const normalStyles = [
        '从今天的天气或时间感切入，幽默破冰，结尾真诚鼓励',
        '用一个反问句开头，带点俏皮感，结尾给出专属于这位员工的认可',
        '从"赚钱"的角度切入，幽默激励业绩成长，语气带劲',
        '从团队/战友的角度切入，强调并肩作战的情谊，让人感觉不孤单',
        '用一个生动比喻开头，把这次打卡比作某种生活场景，接地气',
        '从"今天一定能超过昨天"的成长视角切入，充满正能量',
        '从放松解压的角度切入，先关心状态再鼓励，让人感到被理解',
        '用"悄悄话"的语气，像老朋友耳语，亲切自然，真诚又温暖',
      ];
      // 随机切入角度池（迟到安慰）
      const lateStyles = [
        '用"迟到哲学"轻松调侃，真诚安慰，幽默收尾，让人不觉得难堪',
        '先用对比手法化解压力，再聊免责政策和迟到红包的梗，结尾暖心',
        '以老朋友口吻聊"偶尔迟到是人之常情"，鼓励接下来全力冲刺',
        '用一个搞笑比喻化解压力，再轻描淡写提下福利，结尾充满正能量',
        '从"迟到的人更有故事"角度切入，调侃中带真诚，结尾鼓励冲劲',
        '用"上班迟到不如发红包"的反转逻辑，幽默带出免责政策，俏皮',
        '以"迟到小英雄"的视角，把迟到变成一种值得庆祝的勇气，温暖幽默',
      ];
      const randomNormalStyle = normalStyles[Math.floor(Math.random() * normalStyles.length)];
      const randomLateStyle = lateStyles[Math.floor(Math.random() * lateStyles.length)];

      if (data.isLate && data.record_id) {
        // 迟到：先全屏遮罩 + AI生成安慰文字，再弹出迟到专属弹窗
        setCheckinLoading(true);
        try {
          const prompt = `你是一个亲切幽默的打卡助手，专门给「${name}老师」生成独特的迟到安慰文案。场景：员工刚迟到打卡成功，需要安慰和鼓励。必须自然融入：①本月有6次免费迟到额度，这次不算啥；②顺带调侃让员工去群里盯孙老师什么时候迟到，好去抢迟到红包；③结尾叮嘱保持好心情，今天依然高效。写作风格与角度：${randomLateStyle}。字数50-60字，语言自然口语化，不要每次都用相同的句式开头，直接输出内容不要任何前缀。`;
          const text = await callGeminiAI(prompt);
          setLateAiText(text);
        } catch {
          setLateAiText('别慌！本月6次免责额度保你无忧。去群里蹲孙老师的迟到红包，顺便调整好心情，今天依然是高效的一天！');
        } finally {
          setCheckinLoading(false);
        }
        setLateReasonExpanded(false);
        setLateReason('');
        setLateAiModal({ recordId: data.record_id, shift });
      } else {
        // 正常打卡：用打卡前快照获取班次序号，避免 load() 后 state 异步导致顺序错乱
        const shiftIndex = shiftListSnapshot.indexOf(shift);
        const shiftNum = shiftIndex + 1;
        let prompt = '';
        if (shiftIndex === 0) {
          prompt = `你是一位亲切温情的打卡助手，专门给「${name}老师」生成独特的打卡祝福。场景：员工今天第一次打卡成功，准时到岗，状态不错。必须自然融入：①夸赞准时，真诚说声辛苦了；②"工作重要，心情更重要"；③幽默提醒趁没开播可以摸鱼调整状态；④鼓励准备好精神状态开始赚钱。写作风格与角度：${randomNormalStyle}。字数50-70字，语言自然去AI味，不要每次用相同句式开头，直接输出内容不要任何前缀。`;
        } else if (shiftIndex === 1) {
          prompt = `你是一位幽默睿智的创业公司老板孙老师，专门给「${name}老师」生成独特的打卡祝福。场景：员工今天第二次打卡成功，已经坚持了两场了。必须自然融入：①像战友并肩作战的语气，夸赞准时并说辛苦了；②认可这已是今天第2场，付出值得被看见；③相信努力有回报（提成/成长/业绩）；④结尾提醒开启赚钱模式。写作风格与角度：${randomNormalStyle}。字数60字左右，自然口语化，不要每次用相同句式开头，直接输出内容不要任何前缀。`;
        } else {
          prompt = `你是一位幽默睿智的创业公司老板孙老师，专门给「${name}老师」生成独特的打卡祝福。场景：员工今天第${shiftNum}次打卡成功，已经连续坚持了${shiftNum}场了。必须自然融入：①战友语气，夸赞准时并真诚说辛苦了；②强调这已是今天第${shiftNum}场，更深的认可和感谢；③坚信这些坚持一定会有回报（提成/成长/业绩）；④充满力量感地提醒开启赚钱模式。写作风格与角度：${randomNormalStyle}。字数60字左右，自然口语化，不要每次用相同句式开头，直接输出内容不要任何前缀。`;
        }
        await showAiModal('打卡成功 🎉', '✅', prompt);
      }
    } catch (e: any) {
      const backendError = e.response?.data?.error || '打卡失败，请稍后重试';
      setError(backendError);
    } finally {
      setCheckingShift(null);
    }
  };

  // 迟到AI弹窗内「我想甩锅」提交
  const handleLateAiSubmit = async () => {
    if (!lateAiModal) return;
    setSubmittingLate(true);
    try {
      await api.post('/attendance/late-apply', { record_id: lateAiModal.recordId, reason: lateReason.trim() || '无' });
      setLateSubmitted((prev) => [...prev, lateAiModal.recordId]);
    } catch {
      // 忽略重复提交等错误
    } finally {
      setSubmittingLate(false);
      setLateAiModal(null);
      setLateReasonExpanded(false);
      setLateReason('');
    }
  };

  const closeLateAiModal = () => {
    setLateAiModal(null);
    setLateReasonExpanded(false);
    setLateReason('');
  };

  // 历史迟到记录「提交说明」弹窗提交
  const handleLateModalSubmit = async () => {
    if (!lateModal) return;
    setSubmittingLateModal(true);
    try {
      await api.post('/attendance/late-apply', { record_id: lateModal.recordId, reason: lateModalReason.trim() || '无' });
      setLateSubmitted((prev) => [...prev, lateModal.recordId]);
      setLateModal(null);
      setLateModalReason('');
    } catch {
      setLateModal(null);
    } finally {
      setSubmittingLateModal(false);
    }
  };

  const handleTempCheckin = async () => {
    if (!tempReason.trim()) return;
    setSubmittingTemp(true);
    try {
      // 采集 IPv6 地址用于网络验证
      const ipv6List = await collectIpv6Addresses();
      await api.post('/attendance/temporary', {
        reason: tempReason.trim(),
        ipv6List,
      });
      setTempModal(false);
      setTempReason('');
      await load();
      const name = user?.name || '同学';
      const prompt = `你是一个热情活泼的打卡助手。请生成一段话，开头用「${name}老师」称呼，场景是员工进行了一次临时上播打卡，是额外付出，内容要表达感谢和钦佩，鼓励员工加油冲，风格热情正能量，3-4句话，50-80字，直接输出内容不要任何前缀。`;
      await showAiModal('临时上播打卡成功 ⚡', '⚡', prompt);
    } catch (e: any) {
      const backendError = e.response?.data?.error || '临时打卡失败';
      setError(backendError);
    } finally {
      setSubmittingTemp(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-gray-400">加载中...</div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 打卡中全屏遮罩 */}
      {checkinLoading && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60]">
          <div className="bg-white rounded-2xl shadow-2xl px-10 py-8 flex flex-col items-center gap-4">
            <div className="w-12 h-12 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
            <p className="text-gray-700 font-medium text-sm">正在打卡中...</p>
          </div>
        </div>
      )}

      {/* 当前时间卡片 */}
      <div className="bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl shadow-sm p-6 text-center">
        <p className="text-sm text-blue-100 mb-2">{dayjs(now).locale('zh-cn').format('YYYY年MM月DD日 dddd')}</p>
        <p className="text-6xl font-bold text-white tracking-tight">
          {dayjs(now).format('HH:mm')}
          <span className="text-3xl font-semibold text-blue-200 ml-2">{dayjs(now).format('ss')}</span>
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-600 rounded-lg px-4 py-3 text-sm flex items-start gap-2">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          <span className="whitespace-pre-wrap flex-1">{error}</span>
          <button className="ml-auto text-red-400 hover:text-red-600" onClick={() => setError('')}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* 班次打卡列表 */}
      <div className="bg-white rounded-2xl shadow-sm p-6">
        <h3 className="font-semibold text-gray-800 mb-4">今日班次打卡</h3>

        {shiftStatus.length === 0 ? (
          <p className="text-gray-400 text-sm text-center py-4">未配置班次时间，请联系管理员</p>
        ) : (
          <div className="space-y-3">
            {shiftStatus.map(({ shift, record, canCheckin }) => {
              const isDone = !!record;
              const isLate = record?.status === 'late';
              const hasLateApp = lateSubmitted.includes(record?.id) || !!record?.late_reason;

              return (
                <div
                  key={shift}
                  className={`flex items-center justify-between rounded-xl px-4 py-3 border ${isDone
                      ? isLate
                        ? 'bg-yellow-50 border-yellow-200'
                        : 'bg-green-50 border-green-200'
                      : canCheckin
                        ? 'bg-blue-50 border-blue-200'
                        : 'bg-gray-50 border-gray-200'
                    }`}
                >
                  <div className="flex items-center gap-3">
                    {isDone ? (
                      isLate ? (
                        <Clock size={20} className="text-yellow-500" />
                      ) : (
                        <CheckCircle size={20} className="text-green-500" />
                      )
                    ) : canCheckin ? (
                      <div className="w-5 h-5 rounded-full border-2 border-blue-400" />
                    ) : (
                      <Lock size={18} className="text-gray-400" />
                    )}

                    <div>
                      <p className={`font-medium text-sm ${isDone ? (isLate ? 'text-yellow-700' : 'text-green-700') : canCheckin ? 'text-blue-700' : 'text-gray-500'}`}>
                        {shift} 班次
                      </p>
                      {isDone && (
                        <p className="text-xs text-gray-500 mt-0.5">
                          {isLate ? '迟到' : '正常'} · {dayjs(record.checkin_at).format('HH:mm:ss')}
                        </p>
                      )}
                      {!isDone && !canCheckin && (
                        <p className="text-xs text-gray-400 mt-0.5">未到打卡时间</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* 历史迟到记录「提交说明」按钮 */}
                    {isDone && isLate && !hasLateApp && (
                      <button
                        onClick={() => setLateModal({ recordId: record.id, shift })}
                        className="text-xs bg-yellow-500 text-white px-3 py-1 rounded-lg hover:bg-yellow-600"
                      >
                        提交说明
                      </button>
                    )}
                    {isDone && isLate && hasLateApp && (
                      <span className="text-xs text-yellow-600 bg-yellow-100 px-2 py-0.5 rounded-full">已提交说明</span>
                    )}

                    {/* 打卡按钮 */}
                    {!isDone && canCheckin && (
                      <button
                        onClick={() => handleCheckin(shift)}
                        disabled={checkingShift === shift}
                        className="text-sm bg-blue-600 text-white px-5 py-2 rounded-xl hover:bg-blue-700 disabled:opacity-50 font-medium"
                      >
                        {checkingShift === shift ? '打卡中...' : '立即打卡'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 临时上播记录 */}
      {temporaryRecords.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm p-6">
          <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <Zap size={16} className="text-purple-500" />
            今日临时上播
          </h3>
          <div className="space-y-2">
            {temporaryRecords.map((r) => (
              <div key={r.id} className="flex items-start justify-between bg-purple-50 border border-purple-200 rounded-xl px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-purple-700">{dayjs(r.checkin_at).format('HH:mm:ss')} · 临时上播</p>
                  <p className="text-xs text-gray-500 mt-0.5">{r.temporary_reason}</p>
                </div>
                <CheckCircle size={18} className="text-purple-400 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 欢迎信息 */}
      <div className="bg-blue-50 rounded-xl px-4 py-3 text-sm text-blue-700">
        您好，<strong>{user?.name}</strong>！祝您工作愉快
      </div>

      {/* 临时上播入口：全宽醒目区块 */}
      <button
        onClick={() => setTempModal(true)}
        className="w-full flex items-center justify-center gap-3 bg-gradient-to-r from-purple-500 to-violet-600 text-white px-6 py-4 rounded-2xl shadow-md hover:from-purple-600 hover:to-violet-700 active:scale-[0.98] transition-all"
      >
        <Zap size={22} className="shrink-0" />
        <div className="text-left">
          <p className="font-semibold text-base leading-tight">临时上播打卡</p>
          <p className="text-purple-200 text-xs mt-0.5">点击记录本次临时上播</p>
        </div>
      </button>

      {/* 迟到专属 AI 安慰弹窗 */}
      {lateAiModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[70] px-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 relative overflow-hidden">
            {/* 顶部装饰渐变条（黄橙色调）*/}
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-yellow-400 via-orange-400 to-pink-400 rounded-t-2xl" />

            {/* 关闭按钮 */}
            <button
              onClick={closeLateAiModal}
              className="absolute top-4 right-4 text-gray-300 hover:text-gray-500 transition-colors"
            >
              <X size={18} />
            </button>

            {/* 标题区 */}
            <div className="text-center mb-4 mt-1">
              <div className="text-4xl mb-2">😅</div>
              <h3 className="font-semibold text-gray-800 text-base">迟到没关系</h3>
            </div>

            {/* AI 安慰内容区 */}
            <div className="bg-gradient-to-br from-yellow-50 to-orange-50 rounded-xl px-4 py-4 min-h-[80px] flex items-center justify-center border border-yellow-100 mb-4">
              <p className="text-gray-700 text-sm leading-relaxed text-center whitespace-pre-wrap">{lateAiText}</p>
            </div>

            {/* 展开的甩锅输入区 */}
            {lateReasonExpanded && (
              <div className="mb-4">
                <textarea
                  value={lateReason}
                  onChange={(e) => setLateReason(e.target.value)}
                  placeholder="说说你的锅从哪儿来的？（可以不填）"
                  rows={3}
                  className="w-full border border-yellow-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 resize-none bg-yellow-50"
                />
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={closeLateAiModal}
                    className="flex-1 border rounded-xl py-2 text-xs text-gray-500 hover:bg-gray-50"
                  >
                    跳过不填
                  </button>
                  <button
                    onClick={handleLateAiSubmit}
                    disabled={submittingLate}
                    className="flex-1 bg-yellow-500 text-white rounded-xl py-2 text-xs hover:bg-yellow-600 disabled:opacity-50"
                  >
                    {submittingLate ? '提交中...' : '甩出去！'}
                  </button>
                </div>
              </div>
            )}

            {/* 底部操作区 */}
            <div className={`flex ${lateReasonExpanded ? 'hidden' : 'items-center justify-between'}`}>
              {/* 左下角：我想甩锅小按钮 */}
              {!lateSubmitted.includes(lateAiModal.recordId) && (
                <button
                  onClick={() => setLateReasonExpanded(true)}
                  className="text-xs text-yellow-500 underline underline-offset-2 hover:text-yellow-600"
                >
                  我想甩锅
                </button>
              )}
              {lateSubmitted.includes(lateAiModal.recordId) && (
                <span className="text-xs text-yellow-600 bg-yellow-100 px-2 py-0.5 rounded-full">锅已甩出 ✓</span>
              )}

              {/* 右下角：知道了按钮 */}
              <button
                onClick={closeLateAiModal}
                className="bg-gradient-to-r from-yellow-500 to-orange-500 text-white rounded-xl px-5 py-2.5 text-sm font-medium hover:from-yellow-600 hover:to-orange-600 transition-all"
              >
                知道了，开始工作！
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 历史迟到「提交说明」弹窗（班次卡片上的按钮触发）*/}
      {lateModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[70] px-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-800">迟到说明申请</h3>
              <button onClick={() => { setLateModal(null); setLateModalReason(''); }} className="text-gray-400 hover:text-gray-600">
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-500 mb-3">
              您在 <strong>{lateModal.shift}</strong> 班次的打卡被标记为<span className="text-yellow-600 font-medium">迟到</span>，可填写说明原因（可选）。
            </p>
            <textarea
              value={lateModalReason}
              onChange={(e) => setLateModalReason(e.target.value)}
              placeholder="请填写迟到原因，例如：地铁故障、家中突发情况等..."
              rows={4}
              className="w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 resize-none"
            />
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => { setLateModal(null); setLateModalReason(''); }}
                className="flex-1 border rounded-xl py-2.5 text-sm text-gray-600 hover:bg-gray-50"
              >
                跳过不填
              </button>
              <button
                onClick={handleLateModalSubmit}
                disabled={submittingLateModal}
                className="flex-1 bg-yellow-500 text-white rounded-xl py-2.5 text-sm hover:bg-yellow-600 disabled:opacity-50"
              >
                {submittingLateModal ? '提交中...' : '提交说明'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 临时上播弹窗 */}
      {tempModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[70] px-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-800 flex items-center gap-2">
                <Zap size={18} className="text-purple-500" />
                临时上播打卡
              </h3>
              <button onClick={() => setTempModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-500 mb-3">请填写本次临时上播的原因，将与打卡记录一并保存。</p>
            <textarea
              value={tempReason}
              onChange={(e) => setTempReason(e.target.value)}
              placeholder="请填入临时上播的原因，例如设备故障导致延期、618大促加场等"
              rows={4}
              className="w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400 resize-none"
            />
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => { setTempModal(false); setTempReason(''); }}
                className="flex-1 border rounded-xl py-2.5 text-sm text-gray-600 hover:bg-gray-50"
              >
                取消
              </button>
              <button
                onClick={handleTempCheckin}
                disabled={submittingTemp || !tempReason.trim()}
                className="flex-1 bg-purple-600 text-white rounded-xl py-2.5 text-sm hover:bg-purple-700 disabled:opacity-50"
              >
                {submittingTemp ? '打卡中...' : '确认打卡'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI 祝福弹窗（正常打卡 / 临时上播）*/}
      {aiModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[70] px-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 relative overflow-hidden">
            {/* 顶部装饰渐变条 */}
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400 rounded-t-2xl" />

            {/* 关闭按钮 */}
            <button
              onClick={() => setAiModal(null)}
              className="absolute top-4 right-4 text-gray-300 hover:text-gray-500 transition-colors"
            >
              <X size={18} />
            </button>

            {/* 标题区 */}
            <div className="text-center mb-5 mt-1">
              <div className="text-4xl mb-2">{aiModal.icon}</div>
              <h3 className="font-semibold text-gray-800 text-base">{aiModal.title}</h3>
            </div>

            {/* AI 内容区 */}
            <div
              ref={aiTextRef}
              className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl px-4 py-4 min-h-[80px] flex items-center justify-center border border-blue-100"
            >
              <p className="text-gray-700 text-sm leading-relaxed text-center whitespace-pre-wrap">{aiText}</p>
            </div>

            {/* 底部按钮 */}
            <button
              onClick={() => setAiModal(null)}
              className="mt-4 w-full bg-gradient-to-r from-blue-500 to-indigo-600 text-white rounded-xl py-2.5 text-sm font-medium hover:from-blue-600 hover:to-indigo-700 transition-all"
            >
              知道了，开始工作！
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const { request, chinese } = window.viviIM;
const t = (en, zh) => chinese ? zh : en;
const el = id => document.getElementById(id);
const label = (id, text, visible = true, required = true) => {
  const field = el(id);
  field.parentElement.hidden = !visible;
  field.required = required && visible;
  field.previousElementSibling.textContent = text;
};
const names = { telegram:'Telegram', discord:'Discord', slack:'Slack', feishu:'飞书', lark:'Lark',
  wechat:t('WeChat','微信'), wecom:t('WeCom','企业微信'), dingtalk:t('DingTalk','钉钉'), qq:'QQ' };
const states = { starting:t('Starting','启动中'), running:t('Running','运行中'), off:t('Off','未启用'),
  locked:t('Cannot access encrypted storage','无法访问加密存储'), retrying:t('Connection failed, retrying','连接失败，正在重试'),
  replyFailed:t('Delivery failed','回复失败'), startup:t('Refresh after startup','启动后请刷新'),
  invalid:t('Check credentials, IDs and session','请检查凭据、ID 和会话'), failed:t('Check connection and retry','请检查连接后重试'),
  pending:t('Scan and confirm, then check again','扫码确认后再次检查'), expired:t('Scan a new code','请重新扫码'),
  'code-required':t('Enter verification code','请输入验证码'), ready:t('Paired','配对成功') };
document.querySelector('h1').textContent = t('IM bots','IM 机器人');
el('intro').textContent = t('Control a local ViviPI session from your phone. Keep this computer awake and ViviPI running.',
 '从手机控制本机 ViviPI 会话。请保持电脑唤醒并让 ViviPI 持续运行。');
el('refresh').textContent = t('Refresh','刷新');
el('enable').textContent = t('Enable or replace','启用或替换');
el('disable').textContent = t('Disable and forget','停用并删除配置');
el('scan').textContent = t('Pair WeChat','微信扫码配对');
el('poll').textContent = t('Check pairing','检查配对');
document.querySelector('summary').textContent = t('Usage and API','使用说明与 API');
el('guide').textContent = t('Create a local session first. Use a dedicated bot with read and send permissions. Enter the authorized sender ID and select a session. Prefer private chats. Everyone in a group can read replies. Send text, /status or /stop. Approve tools on the desktop. Credentials are encrypted locally. Direct platform connection, no public IM API or LAN listener. Disable removes the binding without stopping an existing task.',
'请先新建本机会话，使用有收发消息权限的专用机器人，填写授权发送者 ID 并选择会话。建议使用私聊，群内所有成员都能看到回复。发送文字即可交互，/status 查询状态，/stop 中断机器人发起的任务。工具授权在电脑上处理。凭据在本机加密保存，桌面端直连平台，无公开 IM API，无需开启局域网服务。停用会删除绑定，已开始的任务继续运行。');
label('channel', t('Platform','平台'));
label('sessionId',t('Local session','本机会话'));
let data, pairing;
async function run(fn) {
  el('notice').textContent = '';
  try { await fn(); } catch (e) { el('notice').textContent = states[e.message] || states.failed; }
}
async function call(action, input) {
  const result = await request(action, input);
  if (result.error) throw new Error(result.error);
  return result;
}
function select() {
  const c = el('channel').value;
  const bot = data.channels.find(row => row.channel === c);
  pairing = undefined;
  el('wechat').hidden = c !== 'wechat';
  el('poll').hidden = el('code').hidden = document.querySelector('img').hidden = true;
  const app = ['feishu','lark','wecom','dingtalk','qq'].includes(c);
  const optional = ['wecom','dingtalk'].includes(c);
  label('appId', c === 'wecom' ? 'Bot ID' : c === 'dingtalk' ? 'Client ID' : 'App ID',app);
  label('token', app ? 'Secret' : 'Bot token', c !== 'wechat');
  label('sender', t('Allowed sender ID','授权发送者 ID') + (['lark','feishu'].includes(c) ? ' (open_id)' : ''), c !== 'wechat');
  label('chat', optional ? t('Chat ID (empty for private messages)','聊天 ID（私聊留空）') : t('Chat ID','聊天 ID'),
    optional || ['lark','feishu','slack','discord'].includes(c), !optional);
  for (const key of ['appId','sender','chat','token']) el(key).value = bot[key] || '';
  el('sessionId').value = bot.session?.id || '';
  el('disable').disabled = bot.status === 'off';
  el('current').textContent = [states[bot.status], bot.session?.title, bot.sender].filter(Boolean).join(' · ');
  el('notice').textContent = '';
}
async function refresh() {
  data = await call('list');
  const c = el('channel').value;
  el('channel').replaceChildren(...data.channels.map(b => new Option(names[b.channel]+' · '+states[b.status],b.channel)));
  if (c) el('channel').value = c;
  el('sessionId').replaceChildren(new Option(t('Choose a session','请选择会话'),''),
    ...data.sessions.map(s => new Option([s.project,s.title,s.id.slice(-8)].filter(Boolean).join(' · '),s.id)));
  select();
}
el('channel').onchange = select;
el('refresh').onclick = () => run(refresh);
el('scan').onclick = () => run(async () => {
  const qr = await call('qr');
  pairing = qr.id;
  document.querySelector('img').src = qr.image;
  document.querySelector('img').hidden = el('poll').hidden = false;
});
el('poll').onclick = () => run(async () => {
  const r = await call('poll',{id:pairing,code:el('code').value});
  el('code').value = '';
  el('code').hidden = r.state !== 'code-required';
  el('current').textContent = [states[r.state], r.sender].filter(Boolean).join(' · ');
});
el('disable').onclick = () => run(async () => {
  await call('disable',{channel:el('channel').value});
  await refresh();
});
document.querySelector('form').onsubmit = e => {
  e.preventDefault();
  void run(async () => {
    const input = { pairing };
    for (const k of ['channel','sessionId','appId','token','sender','chat']) input[k] = el(k).value.trim();
    await call('enable', input);
    await refresh();
  });
};
void run(refresh);

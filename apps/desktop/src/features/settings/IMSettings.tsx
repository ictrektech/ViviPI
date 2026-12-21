import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Check, ChevronLeft, ChevronRight, CircleHelp, LoaderCircle, MessageSquarePlus, RefreshCw, ShieldCheck } from "lucide-react";
import { IPC } from "@pi-desktop/shared";
import { invoke } from "../../lib/api";
import "./im-settings.css";

const icons = import.meta.glob<string>("./bot-icons/*.png", { eager: true, import: "default" });
type Session = { id: string; title?: string; project?: string };
type Channel = { channel: string; status: string; sender?: string; appId?: string; chat?: string; session?: Session };
type Catalog = { sessions: Session[]; channels: Channel[] };
type Pair = { id: string; image: string; state: string; sender?: string };
type Translate = (en: string, zh: string) => string;
const labels = (t: Translate): Record<string,string> => ({
  wechat: t("WeChat","微信"), feishu: t("Feishu","飞书"), wecom: t("WeCom","企业微信"),
  dingtalk: t("DingTalk","钉钉"), qq: "QQ", telegram: "Telegram", lark: "Lark", slack: "Slack", discord: "Discord",
});
const icon = (c: string) => <img alt="" src={icons["./bot-icons/" + (c === "lark" ? "feishu" : c) + ".png"]} />;
const status = (s: string, t: Translate) => ({
  off: t("Set up","未配置"), running: t("Running","运行中"), starting:t("Starting","正在启动"),
  locked:t("Storage locked","凭据已锁定"), retrying:t("Reconnecting","正在重连"), replyFailed:t("Reply failed","回复失败"),
}[s] ?? s);

function failure(error: unknown, t: Translate) {
  const reason = error instanceof Error ? error.message : "";
  return ({
    startup: t("ViviPI is starting. Refresh in a moment.","ViviPI 正在启动，请稍后刷新。"),
    invalid: t("Check the IDs, credentials and selected session.","请核对账号、凭据和所选会话是否有效。"),
    locked: t("Unlock the system credential store and retry.","请解锁系统凭据存储后重试。"),
    secret: t("Enter the secret for the new app ID.","更换应用 ID 后请填写对应密钥。"),
  }[reason] ?? t("Connection failed. Check your network and try again.","连接失败，请检查网络后重试。"));
}

async function call<T>(language: string, action: string, input?: unknown) {
  const result = await invoke<T & {error?:string}>(IPC.invoke.viviSettings,"im",language,action,input);
  if (result.error) throw new Error(result.error);
  return result;
}

export function IMSettings({ language }: { language: string }) {
  const t: Translate = (en, zh) => language.startsWith("zh") ? zh : en;
  const [data, setData] = useState<Catalog>();
  const [current, select] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    setLoading(true);
    try {
      const next = await call<Catalog>(language, "list");
      if (id === sequence.current) { setData(next); setError(null); }
    } catch (e) { if (id === sequence.current) setError(e); }
    finally { if (id === sequence.current) setLoading(false); }
  }, [language]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => { if (!document.hidden && !current) void refresh(); }, 15000);
    return () => { clearInterval(timer); ++sequence.current; };
  }, [current, refresh]);
  const names = labels(t);
  const bot = data?.channels.find(b => b.channel === current);
  const ordered = Object.keys(names).flatMap(c => data?.channels.filter(b => b.channel === c) ?? []);
  const configured = ordered.filter(b => b.status !== "off");
  return <div className="im-settings">
    <header className="settings-page-header">
      <span className="settings-page-icon"><Bot size={20}/></span>
      <div className="settings-page-heading">
        <h1 className="settings-section-title">{t("IM bots","IM 机器人")}</h1>
        <p className="settings-page-subtitle">{t("Message a bot on your phone to control a local ViviPI session.","用手机给机器人发消息，控制这台电脑上的 ViviPI 会话。")}</p>
      </div>
      <button className="im-refresh" aria-label={t("Refresh","刷新")} title={t("Refresh","刷新")} disabled={loading} onClick={refresh}><RefreshCw size={16} className={loading ? "im-spin" : ""}/></button>
    </header>
    {!!error && <p className="im-error" role="alert">{failure(error,t)}</p>}
    {bot && data ? <BotSetup key={current} {...{language,bot,t,refresh}} sessions={data.sessions} back={() => select("")}/> :
      <>
        {configured.length > 0 && <><h2>{t("My bots","我的机器人")}</h2>
          <div className="im-bound">{configured.map(b => <button key={b.channel} onClick={()=>select(b.channel)}>
            {icon(b.channel)}<span><strong>{names[b.channel]}</strong><small>{b.session?.title || b.sender}</small></span>
            <span className="im-state" data-status={b.status}>{status(b.status,t)}</span><ChevronRight size={15}/>
          </button>)}</div></>}
        {ordered.length > configured.length && <>
          <h2>{t("Choose a platform","选择平台")}</h2>
          <div className="im-platforms">{ordered.filter(b => b.status === "off").map(({channel:c}) =>
            <button key={c} onClick={()=>select(c)}>{icon(c)}<span><strong>{names[c]}</strong>
              <small>{c === "wechat" ? t("Scan QR code","扫码连接") : ["discord","telegram","slack"].includes(c) ? t("Bot token","机器人令牌") : t("App credentials","应用凭据")}</small></span>
              <ChevronRight size={15}/></button>)}</div>
        </>}
        <div className="im-info"><ShieldCheck size={17}/><span>{t("Only the sender you authorize can start tasks. Credentials are encrypted on this computer.","只有指定的发送者能发起任务。凭据仅在这台电脑上加密保存。")}</span></div>
      </>}
    <details className="im-guide"><summary><CircleHelp size={15}/>{t("Usage and API","使用说明与 API")}</summary>
      <p>{t("Keep ViviPI running. Send text to the bot, /status to check activity or /stop to interrupt its current task. Approve tools on this computer. Replies are visible to everyone in the chat. Use a private chat whenever possible.","请保持 ViviPI 运行。给机器人发文字即可交互，/status 查询状态，/stop 中断它发起的任务。工具授权在本机处理。群成员都能看到回复，建议使用私聊。")}</p>
      <p>{t("Use a dedicated bot with read and send permissions. Check credentials, platform permissions and other consumers if delivery fails. The desktop connects directly to the platform without a LAN listener or public IM API. Disconnecting deletes the local binding and credentials. Active tasks continue.","请使用有收发权限的专用机器人。收不到回复时请检查凭据、平台权限及是否有其他客户端在收取消息。桌面端直连平台，无需开启局域网服务，无公开 IM 接口。解除绑定会删除本机配置和凭据，已启动的任务继续执行。")}</p>
    </details>
  </div>;
}

type SetupProps = { language: string; bot: Channel; sessions: Session[]; t: Translate; refresh: () => Promise<void>; back: () => void };
function BotSetup({ language, bot, sessions, t, refresh, back }: SetupProps) {
  const c = bot.channel;
  const connected = !!bot.session;
  const wechat = c === "wechat";
  const feishu = c === "feishu" || c === "lark";
  const optional = c === "wecom" || c === "dingtalk";
  const app = feishu || optional || c === "qq";
  const [sessionId,setSession] = useState(bot.session?.id ?? "");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<unknown>(null);
  const [pair,setPair] = useState<Pair>();
  const [pairing,setPairing] = useState(wechat && !connected);
  const [code,setCode] = useState("");
  const [token,setToken] = useState("");
  const [appId,setApp] = useState(bot.appId ?? "");
  const [sender,setSender] = useState(bot.sender ?? "");
  const [chat,setChat] = useState(bot.chat ?? "");
  const generation = useRef(0);
  const languageRef = useRef(language);
  languageRef.current = language;
  const scan = useCallback(async () => {
    const id = ++generation.current;
    setPairing(true); setError(null); setPair(undefined); setCode("");
    try {
      const qr = await call<Pair>(languageRef.current,"qr");
      if (generation.current === id) setPair({...qr,state:"pending"});
    } catch(e) { if (generation.current === id) setError(e); }
  },[]);
  useEffect(() => {
    // Schedule once after mounting, including React Strict Mode remounts.
    const timer = wechat && !connected ? setTimeout(() => void scan(), 0) : undefined;
    return () => { clearTimeout(timer); ++generation.current; };
  },[wechat,connected,scan]);
  useEffect(() => {
    if (!pair || pair.state !== "pending") return;
    const id = generation.current;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const result = await call<Pick<Pair,"state"|"sender">>(languageRef.current,"poll",{id:pair.id,code});
        if (!active || id !== generation.current) return;
        setCode(""); setPair({...pair,...result});
      } catch(e) { if (active && id === generation.current) { setError(e); setPair(undefined); } }
    }, code ? 0 : 1300);
    return () => { active = false; clearTimeout(timer); };
  },[pair,code]);
  const ready = wechat ? (!pairing && connected) || pair?.state === "ready" :
    (connected || !!token.trim()) && !!sender.trim() && (!app || !!appId.trim()) && (!(feishu || c === "discord" || c === "slack") || !!chat.trim());
  async function execute(action: string) {
    setBusy(true); setError(null);
    try {
      if (action === "create") {
        const created = await call<{id:string}>(language,"create");
        await refresh(); setSession(created.id);
      } else {
        const result = await call<{cancelled?:boolean}>(language,action,{channel:c,sessionId,token:token.trim(),sender:sender.trim(),chat:chat.trim(),appId:appId.trim(),pairing:pair?.id});
        if (!result.cancelled) { await refresh(); back(); }
      }
    } catch(e) { setError(e); }
    finally { setBusy(false); }
  }
  const fields = [
    ...(app ? [{label:c === "wecom" ? "Bot ID" : c === "dingtalk" ? "Client ID" : "App ID", value:appId, change:setApp, hint:feishu ? "cli_…" : ""}] : []),
    {label:app ? (c === "dingtalk" ? "Client Secret" : "App Secret") : t("Bot token","机器人令牌"), value:token, change:setToken, secret:true, hint:connected ? t("Leave blank to keep current credentials","留空保留现有凭据") : ""},
    {label:t("Allowed sender ID","授权发送者 ID"),value:sender,change:setSender,hint:feishu ? "open_id · ou_…" : c === "telegram" ? t("Numeric Telegram user ID","Telegram 数字用户 ID") : ""},
    ...(feishu || optional || c === "discord" || c === "slack" ? [{label:t("Chat ID","聊天 ID"), value:chat,change:setChat,hint:optional ? t("Leave blank for private messages","私聊请留空") : feishu ? "oc_…" : ""}] : []),
  ];
  return <>
    <button className="im-back" disabled={busy} onClick={back}><ChevronLeft size={15}/>{t("All platforms","全部平台")}</button>
    <div className="im-setup">
      <div className="im-heading">{icon(c)}<strong>{labels(t)[c]}</strong>{bot.status !== "off" && <span className="im-state" data-status={bot.status}>{status(bot.status,t)}</span>}</div>
      {wechat ? <div className="im-pair">
        {pairing && pair?.state !== "ready" ? <>
          {pair && pair.state !== "expired" && <img className="im-qr" src={pair.image} alt={t("WeChat pairing code","微信配对二维码")}/>}
          <div aria-live="polite">
            {pair?.state === "expired" ? <strong>{t("QR code expired","二维码已过期")}</strong> :
            pair?.state === "code-required" ? <><label>{t("Verification code","微信验证码")}<input autoComplete="one-time-code" inputMode="numeric" value={code} onChange={e=>setCode(e.target.value)}/></label>
            <button className="primary" disabled={!/^\d{4,10}$/.test(code)} onClick={()=>setPair({...pair,state:"pending"})}>{t("Verify","验证")}</button></> :
            !error && <><strong>{t("Scan with WeChat","用微信扫一扫")}</strong><p>{t("Confirm on your phone. This page updates automatically.","扫码后在手机上确认，配对结果会自动显示。")}</p>
            <small><LoaderCircle size={14} className="im-spin"/>{pair ? t("Waiting for confirmation","等待手机确认") : t("Getting QR code…","正在获取二维码…")}</small></>}
            {pair?.state !== "code-required" && (pair || error) ? <button className="im-link" onClick={scan}>{t("Get a new code","刷新二维码")}</button> : null}
          </div>
        </> : <><Check size={18}/><strong>{pair?.sender || bot.sender}</strong><button className="im-link" onClick={scan}>{t("Pair again","重新配对")}</button></>}
      </div> : <>
        <p>{feishu ? t("Use the app ID and secret from the developer console. Grant message history and sending permissions.","从开发者后台获取应用 ID 和密钥，并开通读取聊天记录、发送消息权限。") :
        c === "telegram" ? t("Create a bot with /newbot in @BotFather. Only private messages are accepted.","在 Telegram 的 @BotFather 中发送 /newbot 创建机器人。仅接收私聊消息。") :
        t("Use the bot credentials from the platform developer console and authorize your own account.","请填写平台开发者后台的机器人凭据，并授权你自己的账号。")}</p>
        <div className="im-fields">{fields.map(f=><label key={f.label}>{f.label}<input autoComplete="off" type={"secret" in f ? "password" : "text"} value={f.value} onChange={e=>f.change(e.target.value)} placeholder={f.hint}/></label>)}</div>
      </>}
      {(!wechat || ready) && <div className="im-session">
        <div><strong>{t("Local session","本机会话")}</strong>
        <button className="im-link" disabled={busy} onClick={()=>execute("create")}><MessageSquarePlus size={15}/>{t("New session","新建会话")}</button></div>
        {sessions.length ? <select aria-label={t("Local session","本机会话")} value={sessionId} onChange={e=>setSession(e.target.value)}>
          <option value="">{t("Choose a session","请选择会话")}</option>
          {sessions.map((s,index)=><option key={s.id} value={s.id}>{[s.project,s.title || t("Untitled","未命名会话")+" "+(index+1)].filter(Boolean).join(" · ")}</option>)}
        </select> : <p>{t("Create a session here to receive messages.","还没有可用的本机会话，可直接新建一个。")}</p>}
      </div>}
      {!!error && <p className="im-error" role="alert">{failure(error,t)}</p>}
      {(connected || !wechat || ready || bot.status === "locked") && <footer>
        {bot.status !== "off" && <button className="im-danger" disabled={busy} onClick={()=>execute("disable")}>{t("Disconnect","解除绑定")}</button>}
        {(!wechat || ready) && <button className="primary" disabled={busy || !ready || !sessions.some(s=>s.id===sessionId)} onClick={()=>execute("enable")}>{connected ? t("Save changes","保存更改") : t("Connect bot","连接机器人")}</button>}
      </footer>}
    </div>
  </>;
}

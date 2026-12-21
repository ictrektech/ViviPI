import { isString } from "./json-types.mjs";
import { randomInt, randomUUID } from "node:crypto";

const base = "https://ilinkai.weixin.qq.com";
const logins = new Map();
const clientHeaders = { "iLink-App-ClientVersion": "1" };

export class WeChatSessionExpired extends Error {}

async function request(origin, path, options = {}) {
  const response = await fetch(origin + "/ilink/bot/" + path, {
    redirect: "error", signal: AbortSignal.timeout(35_000), ...options,
  });
  if (!response.ok) throw new Error(`WeChat HTTP ${response.status}`);
  const payload = await response.json();
  const data = payload.data ?? payload;
  const codes = [payload.ret, payload.errcode, data.ret, data.errcode].filter(Boolean).map(Number);
  if (codes.includes(-14)) throw new WeChatSessionExpired("WeChat session expired");
  if (codes.some(code => code !== 0)) throw new Error("WeChat refused the request");
  return data;
}

function wechatOrigin(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port ||
      !/^(?:[a-z0-9-]+\.)*weixin\.qq\.com$/i.test(parsed.hostname)) {
    throw new Error("Invalid WeChat API origin");
  }
  return parsed.origin;
}

function botHeaders(token) {
  return Object.assign({ ...clientHeaders, "content-type": "application/json", AuthorizationType: "ilink_bot_token", "X-WECHAT-UIN": Buffer.from(String(randomInt(0, 0x1_0000_0000))).toString("base64") },
           token ? { authorization: `Bearer ${token}` } : undefined);
}

export async function startWechatLogin(account, render) {
  const now = Date.now();
  for (const [id, session] of logins) if (session.expires < now || session.account === account) logins.delete(id);
  if (logins.size >= 100) throw new Error("Too many active WeChat login requests");
  const payload = await request(base, "get_bot_qrcode?bot_type=3", {
    method: "POST", headers: botHeaders(), body: JSON.stringify({ local_token_list: [] }),
  });
  const { qrcode, qrcode_img_content: content } = payload;
  if (!isString(qrcode) || !isString(content) || content.length > 2048 || !content) {
    throw new Error("WeChat did not return a QR code");
  }
  const id = randomUUID();
  const image = /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(content) ?
    content : `data:image/svg+xml;base64,${Buffer.from(await render(content)).toString("base64")}`;
  logins.set(id, { account, qrcode, origin: base, expires: now + 300_000 });
  return { id, image };
}

export async function pollWechatLogin(account, id, verifyCode = "") {
  const login = logins.get(id);
  if (!login || login.expires <= Date.now() || login.account !== account) return { state: "expired" };
  if (login.credentials) return { state: "ready", sender: login.credentials.sender };
  if (login.polling) return { state: "pending" };
  login.polling = true;
  try {
    const params = new URLSearchParams({ qrcode: login.qrcode });
    if (/^\d{4,10}$/.test(verifyCode)) params.set("verify_code", verifyCode);
    const payload = await request(login.origin, `get_qrcode_status?${params}`, { headers: clientHeaders });
    const status = String(payload.status ?? "");
    if (status === "confirmed" && payload.bot_token && payload.ilink_bot_id && payload.ilink_user_id) {
      login.credentials = {
        token: payload.bot_token, sender: payload.ilink_user_id, appId: payload.ilink_bot_id,
        origin: payload.baseurl ? wechatOrigin(payload.baseurl) : base,
      };
      return { state: "ready", sender: login.credentials.sender };
    }
    if (status === "scaned_but_redirect" && payload.redirect_host) {
      login.origin = wechatOrigin(`https://${payload.redirect_host}`);
    }
    if (status.includes("need_verifycode")) return { state: "code-required" };
    if (["expired", "verify_code_blocked", "binded_redirect"].includes(status)) {
      logins.delete(id);
      return { state: "expired" };
    }
    return { state: "pending" };
  } catch (error) {
    if (error.name === "TimeoutError") return { state: "pending" };
    throw error;
  } finally {
    login.polling = false;
  }
}

export function wechatCredentials(account, id) {
  const login = logins.get(id);
  if (!login?.credentials || login.account !== account || login.expires <= Date.now()) return;
  return login.credentials;
}

async function botRequest(settings, method, body, timeout = 35_000) {
  return request(wechatOrigin(settings.origin ?? base), method, {
    method: "POST", headers: botHeaders(settings.token), signal: AbortSignal.timeout(timeout),
    body: JSON.stringify({ ...body, base_info: { channel_version: "2.0.0" } }),
  });
}

function sendItem(settings, chat, item) {
  return botRequest(settings, "sendmessage", { msg: {
    from_user_id: settings.appId, to_user_id: chat.id, client_id: randomUUID(),
    message_type: 2, message_state: 2, context_token: chat.context,
    item_list: [item],
  } });
}

export const wechat = {
  async read(settings, cursor) {
    const payload = await botRequest(settings, "getupdates", { get_updates_buf: cursor ?? "" }, 45_000);
    const next = payload.get_updates_buf ?? cursor;
    const messages = (payload.msgs ?? []).map(message => {
      return {
        cursor: next, id: message.message_id, time: message.create_time_ms,
        sender: message.message_type === 1 && !message.group_id ? message.from_user_id : undefined,
        chat: { id: message.from_user_id, context: message.context_token },
        text: (message.item_list ?? []).filter(item => item.type === 1).map(item => item.text_item?.text ?? "").join("\n"),
      };
    });
    return messages.length ? messages : [{ cursor: next }];
  },
  async send(settings, chat, text) {
    await sendItem(settings, chat, { type: 1, text_item: { text } });
  },
};

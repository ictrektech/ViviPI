import { isBoolean, isObject, isString } from "./json-types.mjs";
export const botChannels = ["telegram", "feishu", "lark", "discord", "slack", "wechat", "wecom", "dingtalk", "qq"];
export function validateBotSettings(input, previous, channel = "telegram", paired) {
  if (!input || !isObject(input) || !isBoolean(input.enabled)) return;
  if (!input.enabled) return { enabled: false };
  if (channel === "wechat" && input.pairing !== undefined && !paired) return;
  const token = channel === "wechat" ? (paired?.token ?? previous.token) : input.token === "" ? previous.token : input.token;
  const sender = channel === "wechat" ? (paired?.sender ?? previous.sender) : input.sender;
  const appId = channel === "wechat" ? (paired?.appId ?? previous.appId) : input.appId;
  const identifiers = {
    telegram: { token: /^\d{4,20}:[A-Za-z0-9_-]{20,100}$/, sender: /^[1-9]\d{0,17}$/ },
    discord: { token: /^[\w.-]{20,160}$/, sender: /^\d{15,22}$/, chat: /^\d{15,22}$/ },
    slack: { token: /^xoxb-[\w-]{15,240}$/, sender: /^[UW][A-Z0-9]{5,30}$/, chat: /^[CDG][A-Z0-9]{5,30}$/ },
    feishu: { token: /^[\w.-]{12,160}$/, sender: /^ou_[\da-zA-Z_-]{6,80}$/, chat: /^oc_[\da-zA-Z_-]{6,80}$/ },
    wechat: { token: /^[^\s]{10,1024}$/, sender: /^[^\s]{5,150}$/, app: /^[^\s]{5,150}$/ },
    wecom: { token: /^[\w.-]{10,200}$/, sender: /^[\w.@$-]{1,100}$/, app: /^[\w.-]{4,120}$/, optionalChat: /^[\w.@$-]{1,150}$/ },
    dingtalk: { token: /^[\w.-]{10,240}$/, sender: /^[\w.$:@=-]{1,150}$/, app: /^[\w.-]{4,120}$/, optionalChat: /^[\w./+=-]{1,200}$/ },
    qq: { token: /^[\w.-]{10,240}$/, sender: /^[a-zA-Z0-9_-]{6,128}$/, app: /^\d{5,30}$/ },
    lark: { token: /^[\w.-]{12,160}$/, sender: /^ou_[\da-zA-Z_-]{6,80}$/, chat: /^oc_[\da-zA-Z_-]{6,80}$/ },
  }[channel];
  if (!identifiers?.token.test(token ?? "") || !isString(token)) return;
  if (!isString(sender) || !identifiers.sender.test(sender)) return;
  if (identifiers.chat && (!isString(input.chat) || !identifiers.chat.test(input.chat))) return;
  if (identifiers.optionalChat && input.chat &&
      (!isString(input.chat) || !identifiers.optionalChat.test(input.chat))) return;
  const appPattern = identifiers.app ?? (["feishu", "lark"].includes(channel) ? /^cli_[\w-]{6,80}$/ : undefined);
  if (appPattern && (!isString(appId) || !appPattern.test(appId))) return;
  return {token, sender, appId: appPattern ? appId : undefined,
    chat: identifiers.chat || identifiers.optionalChat ? input.chat : undefined,
    origin: channel === "wechat" ? paired?.origin ?? previous.origin : undefined};
}

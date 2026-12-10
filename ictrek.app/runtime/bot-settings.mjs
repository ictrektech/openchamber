import { isBoolean, isObject, isString } from "./json-types.mjs";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const directory = "/data/gateway/bots";
export const botChannels = ["telegram", "feishu", "lark", "discord", "slack", "wechat", "wecom", "dingtalk", "qq"];

export function botConnection(settings) {
  const { token, chat, appId } = settings;
  return createHash("sha256").update(JSON.stringify([token, chat, appId])).digest("hex");
}

function settingsPath(account, channel) {
  return join(directory, channel === "telegram" ? `${account}.json` : `${account}.${channel}.json`);
}

export async function readBotSettings(account, channel = "telegram") {
  try {
    return JSON.parse(await readFile(settingsPath(account, channel), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

export async function hasEnabledBot(account) {
  const all = await Promise.all(botChannels.map(channel => readBotSettings(account, channel)));
  return all.some(settings => settings.enabled === true);
}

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
  if (!isString(input.provider) || !/^[\w.-]{1,80}$/.test(input.provider)) return;
  if (!isString(input.model) || input.model.length < 1 || input.model.length > 256) return;
  if (input.variant !== undefined && (!isString(input.variant) || !/^[\w.-]{0,80}$/.test(input.variant))) return;
  return Object.assign({ enabled: true, token, sender, provider: input.provider, model: input.model },
           input.variant ? { variant: input.variant } : undefined,
           (identifiers.chat || identifiers.optionalChat) && input.chat ? { chat: input.chat } : undefined,
           appPattern ? { appId } : undefined,
           channel === "wechat" ? { origin: paired?.origin ?? previous.origin } : undefined);
}

export async function writeBotSettings(account, value, channel = "telegram") {
  await mkdir(directory, { mode: 0o700, recursive: true });
  const temp = join(directory, `${randomUUID()}.tmp`);
  await writeFile(temp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
  await rename(temp, settingsPath(account, channel));
}

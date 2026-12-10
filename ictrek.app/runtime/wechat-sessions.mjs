import { constants } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { open, readFile, rename, writeFile } from "node:fs/promises";
import { botConnection } from "./bot-settings.mjs";
import { isString } from "./json-types.mjs";

export function wechatSessionCommand(text) {
  if (/^\/(?:会话|會話|sessions)$/iu.test(text)) return { action: "list" };
  if (/^\/(?:新会话|新會話|new)$/iu.test(text)) return { action: "new" };
  const selection = /^\/(?:切换|切換|switch)\s+([1-9]\d{0,5})$/iu.exec(text);
  if (selection) return { action: "switch", number: Number(selection[1]) };
}

export async function readWechatSessions(file, connection, legacy) {
  try {
    const state = JSON.parse(await readFile(file, "utf8"));
    if (state.connection === connection && Array.isArray(state.sessions)) return state;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return { connection, current: legacy?.id, sessions: legacy ? [{ ...legacy, reimbursement: true, number: 1 }] : [] };
}

export async function writeWechatSessions(file, state) {
  await writeFile(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 });
  await rename(`${file}.tmp`, file);
}

export function currentWechatSession(state) {
  return state?.sessions.find(session => session.id === state.current);
}

export function nextWechatSessionNumber(state) {
  return state.nextNumber ?? (state.sessions.at(-1)?.number ?? 0) + 1;
}

export function addWechatSession(state, session) {
  if (!isString(session.id) || !isString(session.directory)) throw new Error("Could not create a WeChat session");
  const entry = { ...session, number: nextWechatSessionNumber(state) };
  state.nextNumber = entry.number + 1;
  state.sessions.push(entry);
  state.current = entry.id;
  return entry;
}

export function wechatSessionList(state) {
  if (!state.sessions.length) return "还没有微信会话。发送 /新会话 开始聊天，或发送 /报销 开始报销。";
  const rows = state.sessions.map(session =>
    `${session.number}. ${session.reimbursement ? "微信报销" : "微信聊天"}${state.current === session.id ? "（当前）" : ""}`);
  return [rows.join("\n"), "发送 /切换 编号 继续对应会话，例如 /切换 1。发送 /新会话 开始独立对话。"].join("\n\n");
}


export function wechatSessionOwner(settings) {
  return createHash("sha256").update(settings.sender).digest("hex");
}

export function wechatLegacyConnection(settings) {
  return createHash("sha256").update(JSON.stringify([botConnection(settings), settings.sender])).digest("hex");
}

export function wechatSessionIndexFile(home, owner) {
  return join(home, `.openchamber-vos-wechat-sessions-${owner}.json`);
}

// The gateway reads only this account's generated index. Never follow a tenant-created symlink.
async function readSessionIndex(path) {
  try {
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > 128 * 1024) return;
      const data = Buffer.alloc(info.size);
      const { bytesRead } = await handle.read(data, 0, data.length, 0);
      return JSON.parse(data.subarray(0, bytesRead).toString("utf8"));
    } finally {
      await handle.close();
    }
  } catch { /* The file is missing, malformed, or unreadable. */ }
}

export async function wechatSessionOverview(home, settings) {
  if (!settings.enabled) return [];
  const connection = wechatSessionOwner(settings);
  const index = await readSessionIndex(wechatSessionIndexFile(home, connection));
  let entries = index?.connection === connection && Array.isArray(index.sessions) ? index.sessions : undefined;
  if (!entries) {
    const legacy = await readSessionIndex(join(home, ".openchamber-vos-wechat-reimbursement.json"));
    entries = legacy?.connection === wechatLegacyConnection(settings) && legacy.id ? [{ id: legacy.id, number: 1, reimbursement: true }] : [];
  }
  return entries.filter(entry => entry && isString(entry.id) && /^ses_[a-z0-9_-]{1,100}$/iu.test(entry.id) &&
      Number.isSafeInteger(entry.number) && entry.number > 0)
    .map(({ id, number, reimbursement }) => ({ id, number, reimbursement: reimbursement === true, current: id === index?.current }));
}

import { isString } from "./json-types.mjs";
import { createHash } from "node:crypto";
import { socketBots } from "./socket-bots.mjs";
import { wechat } from "./wechat-bot.mjs";
import { botTransports } from "./bot-transports.mjs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const capability = process.env.OPENCHAMBER_VOS_CAPABILITY_URL;
const web = `http://${process.env.VH_TENANT_IP}:${process.env.PORT}`;
const workspace = join(process.env.HOME, "workspace");


async function readJson(endpoint, options) {
  const response = await fetch(endpoint, { redirect: "error", ...options });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function openCode(path, body) {
  const response = await fetch(web + path, Object.assign({ redirect: "error", signal: AbortSignal.timeout(30_000) },
                    body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined));
  if (!response.ok) throw new Error(`OpenCode HTTP ${response.status}`);
  if (response.status === 204 || response.headers.get("content-length") === "0") return;
  const text = await response.text();
  return text ? JSON.parse(text) : undefined;
}

const dataFrom = payload => payload?.data ?? payload;
const schedulerProviders = new Set(["v-scheduler", "v-scheduler-responses", "v-scheduler-anthropic"]);

async function modelAuthorizationError(provider) {
  if (!schedulerProviders.has(provider)) return;
  const response = await fetch(`${capability}/im-bot/model-auth`, {
    redirect: "error",
    headers: { authorization: `Bearer ${process.env.OPENCHAMBER_VOS_CAPABILITY}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (response.ok) return;
  const status = await response.json().catch(() => ({}));
  if (status.error === "vos_session_required") {
    return status.locale === "zh"
      ? "OpenChamber 的 VOS 模型授权已失效。请用原账号重新打开 VOS 中的 OpenChamber，再重试。"
      : "OpenChamber’s VOS model authorization expired. Reopen OpenChamber in VOS with the original account, then retry.";
  }
  if (status.error === "vos_token_refresh_unavailable") {
    return status.locale === "zh"
      ? "暂时无法续期 VOS 模型授权，请稍后重试。"
      : "VOS model authorization could not be renewed. Retry in a moment.";
  }
  throw new Error(`IM model authorization HTTP ${response.status}`);
}

async function reply(channel, transport, settings, message) {
  if (message.sender !== settings.sender || !isString(message.text) || !message.text.trim()) return;
  try {
    const authError = await modelAuthorizationError(settings.provider);
    if (authError) {
      await transport.send(settings, message.chat, authError);
      return;
    }
    const session = dataFrom(await openCode("/api/session", {
      title: channel,
      location: { directory: workspace },
      model: { providerID: settings.provider, id: settings.model, variant: settings.variant },
    }));
    if (!session?.id) throw new Error("Could not create an OpenCode session");
    const path = `/api/session/${encodeURIComponent(session.id)}`;
    await openCode(`${path}/prompt`, { text: message.text });
    for (let attempt = 0; attempt < 120; attempt += 1) {
      await sleep(1500);
      const messages = dataFrom(await openCode(`${path}/message?limit=30`));
      if (!Array.isArray(messages) || !messages.some(row => row.type === "idle" || row.info?.type === "idle")) continue;
      const result = messages.flatMap(row => {
        const record = row.info ?? row;
        if (record.role !== "assistant" && record.type !== "assistant") return [];
        return (record.content ?? row.parts ?? record.parts ?? []).filter(part => part.type === "text").map(part => part.text);
      }).join("\n");
      if (!result) throw new Error("No text reply");
      for (const [index, part] of (result.match(/[\s\S]{1,1700}/gu) ?? []).slice(0, channel === "qq" ? 4 : undefined).entries()) {
        await transport.send(settings, message.chat, part, index);
      }
      return;
    }
    throw new Error("OpenCode did not finish in time");
  } catch {
    await transport.send(settings, message.chat, "OpenChamber could not complete this request. Check the session and model in VOS.");
  }
}

function advanceCursor(previous, next) {
  if (previous?.time && previous.time === next?.time) {
    return { time: next.time, ids: [...new Set([...previous.ids, ...next.ids])].slice(-100) };
  }
  return next;
}

async function follow(channel, transport) {
  const stateFile = join(process.env.HOME, `.openchamber-vos-${channel}.json`);
  let state = {};
  try {
    state = JSON.parse(await readFile(stateFile, "utf8"));
  } catch { /* A fresh account has no checkpoint. */ }
  for (;;) {
    let delay = channel === "slack" ? 65_000 : 5000;
    try {
      const settings = await readJson(`${capability}/im-bot/config?channel=${channel}`, {
        headers: { authorization: `Bearer ${process.env.OPENCHAMBER_VOS_CAPABILITY}` },
        signal: AbortSignal.timeout(5000),
      });
      if (settings.enabled) {
        const connection = createHash("sha256")
          .update(JSON.stringify([settings.token, settings.chat, settings.appId])).digest("hex");
        let cursor = state.connection === connection ? state.cursor : undefined;
        for (const message of await transport.read(settings, cursor)) {
          if (message.cursor === undefined) continue;
          const recent = transport.close && state.connection === connection ? state.recent ?? [] : [];
          if (recent.includes(message.cursor)) continue;
          cursor = advanceCursor(cursor, message.cursor);
          state = Object.assign({ connection, cursor }, transport.close ? { recent: [...recent, message.cursor].slice(-200) } : undefined);
          await writeFile(`${stateFile}.tmp`, JSON.stringify(state), { mode: 0o600 });
          await rename(`${stateFile}.tmp`, stateFile);
          await reply(channel, transport, settings, message);
        }
      } else {
        transport.close?.();
        delay = 5000;
      }
    } catch {
      // Never print upstream messages or request URLs that can contain bot credentials.
    }
    await sleep(delay);
  }
}

await Promise.all(Object.entries({ ...botTransports, ...socketBots, wechat }).map(([channel, transport]) => follow(channel, transport)));

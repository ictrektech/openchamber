import { isString } from "./json-types.mjs";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmod, chown, mkdir, readFile } from "node:fs/promises";
import { createServer, request } from "node:http";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { TenantAgent } from "./tenant-transport.mjs";
import { tenantLoopback } from "./addressing.mjs";
import { listUsers, upsertUser } from "./users.mjs";
import { accessTokenFor, expiryFromToken, forgetTokens, hasUsableTokens, initTokenStore, rememberTokens } from "./vos-token-store.mjs";
import { verifyVosToken } from "./vos-auth.mjs";
import { forgeBearer, forgeResponse, resolveForge } from "./forge-services.mjs";
import { resolveService } from "./service-routes.mjs";
import { apiApprovalPage } from "./api-approval-page.mjs";
import { apiRequests, apiResult, decideApiRequest, platformTarget, proposeApiRequest, readApiResponse } from "./platform-api.mjs";
import { createVosOps, OPS_PATH } from "./vos-ops.mjs";
import { pollWechatLogin, startWechatLogin, wechatCredentials } from "./wechat-bot.mjs";
import { wechatSessionOverview } from "./wechat-sessions.mjs";
import { botPage } from "./bot-page.mjs";
import { botChannels, botConnection, hasEnabledBot, readBotSettings, validateBotSettings, writeBotSettings } from "./bot-settings.mjs";
import { schedulerAsrModels, schedulerModels } from "./scheduler-models.mjs";

const base = "/app/com.ictrek.openchamber/";
const distribution = "/usr/local/lib/openchamber";
const storage = "/data/accounts";
const internalPort = Number(process.env.OPENCHAMBER_CAPABILITY_PORT ?? 8081);
const platform = new URL(process.env.VOS_OIDC_USERINFO_URL ?? "http://172.17.0.1:8105/v1000/oauth2/userinfo").origin;
const scheduler = process.env.V_SCHEDULER_URL ?? "http://v-scheduler:8080";
const mcphub = process.env.VOS_MCPHUB_URL ?? "http://mcphub:3000/app/com.ictrek.mcphub";
const hybrag = process.env.VOS_HYBRAG_URL ?? "http://hybrag-app:8080";
const sessions = new Map();
const tenants = new Map();
const userFile = "/data/gateway/users.json";
await mkdir("/data/gateway", { recursive: true, mode: 0o700 });
initTokenStore("/data/gateway/bot-tokens.json");
const botIdentities = new Map();

function rememberBotSession(session) {
  if (!isString(session.refresh) || !session.refresh) return;
  rememberTokens(session.record.namespace, {
    access: session.token, refresh: session.refresh, expiresAt: expiryFromToken(session.token, session.expiresIn),
  });
}

async function botAuthorization(record) {
  if (!await hasEnabledBot(record.account)) return {};
  const token = await accessTokenFor(record.namespace);
  if (!token) return {};
  const cached = botIdentities.get(record.namespace);
  if (cached?.token === token && cached.until > Date.now()) return { token };
  try {
    const identity = await verifyVosToken(token);
    if (identity.subject !== record.subject) return { rejected: true };
  } catch (error) {
    return { rejected: [401, 403].includes(error.status) };
  }
  botIdentities.set(record.namespace, { token, until: Date.now() + 60_000 });
  return { token };
}

await mkdir(storage, { recursive: true, mode: 0o711 });
const index = await readFile(join(distribution, "packages/web/dist/index.html"), "utf8");
const bootstrap = `<!doctype html><meta charset="utf-8"><title>OpenChamber</title>
<p id="status">Connecting to VOS… / 正在连接 VOS…</p>
<script src="${base}_vos/bridge.js"></script>
<script>openchamberVosReady.then(() => location.reload(), () => {
  document.getElementById("status").textContent = "Open OpenChamber from VOS / 请从 VOS 打开 OpenChamber";
});</script>`;
const browserStorage = await readFile(new URL("./browser-storage.js", import.meta.url));
const bridge = await readFile(new URL("./bridge.js", import.meta.url));
const guides = Object.fromEntries(await Promise.all(["zh-CN", "en"].map(async lang => [
  lang, await readFile(new URL(`./README.${lang}.md`, import.meta.url)),
])));

function json(res, status, value, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(value));
}

function sessionId(req) {
  const cookie = req.headers.cookie?.split(";").map(part => part.trim())
    .find(part => /^openchamber_vos=[A-Za-z0-9_-]{43}$/.test(part));
  return cookie?.slice("openchamber_vos=".length);
}

function sessionFor(req) {
  const session = sessions.get(sessionId(req));
  return session?.expires > Date.now() ? session : undefined;
}

function revoke(id) {
  const session = sessions.get(id);
  for (const socket of session?.sockets ?? []) socket.destroy();
  sessions.delete(id);
}
setInterval(() => {
  for (const [id, session] of sessions) {
    if (session.expires <= Date.now()) revoke(id);
  }
}, 15_000).unref();

function browserOriginAllowed(req) {
  const forwarded = req.headers["x-forwarded-proto"] ?? "http";
  // Traefik labels upgraded requests ws/wss, whereas browsers send an HTTP(S) Origin.
  const protocol = forwarded === "wss" ? "https" : forwarded === "ws" ? "http" : forwarded;
  return (protocol === "http" || protocol === "https") &&
    req.headers.origin === `${protocol}://${req.headers.host}`;
}

async function login(req, res) {
  if (!browserOriginAllowed(req) || req.headers["content-type"] !== "application/json") {
    return json(res, 403, { error: "invalid_origin_or_content_type" });
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16_384) return json(res, 413, { error: "request_too_large" });
    chunks.push(chunk);
  }
  let input;
  try {
    input = JSON.parse(Buffer.concat(chunks));
  } catch {
    return json(res, 400, { error: "invalid_json" });
  }
  if (!isString(input?.access_token) || !input.access_token.trim()) {
    return json(res, 400, { error: "access_token_required" });
  }
  let identity;
  try {
    identity = await verifyVosToken(input.access_token, { acceptLanguage: req.headers["accept-language"] });
  } catch (error) {
    const unavailable = error.code === "vos-userinfo-unreachable" || error.status >= 500;
    return json(res, unavailable ? 503 : 401, { error: "vos_authentication_failed" });
  }
  const { record } = await upsertUser(userFile, identity);
  const previous = sessionFor(req);
  const same = previous?.record.subject === record.subject;
  const id = same ? sessionId(req) : randomBytes(32).toString("base64url");
  if (!same && previous) revoke(sessionId(req));
  const ttl = Number.isFinite(input.expires_in) ? Math.max(1, Math.min(input.expires_in, 900)) : 900;
  sessions.set(id, {
    record, locale: identity.locale, origin: req.headers.origin, token: input.access_token, refresh: input.refresh_token, expiresIn: input.expires_in, expires: Date.now() + ttl * 1000,
    sockets: same ? previous.sockets : new Set(),
  });
  if (await hasEnabledBot(record.account)) rememberBotSession(sessions.get(id));
  const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  return json(res, 200, { same, expires_in: ttl }, {
    "set-cookie": `openchamber_vos=${id}; Path=${base}; HttpOnly; SameSite=Strict; Max-Age=${ttl}${secure}`,
  });
}

function upstreamSession(tenant) {
  const now = Date.now();
  let newest;
  for (const session of sessions.values()) {
    if (session.record.subject !== tenant.record.subject || session.expires <= now) continue;
    if (!newest || session.expires > newest.expires) newest = session;
  }
  return newest;
}

async function spawnTenant(runtime) {
  const { record } = runtime;
  const home = join(storage, record.account);
  await mkdir(home, { mode: 0o700 }).catch(error => {
    if (error.code !== "EEXIST") throw error;
  });
  await chown(home, record.uid, record.uid);
  await chmod(home, 0o700);
  const child = spawn("/bin/bash", [join(distribution, "vos/tenant-jail"),
    record.account, String(record.uid), home, "/bin/bash", join(distribution, "vos/start-tenant.sh")], {
    stdio: ["ignore", "inherit", "inherit"],
    env: {
      PATH: "/usr/local/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/bin",
      NODE_ENV: "production",
      OPENCHAMBER_ENV: "production",
      HOME_ROOT: storage,
      LANG: "C.UTF-8",
      VH_GATEWAY_PORT: String(internalPort),
      VH_JAIL_HOSTNAME: "openchamber",
      OPENCHAMBER_VOS_CAPABILITY: runtime.key,
      OPENCHAMBER_VOS_CAPABILITY_URL: `http://127.0.0.1:${internalPort}`,
      PORT: String(record.port),
    },
  });
  const remove = () => {
    runtime.agent.destroy();
    if (tenants.get(record.subject) === runtime) tenants.delete(record.subject);
  };
  child.once("exit", remove);
  child.once("error", remove);
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (!tenants.has(record.subject)) throw new Error("tenant exited");
    try {
      const ready = await new Promise(resolve => {
        const probe = transport(runtime, { method: "GET" }, "/health", {}, response => {
          response.resume();
          resolve(response.statusCode === 200);
        });
        probe.setTimeout(500, () => probe.destroy());
        probe.on("error", () => resolve(false));
        probe.end();
      });
      if (ready) return runtime;
    } catch {
      // The jail is still starting.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  child.kill("SIGTERM");
  throw new Error("tenant startup timeout");
}

function ensureTenant(record) {
  const active = tenants.get(record.subject);
  if (active) return active.ready;
  const runtime = { record, key: randomBytes(32).toString("hex"), agent: new TenantAgent(record.uid) };
  tenants.set(record.subject, runtime);
  runtime.ready = spawnTenant(runtime).catch(error => {
    if (tenants.get(record.subject) === runtime) tenants.delete(record.subject);
    throw error;
  });
  return runtime.ready;
}

function transport(runtime, req, path, headers, callback) {
  delete headers.cookie;
  delete headers.authorization;
  delete headers.host;
  delete headers.origin;
  delete headers["x-forwarded-host"];
  delete headers["x-forwarded-for"];
  delete headers["x-forwarded-proto"];
  return request({
    agent: runtime.agent,
    host: tenantLoopback(runtime.record.uid),
    port: runtime.record.port,
    method: req.method,
    path,
    headers,
  }, callback);
}

function html(res, body) {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(body);
}

function settingsPageMarkup(page, mode) {
  const style = `<style>
html { color-scheme: ${mode}; background: transparent }
body { max-width: none; margin: 0; padding: 0; background: transparent; color: CanvasText }
body > h1:first-of-type, body > nav, body > a:first-child { display: none }
#vos-ops { max-width: none; padding: 0 }
</style>`;
  return page.replace("</html>", style + "</html>");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function guidePage(language) {
  const source = guides[language].toString();
  const inline = value => escapeHtml(value).replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`)
    .replace(/\*\*([^*]+)\*\*/g, (_, text) => `<strong>${text}</strong>`);
  const content = source.trim().split(/\n{2,}/).map(block => {
    if (block.startsWith("| ")) {
      const [header, , ...rows] = block.split("\n").map(line =>
        line.trim().slice(1, -1).split("|").map(cell => inline(cell.trim())));
      return `<div class="table"><table><thead><tr><th>${header.join("</th><th>")}</th></tr></thead><tbody>${
        rows.map(row => `<tr><td>${row.join("</td><td>")}</td></tr>`).join("")
      }</tbody></table></div>`;
    }
    const heading = /^(#{1,3}) (.*)$/.exec(block);
    if (!heading) return `<p>${inline(block)}</p>`;
    const level = heading[1].length;
    return `<h${level}>${escapeHtml(heading[2])}</h${level}>`;
  }).join("");
  return `<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>OpenChamber · VOS</title><style>html{color-scheme:light dark;font:16px/1.65 system-ui}body{max-width:52rem;margin:3rem auto;padding:0 1.5rem}p{white-space:pre-line}nav a{margin-right:1rem}.table{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{border:1px solid color-mix(in srgb,currentColor 25%,transparent);padding:.5rem .75rem;text-align:left;vertical-align:top}</style>
<nav><a href="${base}">OpenChamber</a><a href="?lang=zh-CN">简体中文</a><a href="?lang=en">English</a></nav>${content}</html>`;
}

async function readSmallJson(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("Request too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks));
}

const operations = createVosOps({
  sessionFor(req) {
    const session = sessionFor(req);
    return session && { sid: sessionId(req), subject: session.record.subject, token: session.token };
  },
  tokenFor: session => session.token,
  browserSessionActive(sid, subject) {
    const session = sessions.get(sid);
    return session?.record.subject === subject && session.expires > Date.now();
  },
  async sessionExists(subject, id) {
    const runtime = tenants.get(subject);
    if (!runtime) return false;
    return new Promise(resolve => {
      const probe = transport(runtime, { method: "GET" }, `/api/session/${encodeURIComponent(id)}`, {}, response => {
        response.resume();
        resolve(response.statusCode === 200);
      });
      probe.setTimeout(5000, () => probe.destroy());
      probe.on("error", () => resolve(false));
      probe.end();
    });
  },
  userinfoUrl: () => platform,
  respond: json,
  readBody: req => readSmallJson(req, 16384),
});

const web = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (!url.pathname.startsWith(base)) return json(res, 404, { error: "not_found" });
    const path = decodeURIComponent(url.pathname.slice(base.length));
    if (req.method === "GET" && path === "_vos/health") return json(res, 200, { status: "ok" });
    if (req.method === "POST" && path === "_vos/session") return await login(req, res);
    if (req.method === "DELETE" && path === "_vos/session") {
      if (!browserOriginAllowed(req)) return json(res, 403, { error: "invalid_origin_or_content_type" });
      revoke(sessionId(req));
      const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
      res.writeHead(204, {
        "cache-control": "no-store",
        "set-cookie": `openchamber_vos=; Path=${base}; HttpOnly; SameSite=Strict; Max-Age=0${secure}`,
      });
      return res.end();
    }
    const session = sessionFor(req);
    if (req.method === "GET" && path === "_vos/bridge.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
      return res.end(bridge);
    }
    if (req.method === "GET" && path === "_vos/browser-storage.js" && session) {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
      return res.end(browserStorage);
    }
    const inSettings = url.searchParams.get("embedded") === "1";
    const displayLanguage = inSettings && url.searchParams.has("lang")
      ? (url.searchParams.get("lang") === "en" ? "en" : "zh")
      : session?.locale;
    const renderSettingsPage = markup => html(res, inSettings
      ? settingsPageMarkup(markup, url.searchParams.get("theme") === "dark" ? "dark" : "light")
      : markup);
    if (req.method === "GET" && path === "_vos/help") {
      const language = url.searchParams.get("lang") ?? (session?.locale === "en" ? "en" : "zh-CN");
      return renderSettingsPage(guidePage(language === "en" ? "en" : "zh-CN"));
    }
    if (req.method === "GET" && inSettings && !session && ["_vos/diagnostics", "_vos/api-operations", "_vos/bots"].includes(path)) {
      const message = displayLanguage === "en"
        ? "The VOS session expired. Reopen OpenChamber from the App Drawer."
        : "VOS 会话已过期。请从应用抽屉重新打开 OpenChamber。";
      return renderSettingsPage(`<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body><p role="status">${message}</p></body></html>`);
    }
    if (req.method === "GET" && path === "_vos/diagnostics") {
      if (!session) return html(res, bootstrap);
      const contents = await readFile(join(distribution, "packages/web/dist/vos-ops.html"), "utf8");
      const runtime = `${base}runtime/${session.record.account}`;
      return renderSettingsPage(contents.replace("<head>", `<head>
        <script>window.__OPENCHAMBER_VOS_BASE__ = ${JSON.stringify(base)};
        window.__OPENCHAMBER_API_BASE_URL__ = location.origin + ${JSON.stringify(runtime)};
        window.__OPENCHAMBER_HOST_LANGUAGE__ = ${JSON.stringify(displayLanguage === "zh" ? "zh-CN" : "en")};</script>
        <script src="${base}_vos/bridge.js"></script>`));
    }
    if (req.method === "GET" && path === "_vos/api-operations") {
      if (!session) return html(res, bootstrap);
      return renderSettingsPage(apiApprovalPage(base, `${base}runtime/${session.record.account}/`, displayLanguage));
    }
    if (req.method === "GET" && path === "_vos/bots") {
      if (!session) return html(res, bootstrap);
      const runtime = `${base}runtime/${session.record.account}/`;
      return renderSettingsPage(botPage(base, runtime, displayLanguage));
    }
    if (req.method === "GET" && path === "") {
      if (!session) return html(res, bootstrap);
      const locale = session.locale === "zh" ? "zh-CN" : "en";
      return html(res, index.replace("<head>", `<head>
        <script>window.__OPENCHAMBER_API_BASE_URL__ = location.origin + ${JSON.stringify(`${base}runtime/${session.record.account}`)};
        window.__OPENCHAMBER_VOS_BASE__ = ${JSON.stringify(base)};
        window.__OPENCHAMBER_RUNTIME_KEY__ = ${JSON.stringify(`vos:${session.record.account}`)};
        window.__OPENCHAMBER_HOST_LANGUAGE__ = ${JSON.stringify(locale)};</script>
        <script src="${base}_vos/browser-storage.js"></script>
        <script src="${base}_vos/bridge.js"></script>`));
    }
    if (req.method === "GET" && /^(?:assets\/)?[\w.@/-]+\.(?:js|css|png|svg|ico|webp|woff2?|ttf|wasm)$/.test(path) &&
        !path.split("/").includes("..")) {
      const type = {
        js: "text/javascript", css: "text/css", png: "image/png", svg: "image/svg+xml", ico: "image/x-icon",
        webp: "image/webp", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", wasm: "application/wasm",
      }[path.split(".").at(-1)];
      const bytes = await readFile(join(distribution, "packages/web/dist", path)).catch(() => undefined);
      if (!bytes) return json(res, 404, { error: "not_found" });
      res.writeHead(200, { "content-type": type, "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" });
      return res.end(bytes);
    }
    if (!session) return json(res, 401, { error: "vos_session_required" });
    const runtimePrefix = `${base}runtime/${session.record.account}/`;
    if (!url.pathname.startsWith(runtimePrefix)) return json(res, 404, { error: "not_found" });
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !browserOriginAllowed(req)) {
      return json(res, 403, { error: "invalid_origin_or_content_type" });
    }
    const relative = url.pathname.slice(runtimePrefix.length);
    if (relative.startsWith("vos-ops/")) {
      url.pathname = OPS_PATH + relative.slice("vos-ops".length);
      return await operations(req, res, url);
    }
    if (req.method === "GET" && relative === "api-requests") {
      return json(res, 200, apiRequests(session.record.account));
    }
    const decision = /^api-requests\/([a-f0-9-]{36})\/(approve|decline)$/.exec(relative);
    if (req.method === "POST" && decision) {
      const [, id, action] = decision;
      const { status, ...outcome } = await decideApiRequest(session.record.account, id, action === "approve", session.token);
      return json(res, status, outcome);
    }
    if (req.method === "POST" && relative === "vos-bot/wechat/qr") {
      return json(res, 200, await startWechatLogin(session.record.account));
    }
    const wechatPoll = /^vos-bot\/wechat\/qr\/([a-f0-9-]{36})$/.exec(relative);
    if (req.method === "POST" && wechatPoll) {
      const input = await readSmallJson(req, 1024).catch(() => ({}));
      return json(res, 200, await pollWechatLogin(session.record.account, wechatPoll[1],
        isString(input.code) ? input.code : ""));
    }
    const botChannel = url.searchParams.get("channel") ?? "telegram";
    if (relative === "vos-bot" && !botChannels.includes(botChannel)) {
      return json(res, 404, { error: "not_found" });
    }
    if (relative === "vos-bot" && req.method === "GET") {
      const settings = await readBotSettings(session.record.account, botChannel);
      const { enabled = false, sender, chat, appId, provider, model, variant } = settings;
      const wechatStatus = botChannel === "wechat" ? {
        sessionExpired: enabled && tenants.get(session.record.subject)?.wechatExpired === botConnection(settings),
        sessions: await wechatSessionOverview(join(storage, session.record.account), settings),
      } : undefined;
      return json(res, 200, { enabled, sender, chat, appId, provider, model, variant, ...wechatStatus });
    }
    if (url.pathname === `${runtimePrefix}vos-bot` && req.method === "PUT") {
      const chunks = [];
      let size = 0;
      for await (const part of req) {
        size += part.length;
        if (size > 8192) return json(res, 413, { error: "request_too_large" });
        chunks.push(part);
      }
      let input;
      try { input = JSON.parse(Buffer.concat(chunks)); }
      catch { return json(res, 400, { error: "invalid_json" }); }
      const previous = await readBotSettings(session.record.account, botChannel);
      const paired = botChannel === "wechat" && isString(input?.pairing)
        ? wechatCredentials(session.record.account, input.pairing) : undefined;
      const settings = validateBotSettings(input, previous, botChannel, paired);
      if (!settings) return json(res, 400, { error: "invalid_bot_settings" });
      if (sessionFor(req)?.record.subject !== session.record.subject) return json(res, 401, { error: "vos_session_required" });
      if (settings.enabled && botChannel === "wechat") settings.vosOrigin = session.origin;
      await writeBotSettings(session.record.account, settings, botChannel);
      if (settings.enabled) {
        rememberBotSession(session);
        void ensureTenant(session.record).catch(() => {});
      } else if (!await hasEnabledBot(session.record.account)) {
        forgetTokens(session.record.namespace);
        botIdentities.delete(session.record.namespace);
      }
      return json(res, 200, { enabled: settings.enabled });
    }
    const runtime = await ensureTenant(session.record);
    const verified = sessionFor(req);
    if (verified?.record.subject !== session.record.subject) {
      return json(res, 401, { error: "vos_session_required" });
    }
    const proxy = transport(runtime, req, `/${url.pathname.slice(runtimePrefix.length)}${url.search}`, { ...req.headers }, upstream => {
      const headers = { ...upstream.headers, "cache-control": "no-store" };
      delete headers["set-cookie"];
      delete headers["clear-site-data"];
      delete headers["service-worker-allowed"];
      headers["x-content-type-options"] = "nosniff";
      // Tenant-authored HTML and SVG must not acquire the VOS origin.
      if (/^(?:text\/html|application\/xhtml\+xml|image\/svg\+xml)(?:;|$)/i.test(headers["content-type"] ?? "")) {
        const policy = headers["content-security-policy"];
        headers["content-security-policy"] = policy ? [policy, "sandbox; form-action 'none'"] : "sandbox; form-action 'none'";
        if (url.pathname === `${runtimePrefix}api/fs/raw`) headers["content-disposition"] ??= "attachment";
      }
      res.writeHead(upstream.statusCode, headers);
      upstream.pipe(res);
    });
    const connection = { destroy: () => { proxy.destroy(); res.destroy(); } };
    verified.sockets.add(connection);
    res.once("close", () => {
      verified.sockets.delete(connection);
      proxy.destroy();
    });
    proxy.on("error", () => {
      if (res.headersSent) res.destroy();
      else json(res, 502, { error: "runtime_unavailable" });
    });
    req.pipe(proxy);
  } catch {
    if (res.headersSent) res.destroy();
    else json(res, 503, { error: "runtime_unavailable" });
  }
});

web.on("upgrade", async (req, socket, head) => {
  socket.on("error", () => socket.destroy());
  const url = new URL(req.url, "http://localhost");
  if (!browserOriginAllowed(req)) return socket.destroy();
  const session = sessionFor(req);
  if (!session) return socket.destroy();
  const runtimePrefix = `${base}runtime/${session.record.account}/`;
  if (!url.pathname.startsWith(`${runtimePrefix}api/`)) return socket.destroy();
  try {
    const runtime = await ensureTenant(session.record);
    const verified = sessionFor(req);
    if (verified?.record.subject !== session.record.subject) return socket.destroy();
    verified.sockets.add(socket);
    socket.once("close", () => verified.sockets.delete(socket));
    const { connection, upgrade, "sec-websocket-key": key, "sec-websocket-version": version,
      "sec-websocket-protocol": protocol } = req.headers;
    const proxy = transport(runtime, req, `/${url.pathname.slice(runtimePrefix.length)}${url.search}`, Object.assign({ connection, upgrade, "sec-websocket-key": key, "sec-websocket-version": version },
                    protocol ? { "sec-websocket-protocol": protocol } : undefined));
    proxy.on("response", response => { response.resume(); socket.destroy(); });
    proxy.on("error", () => socket.destroy());
    proxy.on("upgrade", (response, upstream, upstreamHead) => {
      upstream.on("error", () => socket.destroy());
      upstream.on("close", () => socket.destroy());
      socket.on("close", () => upstream.destroy());
      const headers = Object.entries(response.headers).map(([name, value]) => `${name}: ${value}\r\n`).join("");
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers}\r\n`);
      if (upstreamHead.length) socket.write(upstreamHead);
      if (head.length) upstream.write(head);
      upstream.pipe(socket).pipe(upstream);
    });
    proxy.end();
  } catch {
    socket.destroy();
  }
});

const audioPaths = new Map([
  ["GET", new Set(["/v1/audio/placements"])],
  ["POST", new Set(["/v1/audio/transcriptions", "/v1/audio/compute/transcriptions", "/v1/audio/speech"])],
]);
const inferencePaths = new Set(["/v1/chat/completions", "/v1/responses", "/v1/messages", "/v1/ocr"]);
const hybragReadPaths = /^\/api\/v1\/(?:knowledge-bases(?:\/[a-zA-Z0-9_-]+(?:\/knowledge(?:\/folders)?)?)?|knowledge\/[a-zA-Z0-9_-]+(?:\/preview)?|chunks\/[a-zA-Z0-9_-]+|models)$/;

async function getHybragToken(runtime, vosToken) {
  const cached = runtime.hybragExchange;
  if (cached?.vosToken === vosToken && cached.expires > Date.now()) return cached.promise.catch(() => undefined);
  const exchange = {
    vosToken,
    expires: Date.now() + 30_000,
    promise: (async () => {
      const response = await fetch(`${hybrag}/api/v1/auth/vos-token-exchange`, {
        method: "POST",
        headers: { authorization: `Bearer ${vosToken}`, accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return;
      const { token } = await response.json();
      return isString(token) && token ? token : undefined;
    })(),
  };
  runtime.hybragExchange = exchange;
  const token = await exchange.promise.catch(() => undefined);
  if (!token && runtime.hybragExchange === exchange) delete runtime.hybragExchange;
  return token;
}

const capabilities = createServer(async (req, res) => {
  try {
    const key = req.headers.authorization?.replace(/^Bearer /, "") ?? req.headers["x-api-key"];
    const runtime = [...tenants.values()].find(tenant => tenant.key === key);
    if (!runtime) return json(res, 401, { error: "vos_session_required" });
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/im-bot/config") {
      const channel = url.searchParams.get("channel");
      if (!botChannels.includes(channel)) return json(res, 404, { error: "not_found" });
      const settings = await readBotSettings(runtime.record.account, channel);
      const origin = upstreamSession(runtime)?.origin ?? settings.vosOrigin;
      const appUrl = origin ? new URL("/#/app/app-drawer/com.ictrek.openchamber/openchamber", origin).href : undefined;
      return json(res, 200, { ...settings, appUrl });
    }
    if (req.method === "POST" && url.pathname === "/im-bot/wechat-status") {
      const input = await readSmallJson(req, 1024);
      const settings = await readBotSettings(runtime.record.account, "wechat");
      if (settings.enabled && input?.connection === botConnection(settings)) {
        runtime.wechatExpired = input.expired === true ? input.connection : undefined;
      }
      return json(res, 200, { ok: true });
    }
    const upstream = upstreamSession(runtime);
    const authorization = upstream ? { token: upstream.token } : await botAuthorization(runtime.record);
    const { token } = authorization;
    if (req.method === "GET" && url.pathname === "/im-bot/model-auth") {
      const locale = runtime.record.locale;
      if (token) return json(res, 200, { locale });
      return !authorization.rejected && hasUsableTokens(runtime.record.namespace)
        ? json(res, 503, { error: "vos_token_refresh_unavailable", locale })
        : json(res, 401, { error: "vos_session_required", locale });
    }
    if (!token) return json(res, 401, { error: "vos_session_required" });
    let destination;
    let upstreamBearer = token;
    let streamableMcp = false;
    let apiKey;
    const service = resolveService(req.method, url);
    if (url.pathname.startsWith("/vos-ops/")) {
      if (!upstream) return json(res, 403, { error: "forbidden" });
      const sessionId = req.headers["x-openchamber-ops-session"];
      url.pathname = OPS_PATH + url.pathname.slice("/vos-ops".length);
      return await operations(req, res, url, {
        session: { subject: runtime.record.subject, token },
        sessionId,
      });
    }
    if (req.method === "GET" && ["/v1/models", "/v1/audio/models"].includes(url.pathname)) {
      const payload = await fetch(`${scheduler}/api/v1/models`, {
        headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000), redirect: "error",
      });
      if (!payload.ok) return json(res, payload.status, { error: "scheduler_catalog_failed" });
      const project = url.pathname === "/v1/audio/models" ? schedulerAsrModels : schedulerModels;
      return json(res, 200, { data: project(await payload.json()) });
    }
    const forge = resolveForge(req.method, url);
    if (forge) {
      if (!forge.read) {
        const { status, ...outcome } = await proposeApiRequest(runtime.record.account, req.method, forge.target, req, forge);
        return json(res, status, outcome);
      }
      upstreamBearer = await forgeBearer(forge.service, token);
      if (!upstreamBearer) return json(res, 401, { error: "forge_identity_unavailable" });
      destination = forge.target.href;
    } else if (service) {
      destination = service.destination;
      streamableMcp = service.mcp;
      if (service.name === "album" && url.pathname !== "/album/health") {
        if (runtime.albumExchange?.token !== token) {
          const exchange = await fetch(`${service.base}/oauth/vos-exchange`, {
            method: "POST", headers: { authorization: `Bearer ${token}` },
            redirect: "error", signal: AbortSignal.timeout(10_000),
          });
          if (!exchange.ok) return json(res, exchange.status, { error: "album_identity_unavailable" });
          const { apiKey: exchanged } = await exchange.json();
          if (!isString(exchanged) || !exchanged) return json(res, 502, { error: "album_identity_unavailable" });
          runtime.albumExchange = { token, apiKey: exchanged };
        }
        apiKey = runtime.albumExchange.apiKey;
        upstreamBearer = undefined;
      }
    } else if (audioPaths.get(req.method)?.has(url.pathname) ||
               (req.method === "POST" && inferencePaths.has(url.pathname))) {
      destination = `${scheduler}${url.pathname}${url.search}`;
    } else if (url.pathname === "/mcphub/mcp" && ["POST", "GET", "DELETE"].includes(req.method)) {
      destination = `${mcphub}/mcp`;
      streamableMcp = true;
    } else if (url.pathname.startsWith("/platform/")) {
      const result = /^\/platform\/requests\/([a-f0-9-]{36})$/.exec(url.pathname);
      if (req.method === "GET" && result) {
        const outcome = apiResult(runtime.record.account, result[1]);
        return outcome ? json(res, 200, outcome) : json(res, 404, { error: "not_found" });
      }
      const target = await platformTarget(platform, req.method, url);
      if (!target) return json(res, 404, { error: "capability_not_found" });
      if (!["GET", "HEAD"].includes(req.method)) {
        const { status, ...outcome } = await proposeApiRequest(runtime.record.account, req.method, target, req);
        return json(res, status, outcome);
      }
      destination = target.href;
    } else if (url.pathname.startsWith("/hybrag/")) {
      const path = url.pathname.slice("/hybrag".length);
      if (!((req.method === "GET" && hybragReadPaths.test(path)) ||
        (req.method === "POST" && /^\/api\/v1\/(?:knowledge-search|sessions|knowledge-chat\/[a-zA-Z0-9_-]+)$/.test(path)))) {
        return json(res, 404, { error: "capability_not_found" });
      }
      upstreamBearer = await getHybragToken(runtime, token);
      if (!upstreamBearer) return json(res, 401, { error: "hybrag_identity_unavailable" });
      destination = `${hybrag}${path}${url.search}`;
    } else {
      return json(res, 404, { error: "capability_not_found" });
    }
    const carriesBody = req.method === "POST" || req.method === "PUT" || req.method === "PATCH";
    const mcpHeaders = Object.fromEntries(
      ["mcp-session-id", "mcp-protocol-version", "last-event-id"]
        .flatMap(name => streamableMcp && isString(req.headers[name]) ? [[name, req.headers[name]]] : []),
    );
    const abort = new AbortController();
    res.on("close", () => abort.abort());
    const editorOrigin = service?.name === "office" && url.pathname === "/office/api/v1/documents/editor-link"
      && upstream?.origin ? new URL(upstream.origin) : null;
    const response = await fetch(destination, Object.assign({ method: req.method, redirect: "error", headers: Object.assign({},
                 upstreamBearer ? { authorization: `Bearer ${upstreamBearer}` } : undefined,
                 apiKey ? { "x-api-key": apiKey } : undefined,
                 editorOrigin ? { "x-forwarded-proto": editorOrigin.protocol.slice(0, -1), "x-forwarded-host": editorOrigin.host } : undefined,
                 { ...mcpHeaders },
                 streamableMcp ? { accept: req.headers.accept ?? "application/json, text/event-stream" } : undefined,
                 carriesBody ? { "content-type": req.headers["content-type"] ?? "application/json" } : undefined,
                 req.headers["if-match"] ? { "if-match": req.headers["if-match"] } : undefined,
                 req.headers["anthropic-version"] ? { "anthropic-version": req.headers["anthropic-version"] } : undefined,
                 req.headers["anthropic-beta"] ? { "anthropic-beta": req.headers["anthropic-beta"] } : undefined) },
                    carriesBody ? { body: req, duplex: "half" } : undefined,
                    { signal: streamableMcp ? abort.signal : AbortSignal.any([abort.signal, AbortSignal.timeout(300_000)]) }));
    if (forge?.service === "garm") {
      if (!response.headers.get("content-type")?.includes("application/json")) {
        await response.body?.cancel();
        return json(res, response.ok ? 502 : response.status, { error: "garm_invalid_response" });
      }
      return json(res, response.status, forgeResponse(forge.service, JSON.parse(await readApiResponse(response))));
    }
    const reply = {
      "content-type": response.headers.get("content-type") ?? "application/json", "cache-control": "no-store",
    };
    for (const name of ["content-disposition", "etag", "last-modified", "x-voffice-token", "x-vscheduler-auto-model"]) {
      const value = response.headers.get(name);
      if (value) reply[name] = value;
    }
    if (service?.name === "album" && response.status === 401) delete runtime.albumExchange;
    if (streamableMcp) {
      for (const name of ["mcp-session-id", "mcp-protocol-version"]) {
        const value = response.headers.get(name);
        if (value) reply[name] = value;
      }
    }
    res.writeHead(response.status, reply);
    if (response.body) await pipeline(Readable.fromWeb(response.body), res);
    else res.end();
  } catch {
    if (res.headersSent) res.destroy();
    else json(res, 502, { error: "capability_upstream_failed" });
  }
});
capabilities.listen(internalPort, "127.0.0.1");
web.listen(8080, "0.0.0.0");

// Restore the transport even when model authorization needs renewal.
for (const record of await listUsers(userFile)) {
  if (await hasEnabledBot(record.account)) {
    void ensureTenant(record).catch(() => {});
  }
}

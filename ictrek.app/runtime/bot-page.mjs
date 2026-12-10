import { readFile } from "node:fs/promises";

const channels = [
  ["wechat", "wechat", "微信", "WeChat", "扫码绑定账号", "Link your account by QR code"],
  ["feishu", "feishu", "飞书", "Feishu", "连接飞书自建应用", "Connect a Feishu app"],
  ["lark", "feishu", "Lark", "Lark", "连接 Lark 自建应用", "Connect a Lark app"],
  ["wecom", "wecom", "企业微信", "WeCom", "接入长连接智能机器人", "Connect a long-connection bot"],
  ["dingtalk", "dingtalk", "钉钉", "DingTalk", "接入 Stream 机器人", "Connect a Stream bot"],
  ["telegram", "telegram", "Telegram", "Telegram", "使用 BotFather 令牌", "Use a BotFather token"],
  ["discord", "discord", "Discord", "Discord", "连接机器人与指定频道", "Connect a bot to a channel"],
  ["slack", "slack", "Slack", "Slack", "连接 Slack 应用和会话", "Connect a Slack app and conversation"],
  ["qq", "qq", "QQ", "QQ", "接入 QQ 开放平台私聊", "Connect QQ private messages"],
];
const icons = new Map(await Promise.all(
  [...new Set(channels.map(([, icon]) => icon))].map(async icon => {
    const bytes = await readFile(new URL(`./bot-icons/${icon}.png`, import.meta.url));
    return [icon, `data:image/png;base64,${bytes.toString("base64")}`];
  }),
));
const styles = await readFile(new URL("./bot-page.css", import.meta.url), "utf8");

export function botPage(base, runtime, locale) {
  const chinese = locale === "zh";
  const labels = chinese ? {
    title: "IM 机器人", enabled: "启用机器人", token: "机器人令牌或应用密钥", sender: "允许的发送者 ID", channel: "平台", chat: "会话 ID", appId: "应用 ID", qr: "获取微信登录二维码", verify: "提交验证码", code: "手机验证码", paired: "扫码已确认，保存后启用。", expired: "二维码已失效，请重新获取。", sessionExpired: "微信连接已失效。请重新扫码，确认后点击保存。", wechatSessions: "微信会话", wechatChat: "微信聊天", wechatReport: "微信报销", current: "（当前）", legacySession: "（历史）",
    provider: "模型供应商", model: "模型", variant: "思考级别", default: "默认", pickProvider: "选择供应商", pickModel: "选择模型", catalogLoading: "正在读取当前账户可用的模型…", catalogEmpty: "当前账户没有可用的对话模型。请在工作区连接供应商后刷新。", catalogFailed: "无法读取模型，请刷新重试。", missing: "当前不可用", reload: "刷新模型列表", loadFailed: "无法读取机器人配置，请重新打开页面。", unbound: "请使用微信扫码绑定允许的账号。", bound: "已绑定账号", senderHelp: {
      telegram: "从你的账号给机器人发送私聊消息，在 Telegram Bot API 更新记录中查找 message.from.id。",
      feishu: "从飞书应用收到的消息事件中复制 sender.sender_id.open_id（ou_ 开头）。",
      lark: "从 Lark 应用收到的消息事件中复制 sender.sender_id.open_id（ou_ 开头）。",
      discord: "在 Discord 开启开发者模式，右键点击允许的用户，选择「复制用户 ID」。",
      slack: "打开允许成员的 Slack 个人资料，从「更多」菜单选择「复制成员 ID」。",
      wecom: "在企业微信通讯录中查找该成员的账号 ID，或查看机器人消息事件中的 from.userid。",
      dingtalk: "从钉钉机器人收到的 Stream 消息中复制 senderStaffId；该字段为空时使用 senderId。",
      qq: "从 QQ 机器人收到的私聊事件中复制 author.user_openid。",
    }, save: "保存", saved: "已保存", error: "保存失败",
    browse: "消息平台", choose: "选择要配置的平台。", back: "返回平台", connection: "连接与访问权限", modelSettings: "回复模型", configLoading: "正在读取机器人配置…",
    hint: "机器人只处理指定发送者的文本，并在配置的会话中回复。Telegram 使用私聊。请为其他平台使用专用会话。已有凭据可留空，关闭机器人会清除凭据。",
  } : {
    title: "IM bot", enabled: "Enable bot", token: "Bot token or app secret", sender: "Allowed sender ID", channel: "Platform", chat: "Conversation ID", appId: "App ID", qr: "Get WeChat login QR code", verify: "Submit code", code: "Verification code", paired: "WeChat authorized. Save to enable the bot.", expired: "The QR code expired. Get a new code.", sessionExpired: "The WeChat connection expired. Scan a new code, then select Save.", wechatSessions: "WeChat sessions", wechatChat: "WeChat chat", wechatReport: "WeChat reimbursement", current: " (active)", legacySession: " (history)",
    provider: "Model provider", model: "Model", variant: "Thinking level", default: "Default", pickProvider: "Select a provider", pickModel: "Select a model", catalogLoading: "Loading models available to your account…", catalogEmpty: "Your account has no available chat models. Connect a provider in Workspace and refresh.", catalogFailed: "Could not load models. Refresh to try again.", missing: "Unavailable", reload: "Refresh model list", loadFailed: "Could not load bot settings. Reopen the page to try again.", unbound: "Scan the QR code with the WeChat account you want to allow.", bound: "Linked account", senderHelp: {
      telegram: "Send the bot a private message from your account and find message.from.id in its Telegram Bot API updates.",
      feishu: "Copy sender.sender_id.open_id (starting with ou_) from a message event received by your Feishu app.",
      lark: "Copy sender.sender_id.open_id (starting with ou_) from a message event received by your Lark app.",
      discord: "Enable Developer Mode in Discord, right-click the user and select Copy User ID.",
      slack: "Open the Slack member profile and select Copy member ID from the More menu.",
      wecom: "Find the member account ID in the WeCom directory or copy from.userid from a bot message event.",
      dingtalk: "Copy senderStaffId from an incoming DingTalk Stream message. If it is empty, copy senderId.",
      qq: "Copy author.user_openid from a direct-message event received by the QQ bot.",
    }, save: "Save", saved: "Saved", error: "Could not save",
    browse: "Messaging platforms", choose: "Choose a platform to configure.", back: "Back to platforms", connection: "Connection and access", modelSettings: "Reply model", configLoading: "Loading bot settings…",
    hint: "The bot answers text from the allowed sender in the configured conversation. Telegram uses private messages. Use a dedicated conversation on the other platforms. Leave the credential blank to keep it. Disabling a bot clears its credential.",
  };
  return `<!doctype html><html lang="${chinese ? "zh-CN" : "en"}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>${labels.title}</title>
<style>${styles}</style>
<a href="${base}">OpenChamber</a><h1>${labels.title}</h1>
<section id="platforms" aria-labelledby="platform-heading">
<h2 id="platform-heading">${labels.browse}</h2><p class="description">${labels.choose}</p>
<div class="channels">${channels.map(([id, icon, zh, en, zhNote, enNote]) => `
<button type="button" class="channel" data-channel="${id}">
<img src="${icons.get(icon)}" alt=""><span><strong>${chinese ? zh : en}</strong><small>${chinese ? zhNote : enNote}</small></span>
</button>`).join("")}</div>
</section>
<section id="channel-settings" hidden>
<button type="button" class="back" id="back">${labels.back}</button>
<div class="detail-heading"><img id="channel-icon" alt=""><h2 id="channel-title" tabindex="-1"></h2></div>
<form id="settings">
<fieldset class="settings-section" id="connection" disabled>
<div class="section-heading"><h3>${labels.connection}</h3><label><input name="enabled" type="checkbox"> ${labels.enabled}</label></div>
<p class="description">${labels.hint}</p>
<div class="fields">
<label id="token" class="field span-columns">${labels.token}<input name="token" type="password" autocomplete="new-password"></label>
<section id="wechat-pairing" class="span-columns" hidden>
<p id="wechat-account" aria-live="polite"></p>
<button type="button" id="qr">${labels.qr}</button><img id="code-image" alt="${labels.qr}" hidden>
<div id="verify" hidden><label class="field">${labels.code}<input name="code" inputmode="numeric" autocomplete="one-time-code"></label>
<button type="button" id="send-code">${labels.verify}</button></div>
<div id="wechat-history" hidden><h4>${labels.wechatSessions}</h4><ul id="wechat-history-list"></ul></div>
</section>
<label id="sender" class="field span-columns">${labels.sender}<input name="sender" autocomplete="off" aria-describedby="sender-help"><small id="sender-help"></small></label>
<label id="chat" class="field" hidden>${labels.chat}<input name="chat" autocomplete="off"></label>
<label id="appId" class="field" hidden>${labels.appId}<input name="appId" autocomplete="off"></label>
</div>
</fieldset>
<fieldset class="settings-section" id="catalog" disabled>
<div class="section-heading"><h3>${labels.modelSettings}</h3><button id="refresh" type="button">${labels.reload}</button></div>
<p id="catalog-status" role="status"></p>
<div class="fields">
<label class="field">${labels.provider}<select name="provider" disabled></select></label>
<label class="field">${labels.model}<select name="model" disabled></select></label>
<label class="field" id="variant" hidden>${labels.variant}<select name="variant"></select></label>
</div>
</fieldset>
<div class="toolbar form-footer"><button id="save" type="submit" disabled>${labels.save}</button><output role="status"></output></div>
</form>
</section>
<script>window.__OPENCHAMBER_VOS_BASE__ = ${JSON.stringify(base)};</script>
<script src="${base}_vos/bridge.js"></script>
<script>
(() => {
  const runtime = ${JSON.stringify(runtime)};
  const route = runtime + "vos-bot";
  const settings = document.getElementById("settings");
  const field = name => settings.elements.namedItem(name);
  const button = document.getElementById("save");
  const back = document.getElementById("back");
  const qrButton = document.getElementById("qr");
  const refresh = document.getElementById("refresh");
  const result = settings.querySelector("output");
  const text = ${JSON.stringify(labels)};
  const platforms = document.getElementById("platforms");
  const panel = document.getElementById("channel-settings");
  const connection = document.getElementById("connection");
  const modelFields = document.getElementById("catalog");
  let channel = "";
  let lastCard;
  let pairing;
  let pollingId;
  let boundSender;
  let configVersion = 0;
  let loaded = false;
  let saving = false;
  let loadedSession = false;
  let catalog;
  const providerSelect = field("provider");
  const modelSelect = field("model");
  const variantSelect = field("variant");
  const enabled = field("enabled");
  const catalogStatus = document.getElementById("catalog-status");

  function updateSave() {
    back.disabled = saving;
    qrButton.disabled = !loaded || saving;
    button.disabled = !loaded || saving || (enabled.checked && (!modelSelect.value || modelSelect.selectedOptions[0]?.disabled || variantSelect.selectedOptions[0]?.disabled ||
      (channel === "wechat" && !boundSender)));
  }
  function renderVariants(selected = "") {
    const model = catalog?.models.find(row => row.providerID === providerSelect.value && row.modelID === modelSelect.value);
    const variants = Array.isArray(model?.variants) ? model.variants : [];
    variantSelect.replaceChildren(new Option(text.default, ""));
    const names = ${JSON.stringify(chinese
      ? { off: "关闭", minimal: "极低", low: "低", medium: "中", high: "高", xhigh: "极高", max: "最高" }
      : { off: "Off", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Maximum" })};
    for (const { id } of variants) variantSelect.add(new Option(Object.hasOwn(names, id) ? names[id] : id, id));
    if (selected && !variants.some(variant => variant.id === selected)) {
      const option = new Option(selected + " (" + text.missing + ")", selected, false, true);
      option.disabled = true;
      variantSelect.add(option);
    }
    variantSelect.value = selected;
    document.getElementById("variant").hidden = !model || (variants.length === 0 && !selected);
  }
  function renderModels(selected = "", variant = "") {
    modelSelect.replaceChildren(new Option(text.pickModel, ""));
    const models = catalog?.models.filter(row => row.providerID === providerSelect.value) ?? [];
    for (const model of models) modelSelect.add(new Option(model.name || model.modelID, model.modelID));
    if (selected && !models.some(row => row.modelID === selected)) {
      const option = new Option(selected + " (" + text.missing + ")", selected, false, true);
      option.disabled = true;
      modelSelect.add(option);
    }
    modelSelect.value = selected;
    modelSelect.disabled = models.length === 0;
    renderVariants(variant);
    updateSave();
  }
  function renderProviders(config = {}) {
    const providers = catalog?.providers ?? [];
    providerSelect.replaceChildren(new Option(text.pickProvider, ""));
    for (const provider of providers) providerSelect.add(new Option(provider.name, provider.id));
    if (config.provider && !providers.some(row => row.id === config.provider)) {
      const option = new Option(config.provider + " (" + text.missing + ")", config.provider, false, true);
      option.disabled = true;
      providerSelect.add(option);
    }
    providerSelect.value = config.provider || (providers.some(row => row.id === "v-scheduler") ? "v-scheduler" : providers[0]?.id ?? "");
    providerSelect.disabled = providers.length === 0;
    renderModels(config.model, config.variant);
  }
  async function getData(path) {
    const response = await fetch(path, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("Catalog request failed");
    const { data } = await response.json();
    if (!Array.isArray(data)) throw new Error("Invalid catalog");
    return data;
  }
  async function refreshCatalog() {
    refresh.disabled = true;
    catalogStatus.textContent = text.catalogLoading;
    try {
      let models = [];
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await getData(runtime + "api/plugin");
        models = await getData(runtime + "api/model?types=chat");
        if (models.length > 0) break;
        if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 1000));
      }
      models = models.filter(row => row.enabled !== false && row.status !== "deprecated");
      const names = new Map((await getData(runtime + "api/provider")).map(row => [row.id, row.name]));
      const providerIds = new Set(models.map(row => row.providerID));
      const providers = [...providerIds].map(id => ({
        id, name: ({ "v-scheduler": "V-Scheduler", "v-scheduler-responses": "V-Scheduler (Responses)", "v-scheduler-anthropic": "V-Scheduler (Messages)" })[id]
          || names.get(id) || id,
      }));
      catalog = { models, providers };
      catalogStatus.textContent = models.length ? "" : text.catalogEmpty;
      renderProviders({ provider: providerSelect.value, model: modelSelect.value, variant: variantSelect.value });
    } catch {
      catalogStatus.textContent = text.catalogFailed;
    } finally {
      refresh.disabled = false;
    }
  }
  let qrVersion = 0;
  const qrSection = document.getElementById("wechat-pairing");
  const qrImage = document.getElementById("code-image");
  const verification = document.getElementById("verify");
  function resetPairing() {
    qrVersion += 1;
    pairing = undefined;
    pollingId = undefined;
    field("code").value = "";
    qrImage.hidden = true;
    verification.hidden = true;
  }
  const endpoint = () => route + "?channel=" + encodeURIComponent(channel);
  function showWeChatAccount(sender) {
    boundSender = sender;
    document.getElementById("wechat-account").textContent = sender ? text.bound + " · " + sender : text.unbound;
    updateSave();
  }
  function showWeChatSessions(sessions) {
    const list = document.getElementById("wechat-history-list");
    list.replaceChildren();
    for (const session of sessions) {
      const row = document.createElement("li");
      const link = document.createElement("a");
      const url = new URL(window.__OPENCHAMBER_VOS_BASE__, window.location.origin);
      url.searchParams.set("session", session.id);
      link.href = url;
      link.target = "_parent";
      link.textContent = (session.number ? session.number + ". " : "") +
        (session.reimbursement ? text.wechatReport : text.wechatChat) +
        (session.number ? (session.current ? text.current : "") : text.legacySession);
      row.append(link);
      list.append(row);
    }
    document.getElementById("wechat-history").hidden = !sessions.length;
  }
  async function showLegacyWeChatSessions(sessions, version) {
    try {
      const [home, all] = await Promise.all([
        fetch(runtime + "api/fs/home", { signal: AbortSignal.timeout(8000) }).then(response => response.json()),
        fetch(runtime + "api/session?limit=100", { signal: AbortSignal.timeout(8000) }).then(response => response.json()),
      ]);
      if (version !== configVersion || !home.home) return;
      const rows = all.data ?? all;
      if (!Array.isArray(rows)) return;
      const workspace = home.home + "/workspace";
      const known = new Set(sessions.map(session => session.id));
      const legacy = rows.flatMap(session => {
        if (!session?.id || known.has(session.id)) return [];
        const dir = session.location?.directory;
        if (dir?.startsWith(workspace + "/wechat-reimbursements/report-")) return [{ id: session.id, reimbursement: true }];
        if (dir === workspace && session.title === "wechat") return [{ id: session.id }];
        return [];
      });
      showWeChatSessions([...sessions, ...legacy]);
    } catch { /* Keep the session links already loaded from this binding. */ }
  }
  async function load() {
    const version = ++configVersion;
    loaded = false;
    saving = false;
    connection.disabled = true;
    modelFields.disabled = true;
    result.textContent = text.configLoading;
    enabled.checked = false;
    for (const key of ["token", "sender", "chat", "appId"]) field(key).value = "";
    resetPairing();
    showWeChatAccount();
    showWeChatSessions([]);
    renderProviders();
    document.getElementById("chat").hidden = ["telegram", "wechat", "qq"].includes(channel);
    document.getElementById("appId").hidden = ["telegram", "wechat", "slack", "discord"].includes(channel);
    qrSection.hidden = channel !== "wechat";
    document.getElementById("token").hidden = channel === "wechat";
    document.getElementById("sender").hidden = channel === "wechat";
    document.getElementById("sender-help").textContent = text.senderHelp[channel] ?? "";
    try {
      const response = await fetch(endpoint(), { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(text.loadFailed);
      const config = await response.json();
      if (version !== configVersion) return;
      enabled.checked = config.enabled;
      for (const key of ["sender", "chat", "appId"]) field(key).value = config[key] ?? "";
      showWeChatAccount(config.sender);
      showWeChatSessions(config.sessions ?? []);
      if (channel === "wechat") void showLegacyWeChatSessions(config.sessions ?? [], version);
      loaded = true;
      connection.disabled = false;
      modelFields.disabled = false;
      result.textContent = config.sessionExpired ? text.sessionExpired : "";
      renderProviders(config);
    } catch {
      if (version === configVersion) result.textContent = text.loadFailed;
    }
  }
  const session = openchamberVosReady.then(() => { loadedSession = true; }, () => {});
  let catalogRequested = false;
  for (const card of platforms.querySelectorAll("button[data-channel]")) {
    card.addEventListener("click", async () => {
      lastCard = card;
      channel = card.dataset.channel;
      platforms.hidden = true;
      panel.hidden = false;
      const title = document.getElementById("channel-title");
      title.textContent = card.querySelector("strong").textContent;
      document.getElementById("channel-icon").src = card.querySelector("img").src;
      title.focus();
      result.textContent = text.configLoading;
      await session;
      if (lastCard !== card || panel.hidden) return;
      if (!loadedSession) {
        result.textContent = text.loadFailed;
        return;
      }
      void load();
      if (!catalogRequested) {
        catalogRequested = true;
        void refreshCatalog();
      }
    });
  }
  back.addEventListener("click", () => {
    configVersion += 1;
    resetPairing();
    panel.hidden = true;
    platforms.hidden = false;
    lastCard?.focus();
  });
  providerSelect.addEventListener("change", () => renderModels());
  modelSelect.addEventListener("change", () => { renderVariants(); updateSave(); });
  enabled.addEventListener("change", updateSave);
  variantSelect.addEventListener("change", updateSave);
  refresh.addEventListener("click", () => { if (loadedSession) void refreshCatalog(); });
  const qrEndpoint = route + "/wechat/qr";
  async function poll(id, version, code = "") {
    if (version !== qrVersion) return;
    try {
      const response = await fetch(qrEndpoint + "/" + id, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }),
      });
      if (version !== qrVersion) return;
      if (!response.ok) throw new Error(text.error);
      const data = await response.json();
      if (version !== qrVersion) return;
      if (data.state === "ready") {
        pairing = id;
        enabled.checked = true;
        showWeChatAccount(data.sender);
        qrImage.hidden = true;
        verification.hidden = true;
        result.textContent = text.paired;
      } else if (data.state === "code-required") {
        verification.hidden = false;
      } else if (data.state === "expired") {
        resetPairing();
        result.textContent = text.expired;
      } else {
        verification.hidden = true;
        setTimeout(() => void poll(id, version), 1500);
      }
    } catch { if (version === qrVersion) result.textContent = text.error; }
  }
  document.getElementById("qr").addEventListener("click", async () => {
    resetPairing();
    const version = qrVersion;
    try {
      const response = await fetch(qrEndpoint, { method: "POST" });
      if (!response.ok) throw new Error(text.error);
      const { id, image } = await response.json();
      if (version !== qrVersion) return;
      if (typeof image !== "string" || !(image.startsWith("data:image/svg+xml;base64,") || image.startsWith("data:image/png;base64,"))) throw new Error(text.error);
      qrImage.src = image;
      qrImage.hidden = false;
      pollingId = id;
      void poll(id, version);
    } catch { if (version === qrVersion) result.textContent = text.error; }
  });
  document.getElementById("send-code").addEventListener("click", () => {
    if (pollingId) void poll(pollingId, qrVersion, field("code").value.trim());
    field("code").value = "";
  });
  settings.addEventListener("submit", async event => {
    event.preventDefault();
    if (button.disabled) return;
    const version = configVersion;
    saving = true;
    updateSave();
    try {
      const payload = { enabled: field("enabled").checked, ...(channel === "wechat" ? { pairing } : {}) };
      for (const key of ["token", "sender", "chat", "appId", "provider", "model", "variant"]) payload[key] = field(key).value.trim();
      const response = await fetch(endpoint(), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error(text.error);
      if (version !== configVersion) return;
      field("token").value = "";
      if (channel === "wechat") {
        resetPairing();
        if (!payload.enabled) showWeChatAccount();
      }
      result.textContent = text.saved;
    } catch {
      if (version === configVersion) result.textContent = text.error;
    } finally {
      if (version === configVersion) {
        saving = false;
        updateSave();
      }
    }
  });
})();
</script></html>`;
}

export function botPage(base, runtime, locale) {
  const chinese = locale === "zh";
  const labels = chinese ? {
    title: "IM 机器人", enabled: "启用机器人", token: "机器人令牌或应用密钥", sender: "允许的发送者 ID", channel: "平台", chat: "会话 ID", appId: "应用 ID", qr: "获取微信登录二维码", verify: "提交验证码", code: "手机验证码", paired: "扫码已确认，保存后启用。", expired: "二维码已失效，请重新获取。",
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
    hint: "机器人只处理指定发送者的文本，并在配置的会话中回复。Telegram 使用私聊。请为其他平台使用专用会话。已有凭据可留空，关闭机器人会清除凭据。",
  } : {
    title: "IM bot", enabled: "Enable bot", token: "Bot token or app secret", sender: "Allowed sender ID", channel: "Platform", chat: "Conversation ID", appId: "App ID", qr: "Get WeChat login QR code", verify: "Submit code", code: "Verification code", paired: "WeChat authorized. Save to enable the bot.", expired: "The QR code expired. Get a new code.",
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
    hint: "The bot answers text from the allowed sender in the configured conversation. Telegram uses private messages. Use a dedicated conversation on the other platforms. Leave the credential blank to keep it. Disabling a bot clears its credential.",
  };
  return `<!doctype html><html lang="${chinese ? "zh-CN" : "en"}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>${labels.title}</title>
<style>
html{color-scheme:light dark;font:16px/1.55 system-ui}body{max-width:32rem;margin:2.5rem auto;padding:0 1.25rem}
label{display:block;margin:1rem 0}input:not([type=checkbox]){display:block;box-sizing:border-box;width:100%;padding:.4rem;font:inherit}
small{display:block;margin-top:.3rem}p{overflow-wrap:anywhere}[hidden]{display:none}select{font:inherit;max-width:100%}.model-select{display:block;width:100%;padding:.4rem}img{display:block;width:12rem;height:12rem;margin-block:.5rem}button{padding:.45rem .9rem;font:inherit}output{display:inline-block;margin-inline-start:1rem}
</style>
<a href="${base}">OpenChamber</a><h1>${labels.title}</h1><p>${labels.hint}</p>
<form id="settings">
<label>${labels.channel}<select name="channel">
<option value="telegram">Telegram</option><option value="feishu">飞书</option><option value="lark">Lark</option>
<option value="discord">Discord</option><option value="slack">Slack</option>
<option value="wechat">微信 / WeChat</option><option value="wecom">企业微信 / WeCom</option>
<option value="dingtalk">钉钉 / DingTalk</option><option value="qq">QQ</option>
</select></label>
<label><input name="enabled" type="checkbox"> ${labels.enabled}</label>
<label id="token">${labels.token}<input name="token" type="password" autocomplete="new-password"></label>
<section id="wechat-pairing" hidden>
<p id="wechat-account" aria-live="polite"></p>
<button type="button" id="qr">${labels.qr}</button><img id="code-image" alt="WeChat QR" hidden>
<div id="verify" hidden><label>${labels.code}<input name="code" inputmode="numeric" autocomplete="one-time-code"></label>
<button type="button" id="send-code">${labels.verify}</button></div>
</section>
<label id="sender">${labels.sender}<input name="sender" autocomplete="off" aria-describedby="sender-help"><small id="sender-help"></small></label>
<label id="chat" hidden>${labels.chat}<input name="chat" autocomplete="off"></label>
<label id="appId" hidden>${labels.appId}<input name="appId" autocomplete="off"></label>
<label>${labels.provider}<select class="model-select" name="provider" disabled></select></label>
<label>${labels.model}<select class="model-select" name="model" disabled></select></label>
<label id="variant" hidden>${labels.variant}<select class="model-select" name="variant"></select></label>
<p id="catalog-status" role="status"></p><button id="refresh" type="button">${labels.reload}</button>
<button id="save" type="submit" disabled>${labels.save}</button><output aria-live="polite"></output>
</form>
<script>window.__OPENCHAMBER_VOS_BASE__ = ${JSON.stringify(base)};</script>
<script src="${base}_vos/bridge.js"></script>
<script>
(() => {
  const runtime = ${JSON.stringify(runtime)};
  const route = runtime + "vos-bot";
  const settings = document.getElementById("settings");
  const field = name => settings.elements.namedItem(name);
  const button = document.getElementById("save");
  const qrButton = document.getElementById("qr");
  const refresh = document.getElementById("refresh");
  const result = settings.querySelector("output");
  const text = ${JSON.stringify(labels)};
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
    button.disabled = !loaded || saving || (enabled.checked && (!modelSelect.value || modelSelect.selectedOptions[0]?.disabled || variantSelect.selectedOptions[0]?.disabled ||
      (field("channel").value === "wechat" && !boundSender)));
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
  const endpoint = () => route + "?channel=" + encodeURIComponent(field("channel").value);
  function showWeChatAccount(sender) {
    boundSender = sender;
    document.getElementById("wechat-account").textContent = sender ? text.bound + " · " + sender : text.unbound;
    updateSave();
  }
  async function load() {
    const channel = field("channel").value;
    const version = ++configVersion;
    loaded = false;
    saving = false;
    result.textContent = "";
    qrButton.disabled = true;
    enabled.checked = false;
    for (const key of ["token", "sender", "chat", "appId"]) field(key).value = "";
    resetPairing();
    showWeChatAccount();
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
      loaded = true;
      renderProviders(config);
      qrButton.disabled = false;
    } catch {
      if (version === configVersion) result.textContent = text.loadFailed;
    }
  }
  openchamberVosReady.then(() => {
    loadedSession = true;
    void load();
    void refreshCatalog();
  }, () => { result.textContent = text.loadFailed; });
  field("channel").addEventListener("change", () => { if (loadedSession) void load(); });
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
      const payload = { enabled: field("enabled").checked, ...(field("channel").value === "wechat" ? { pairing } : {}) };
      for (const key of ["token", "sender", "chat", "appId", "provider", "model", "variant"]) payload[key] = field(key).value.trim();
      const response = await fetch(endpoint(), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error(text.error);
      if (version !== configVersion) return;
      field("token").value = "";
      if (!payload.enabled && field("channel").value === "wechat") {
        resetPairing();
        showWeChatAccount();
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

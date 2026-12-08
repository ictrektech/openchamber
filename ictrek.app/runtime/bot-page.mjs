export function botPage(base, runtime, locale) {
  const chinese = locale === "zh";
  const labels = chinese ? {
    title: "IM 机器人", enabled: "启用机器人", token: "机器人令牌或应用密钥", sender: "允许的发送者 ID", channel: "平台", chat: "会话 ID", appId: "应用 ID", qr: "获取微信登录二维码", verify: "提交验证码", code: "手机验证码", paired: "扫码已确认，保存后启用。", expired: "二维码已失效，请重新获取。",
    provider: "模型供应商 ID", model: "模型 ID", save: "保存", saved: "已保存", error: "保存失败",
    hint: "机器人只处理指定发送者的文本，并在配置的会话中回复。Telegram 使用私聊。请为其他平台使用专用会话。已有凭据可留空，关闭机器人会清除凭据。",
  } : {
    title: "IM bot", enabled: "Enable bot", token: "Bot token or app secret", sender: "Allowed sender ID", channel: "Platform", chat: "Conversation ID", appId: "App ID", qr: "Get WeChat login QR code", verify: "Submit code", code: "Verification code", paired: "WeChat authorized. Save to enable the bot.", expired: "The QR code expired. Get a new code.",
    provider: "Model provider ID", model: "Model ID", save: "Save", saved: "Saved", error: "Could not save",
    hint: "The bot answers text from the allowed sender in the configured conversation. Telegram uses private messages. Use a dedicated conversation on the other platforms. Leave the credential blank to keep it. Disabling a bot clears its credential.",
  };
  return `<!doctype html><html lang="${chinese ? "zh-CN" : "en"}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>${labels.title}</title>
<style>
html{color-scheme:light dark;font:16px/1.55 system-ui}body{max-width:32rem;margin:2.5rem auto;padding:0 1.25rem}
label{display:block;margin:1rem 0}input:not([type=checkbox]){display:block;box-sizing:border-box;width:100%;padding:.4rem;font:inherit}
[hidden]{display:none}select{margin-inline-start:.75rem;font:inherit}img{display:block;width:12rem;height:12rem;margin-block:.5rem}button{padding:.45rem .9rem;font:inherit}output{display:inline-block;margin-inline-start:1rem}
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
<button type="button" id="qr">${labels.qr}</button><img id="code-image" alt="WeChat QR" hidden>
<div id="verify" hidden><label>${labels.code}<input name="code" inputmode="numeric" autocomplete="one-time-code"></label>
<button type="button" id="send-code">${labels.verify}</button></div>
</section>
<label>${labels.sender}<input name="sender" autocomplete="off"></label>
<label id="chat" hidden>${labels.chat}<input name="chat" autocomplete="off"></label>
<label id="appId" hidden>${labels.appId}<input name="appId" autocomplete="off"></label>
<label>${labels.provider}<input name="provider" value="v-scheduler" autocomplete="off"></label>
<label>${labels.model}<input name="model" autocomplete="off"></label>
<button disabled>${labels.save}</button><output aria-live="polite"></output>
</form>
<script>window.__OPENCHAMBER_VOS_BASE__ = ${JSON.stringify(base)};</script>
<script src="${base}_vos/bridge.js"></script>
<script>
(() => {
  const route = ${JSON.stringify(runtime + "vos-bot")};
  const settings = document.getElementById("settings");
  const field = name => settings.elements.namedItem(name);
  const button = settings.querySelector("button");
  const result = settings.querySelector("output");
  const error = ${JSON.stringify(labels.error)};
  const text = ${JSON.stringify(labels)};
  let pairing;
  let qrVersion = 0;
  const qrSection = document.getElementById("wechat-pairing");
  const qrImage = document.getElementById("code-image");
  const verification = document.getElementById("verify");
  function resetPairing() {
    qrVersion += 1;
    pairing = undefined;
    field("code").value = "";
    qrImage.hidden = true;
    verification.hidden = true;
  }
  const endpoint = () => route + "?channel=" + encodeURIComponent(field("channel").value);
  async function load() {
    const channel = field("channel").value;
    button.disabled = true;
    field("token").value = "";
    resetPairing();
    document.getElementById("chat").hidden = ["telegram", "wechat", "qq"].includes(channel);
    document.getElementById("appId").hidden = ["telegram", "wechat", "slack", "discord"].includes(channel);
    qrSection.hidden = channel !== "wechat";
    document.getElementById("token").hidden = channel === "wechat";
    field("sender").readOnly = channel === "wechat";
    try {
      const response = await fetch(endpoint());
      if (!response.ok) throw new Error(error);
      const config = await response.json();
      if (field("channel").value !== channel) return;
      field("enabled").checked = config.enabled;
      for (const key of ["sender", "chat", "appId", "provider", "model"]) {
        field(key).value = config[key] ?? (key === "provider" ? "v-scheduler" : "");
      }
      result.textContent = "";
      button.disabled = false;
    } catch { result.textContent = error; }
  }
  openchamberVosReady.then(load, () => { result.textContent = error; });
  field("channel").addEventListener("change", load);
  const qrEndpoint = route + "/wechat/qr";
  let pollingId;
  async function poll(id, version, code = "") {
    if (version !== qrVersion) return;
    try {
      const response = await fetch(qrEndpoint + "/" + id, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }),
      });
      if (version !== qrVersion) return;
      if (!response.ok) throw new Error(error);
      const data = await response.json();
      if (data.state === "ready") {
        pairing = id;
        field("sender").value = data.sender;
        field("enabled").checked = true;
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
    } catch { result.textContent = error; }
  }
  document.getElementById("qr").addEventListener("click", async () => {
    resetPairing();
    const version = qrVersion;
    try {
      const response = await fetch(qrEndpoint, { method: "POST" });
      if (!response.ok) throw new Error(error);
      const { id, image } = await response.json();
      if (version !== qrVersion) return;
      if (typeof image !== "string" || !(image.startsWith("data:image/svg+xml;base64,") || image.startsWith("data:image/png;base64,"))) throw new Error(error);
      qrImage.src = image;
      qrImage.hidden = false;
      pollingId = id;
      void poll(id, version);
    } catch { result.textContent = error; }
  });
  document.getElementById("send-code").addEventListener("click", () => {
    if (pollingId) void poll(pollingId, qrVersion, field("code").value.trim());
    field("code").value = "";
  });
  settings.addEventListener("submit", async event => {
    event.preventDefault();
    button.disabled = true;
    try {
      const payload = { enabled: field("enabled").checked, ...(field("channel").value === "wechat" ? { pairing } : {}) };
      for (const key of ["token", "sender", "chat", "appId", "provider", "model"]) payload[key] = field(key).value.trim();
      const response = await fetch(endpoint(), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error(error);
      field("token").value = "";
      result.textContent = ${JSON.stringify(labels.saved)};
    } catch { result.textContent = error; }
    finally { button.disabled = false; }
  });
})();
</script></html>`;
}

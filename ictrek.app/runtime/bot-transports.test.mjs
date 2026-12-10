import assert from "node:assert/strict";
import test from "node:test";
import { socketBots } from "./socket-bots.mjs";
import { WeChatSessionExpired, wechat } from "./wechat-bot.mjs";
import { botTransports } from "./bot-transports.mjs";
import { validateBotSettings } from "./bot-settings.mjs";

const token = "123456789:abcdefghijklmnopqrstuvwxyz";
const common = { enabled: true, token, sender: "123456789", provider: "v-scheduler", model: "example" };

test("settings are validated for each transport and disable clears its credentials", () => {
  assert.equal(validateBotSettings(common, {}, "telegram").sender, common.sender);
  assert.equal(validateBotSettings({ ...common, token: "" }, common, "telegram").token, token);
  assert.equal(validateBotSettings(common, {}, "discord"), undefined);
  assert.deepEqual(validateBotSettings({ enabled: false }, common, "telegram"), { enabled: false });
});

test("an expired WeChat replacement cannot silently keep the previous sender", () => {
  const previous = { sender: "old-sender", token: "old-wechat-token", appId: "old-app" };
  const input = { ...common, pairing: "expired" };
  assert.equal(validateBotSettings(input, previous, "wechat"), undefined);
  assert.equal(validateBotSettings(common, previous, "wechat").sender, previous.sender);
  const paired = { sender: "new-sender", token: "new-wechat-token", appId: "new-app" };
  assert.equal(validateBotSettings(input, previous, "wechat", paired).sender, paired.sender);
});

test("a bot keeps a selected thinking variant and uses the model default when cleared", () => {
  const before = { ...common, variant: "high" };
  assert.equal(validateBotSettings(before, {}, "telegram").variant, "high");
  assert.equal(validateBotSettings({ ...before, variant: "" }, before, "telegram").variant, undefined);
  assert.equal(validateBotSettings({ ...before, variant: null }, before, "telegram"), undefined);
  assert.equal(validateBotSettings({ ...before, variant: "high/other" }, before, "telegram"), undefined);
});

test("IM adapters normalize inbound text and send a reply", async t => {
  const calls = [];
  const expected = {
    telegram: "telegram chat", discord: "discord chat", slack: "slack chat",
    feishu: "feishu chat", lark: "lark chat",
  };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    calls.push([parsed.hostname, parsed.pathname, init.method, init.body ? JSON.parse(init.body) : undefined]);
    let result;
    if (parsed.hostname === "api.telegram.org") {
      result = { result: parsed.pathname.endsWith("getUpdates") ? [{
        update_id: 1, message: { from: { id: 5 }, chat: { id: 6, type: "private" }, text: expected.telegram },
      }] : true };
    } else if (parsed.hostname === "discord.com") {
      result = init.method === "POST" ? {} : [{ id: "2", author: { id: "5" }, content: expected.discord }];
    } else if (parsed.hostname === "slack.com") {
      result = { ok: true, messages: [{ ts: "2", user: "5", text: expected.slack }] };
    } else if (parsed.pathname.includes("tenant_access_token")) {
      result = { code: 0, expire: 3600, tenant_access_token: "fixture" };
    } else {
      const channel = parsed.hostname === "open.feishu.cn" ? "feishu" : "lark";
      result = { code: 0, data: { items: [{
        message_id: "2", create_time: "2000", sender: { sender_type: "user", id: "5" },
        msg_type: "text", body: { content: JSON.stringify({ text: expected[channel] }) },
      }] } };
    }
    return Response.json(result);
  });
  for (const [channel, adapter] of Object.entries(botTransports)) {
    const settings = { token, chat: "6", appId: "test-app" };
    const cursor = ["feishu", "lark"].includes(channel) ? { time: "1000", ids: [] } : "1";
    const [message] = await adapter.read(settings, cursor);
    assert.equal(message.text, expected[channel]);
    assert.equal(message.sender, "5");
    await adapter.send(settings, message.chat, expected[channel]);
  }
  assert.equal(calls.filter(([, , method]) => method === "POST").length, 8);
});

test("WeChat reads text and replies to the matching iLink context", async t => {
  let outbound;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("/getupdates")) {
      return Response.json({ ret: 0, get_updates_buf: "next", msgs: [{
        from_user_id: "user@im.wechat", context_token: "context", message_type: 1,
        item_list: [{ type: 1, text_item: { text: "inbound" } }],
      }] });
    }
    outbound = JSON.parse(init.body).msg;
    return Response.json({ ret: 0 });
  });
  const settings = { origin: "https://ilinkai.weixin.qq.com", token: "fixture", appId: "bot" };
  const [message] = await wechat.read(settings, "");
  assert.equal(message.text, "inbound");
  assert.equal(message.cursor, "next");
  await wechat.send(settings, message.chat, "outbound");
  assert.equal(outbound.context_token, "context");
  assert.equal(outbound.to_user_id, "user@im.wechat");
});

test("DingTalk, WeCom and QQ use the inbound conversation or message for replies", async t => {
  const connections = [];
  class FixtureSocket extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    sent = [];
    constructor(url) {
      super();
      this.url = new URL(url);
      connections.push(this);
    }
    send(value) { this.sent.push(JSON.parse(value)); }
    close() { this.dispatchEvent(new Event("close")); }
    frame(value) { this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(value) })); }
  }
  const OriginalSocket = globalThis.WebSocket;
  globalThis.WebSocket = FixtureSocket;
  t.after(() => { globalThis.WebSocket = OriginalSocket; });
  const replies = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === "api.dingtalk.com") {
      return Response.json({ endpoint: "wss://wss-open-connection.dingtalk.com/connect", ticket: "test" });
    }
    if (parsed.hostname === "bots.qq.com") return Response.json({ access_token: "test" });
    if (parsed.pathname === "/gateway") return Response.json({ url: "wss://api.sgroup.qq.com/websocket" });
    replies.push([parsed.pathname, JSON.parse(options.body)]);
    return Response.json({});
  });
  const settings = { appId: "test", token: "token", sender: "sender" };
  try {
    const ding = socketBots.dingtalk;
    await ding.read(settings);
    connections[0].frame({ type: "CALLBACK", headers: { topic: "/v1.0/im/bot/messages/get", messageId: "ack" },
      data: JSON.stringify({ msgId: "msg", senderStaffId: "", senderId: "sender", conversationType: "1",
        text: { content: "DingTalk" }, sessionWebhook: "https://oapi.dingtalk.com/robot/sendBySession?test=1" }) });
    const [dingMessage] = await ding.read(settings);
    assert.equal(connections[0].sent[0].headers.messageId, "ack");
    await ding.send(settings, dingMessage.chat, dingMessage.text);
    assert.equal(replies[0][0], "/robot/sendBySession");

    const wecom = socketBots.wecom;
    await wecom.read(settings);
    connections[1].dispatchEvent(new Event("open"));
    connections[1].frame({ cmd: "aibot_msg_callback", body: { msgid: "msg", msgtype: "text", chattype: "single",
      from: { userid: "sender" }, text: { content: "WeCom" } } });
    const [wecomMessage] = await wecom.read(settings);
    await wecom.send(settings, wecomMessage.chat, wecomMessage.text);
    assert.equal(connections[1].sent[1].body.chatid, "sender");

    const qq = socketBots.qq;
    await qq.read(settings);
    connections[2].frame({ op: 10, d: { heartbeat_interval: 45000 } });
    connections[2].frame({ op: 0, t: "C2C_MESSAGE_CREATE", d: { id: "qq-message", author: { user_openid: "sender" }, content: "QQ" } });
    const [qqMessage] = await qq.read(settings);
    await qq.send(settings, qqMessage.chat, qqMessage.text, 0);
    assert.equal(replies[1][1].msg_id, "qq-message");
  } finally {
    for (const adapter of Object.values(socketBots)) adapter.close();
  }
});


test("WeChat identifies expired credentials in HTTP 200 responses", async t => {
  let payload = { errcode: -14 };
  t.mock.method(globalThis, "fetch", async () => Response.json(payload));
  await assert.rejects(wechat.read({ token: "fixture" }), WeChatSessionExpired);
  payload = { data: { ret: "-14" } };
  await assert.rejects(wechat.read({ token: "fixture" }), WeChatSessionExpired);
});

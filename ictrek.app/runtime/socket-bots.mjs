import { isNumber, isString } from "./json-types.mjs";
import { randomUUID } from "node:crypto";

function endpoint(value, protocol, domain) {
  const url = new URL(value);
  if (url.protocol !== protocol || url.username || url.password || !(
    url.hostname === domain || url.hostname.endsWith(`.${domain}`))) {
    throw new Error("IM provider returned an invalid endpoint");
  }
  return url;
}

async function json(url, options) {
  const response = await fetch(url, {
    redirect: "error", signal: AbortSignal.timeout(15_000), ...options,
  });
  if (!response.ok) throw new Error(`IM HTTP ${response.status}`);
  return response.json();
}

function post(body, authorization) {
  return {
    method: "POST",
    headers: Object.assign({ "content-type": "application/json" }, authorization ? { authorization } : undefined),
    body: JSON.stringify(body),
  };
}

function connectionAdapter(protocol) {
  let active;
  const close = () => {
    const previous = active;
    active = undefined;
    if (previous) {
      clearInterval(previous.timer);
      previous.socket.close();
    }
  };
  async function connect(settings) {
    const spec = await protocol.connect(settings);
    const socket = new WebSocket(spec.url);
    const setup = { socket, queue: [], settings, spec };
    const send = frame => {
      if (socket.readyState !== WebSocket.OPEN) throw new Error("IM connection closed");
      socket.send(JSON.stringify(frame));
    };
    setup.send = send;
    socket.addEventListener("open", () => {
      try { protocol.open?.(send, settings); } catch { socket.close(); }
    });
    socket.addEventListener("close", () => {
      clearInterval(setup.timer);
      if (active === setup) active = undefined;
    });
    socket.addEventListener("error", () => socket.close());
    socket.addEventListener("message", event => {
      if (!isString(event.data) || event.data.length > 1_048_576) return;
      try {
        const frame = JSON.parse(event.data);
        const input = protocol.message(frame, {
          send, settings, spec, close: () => socket.close(), setHeartbeat(ms, callback) {
            clearInterval(setup.timer);
            setup.timer = setInterval(() => {
              try { callback(); } catch { socket.close(); }
            }, Math.max(1000, Math.min(ms || 30_000, 90_000)));
          },
        });
        if (input && setup.queue.length < 100) setup.queue.push(input);
      } catch { socket.close(); }
    });
    return setup;
  }
  return {
    close,
    async read(settings) {
      if (!active || JSON.stringify(active.settings) !== JSON.stringify(settings)) {
        close();
        active = await connect(settings);
      }
      return active.queue.splice(0);
    },
    send(settings, target, text, part) {
      if (!active) throw new Error("IM connection unavailable");
      return protocol.reply(active, target, text, part);
    },
  };
}

const dingTopic = "/v1.0/im/bot/messages/get";
const dingtalk = connectionAdapter({
  async connect(settings) {
    const { endpoint: address, ticket } = await json("https://api.dingtalk.com/v1.0/gateway/connections/open", post({
      clientId: settings.appId, clientSecret: settings.token, localIp: "",
      subscriptions: [{ type: "CALLBACK", topic: dingTopic }], ua: "OpenChamber VOS",
    }));
    const url = endpoint(address, "wss:", "dingtalk.com");
    url.searchParams.set("ticket", ticket);
    return { url };
  },
  message(frame, { send, settings }) {
    const messageId = frame.headers?.messageId;
    if (frame.type === "SYSTEM" && frame.headers?.topic === "ping") {
      send({ code: 200, headers: { messageId, contentType: "application/json" }, message: "OK", data: frame.data ?? "{}" });
      return;
    }
    if (frame.type !== "CALLBACK" || frame.headers?.topic !== dingTopic) return;
    send({ code: 200, headers: { messageId, contentType: "application/json" }, message: "OK", data: "{}" });
    const message = JSON.parse(frame.data);
    if (settings.chat ? settings.chat !== message.conversationId : message.conversationType !== "1") return;
    return {
      cursor: message.msgId, sender: message.senderStaffId ?? message.senderId,
      text: message.text?.content, chat: message.sessionWebhook,
    };
  },
  async reply(_connection, target, text) {
    const url = endpoint(target, "https:", "oapi.dingtalk.com");
    if (url.pathname !== "/robot/sendBySession") throw new Error("Unknown DingTalk reply path");
    const result = await json(url, post({ msgtype: "text", text: { content: text } }));
    if (result.errcode) throw new Error("DingTalk rejected the reply");
  },
});

function wecomFrame(cmd, body) {
  return Object.assign({ cmd, headers: { req_id: randomUUID() } }, body ? { body } : undefined);
}

const wecom = connectionAdapter({
  async connect() { return { url: "wss://openws.work.weixin.qq.com" }; },
  open(send, settings) {
    send(wecomFrame("aibot_subscribe", { bot_id: settings.appId, secret: settings.token }));
  },
  message(frame, { send, settings, close, setHeartbeat }) {
    if (frame.errcode) return close();
    if (!frame.cmd && frame.errcode === 0) {
      setHeartbeat(30_000, () => send(wecomFrame("ping")));
      return;
    }
    const message = frame.body;
    if (frame.cmd !== "aibot_msg_callback" || message?.msgtype !== "text") return;
    if (settings.chat ? message.chatid !== settings.chat : message.chattype !== "single") return;
    return {
      cursor: message.msgid, sender: message.from?.userid,
      chat: message.chatid ?? message.from?.userid, text: message.text?.content,
    };
  },
  reply({ send }, chatid, text) {
    send(wecomFrame("aibot_send_msg", { chatid, msgtype: "markdown", markdown: { content: text } }));
  },
});

const qq = connectionAdapter({
  async connect(settings) {
    const { access_token: token } = await json("https://bots.qq.com/app/getAppAccessToken", post({
      appId: settings.appId, clientSecret: settings.token,
    }));
    if (!token) throw new Error("QQ app authorization rejected");
    const authorization = `QQBot ${token}`;
    const { url } = await json("https://api.sgroup.qq.com/gateway", { headers: { authorization } });
    return { url: endpoint(url, "wss:", "qq.com"), authorization, sequence: null };
  },
  message(frame, { send, spec, setHeartbeat, close }) {
    if (isNumber(frame.s)) spec.sequence = frame.s;
    if (frame.op === 10) {
      send({ op: 2, d: { token: spec.authorization, intents: 1 << 25, shard: [0, 1] } });
      setHeartbeat(frame.d?.heartbeat_interval, () => send({ op: 1, d: spec.sequence }));
    }
    if (frame.op === 1) send({ op: 1, d: spec.sequence });
    if (frame.op === 7 || frame.op === 9) close();
    if (frame.op !== 0 || frame.t !== "C2C_MESSAGE_CREATE") return;
    const message = frame.d;
    const sender = message.author?.user_openid;
    return {
      cursor: message.id, sender, text: message.content,
      chat: { id: sender, replyId: message.id },
    };
  },
  reply({ spec }, chat, text, part) {
    return json(`https://api.sgroup.qq.com/v2/users/${encodeURIComponent(chat.id)}/messages`, post({
      content: text, msg_type: 0, msg_id: chat.replyId, msg_seq: part + 1,
    }, spec.authorization));
  },
});

export const socketBots = { dingtalk, wecom, qq };

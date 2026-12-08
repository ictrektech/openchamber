async function request(url, options = {}) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    ...options,
  });
  if (!response.ok) throw new Error(`IM HTTP ${response.status}`);
  return response.json();
}

function jsonPost(body, authorization) {
  return {
    method: "POST",
    headers: Object.assign({ "content-type": "application/json" }, authorization ? { authorization } : undefined),
    body: JSON.stringify(body),
  };
}

function telegramCall(settings, method, body) {
  return request(`https://api.telegram.org/bot${settings.token}/${method}`, jsonPost(body))
    .then(data => data.result);
}

const telegram = {
  async read(settings, cursor) {
    const updates = await telegramCall(settings, "getUpdates", { offset: cursor, timeout: 10, allowed_updates: ["message"] });
    return (updates ?? []).filter(update => Number.isSafeInteger(update.update_id)).map(update => ({
      cursor: update.update_id + 1,
      sender: update.message?.chat?.type === "private" ? String(update.message.from?.id) : undefined,
      chat: update.message?.chat?.id,
      text: update.message?.text,
    }));
  },
  send: (settings, chat, text) => telegramCall(settings, "sendMessage", { chat_id: chat, text }),
};

const discord = {
  async read(settings, cursor) {
    const url = new URL(`https://discord.com/api/v10/channels/${settings.chat}/messages`);
    url.searchParams.set("limit", cursor ? "50" : "1");
    if (cursor) url.searchParams.set("after", cursor);
    const headers = { authorization: `Bot ${settings.token}` };
    const messages = await request(url, { headers });
    return [...messages].reverse().map(message => ({
      cursor: message.id,
      sender: cursor && !message.author?.bot ? message.author?.id : undefined,
      chat: settings.chat,
      text: message.content,
    }));
  },
  send: (settings, chat, text) => request(`https://discord.com/api/v10/channels/${chat}/messages`, jsonPost({
    content: text, allowed_mentions: { parse: [] },
  }, `Bot ${settings.token}`)),
};

const slack = {
  async read(settings, cursor) {
    const url = new URL("https://slack.com/api/conversations.history");
    url.searchParams.set("channel", settings.chat);
    url.searchParams.set("limit", cursor ? "15" : "1");
    if (cursor) url.searchParams.set("oldest", cursor);
    const result = await request(url, { headers: { authorization: `Bearer ${settings.token}` } });
    if (!result.ok) throw new Error("Slack history is unavailable");
    return [...result.messages].reverse().map(message => ({
      cursor: message.ts,
      sender: cursor && !message.bot_id && !message.subtype ? message.user : undefined,
      chat: settings.chat,
      text: message.text,
    }));
  },
  async send(settings, chat, text) {
    const result = await request("https://slack.com/api/chat.postMessage", jsonPost({
      channel: chat, text, mrkdwn: false, unfurl_links: false, unfurl_media: false,
    }, `Bearer ${settings.token}`));
    if (!result.ok) throw new Error("Slack rejected the reply");
  },
};

function feishu(base) {
  let cache;
  async function access(settings) {
    if (cache?.id === settings.appId && cache?.secret === settings.token && cache.expires > Date.now()) {
      return cache.token;
    }
    const result = await request(`${base}/open-apis/auth/v3/tenant_access_token/internal`, jsonPost({
      app_id: settings.appId, app_secret: settings.token,
    }));
    if (result.code !== 0 || !result.tenant_access_token) throw new Error("IM app authorization failed");
    cache = {
      id: settings.appId, secret: settings.token, token: result.tenant_access_token,
      expires: Date.now() + Math.max(1, result.expire - 60) * 1000,
    };
    return cache.token;
  }
  return {
    async read(settings, cursor) {
      const authorization = `Bearer ${await access(settings)}`;
      const url = new URL(`${base}/open-apis/im/v1/messages`);
      for (const [key, value] of Object.entries(Object.assign({ container_id_type: "chat", container_id: settings.chat, sort_type: cursor ? "ByCreateTimeAsc" : "ByCreateTimeDesc", page_size: cursor ? "50" : "1" },
                    cursor ? { start_time: String(Math.trunc(Number(cursor.time) / 1000)) } : undefined))) url.searchParams.set(key, value);
      const result = await request(url, { headers: { authorization } });
      if (result.code !== 0) throw new Error("IM message history is unavailable");
      return (result.data?.items ?? []).filter(row => !cursor ||
        Number(row.create_time) > Number(cursor.time) || row.create_time === cursor.time && !(cursor.ids ?? []).includes(row.message_id)
      ).map(row => {
        let text;
        try {
          if (row.msg_type === "text") text = JSON.parse(row.body.content).text;
        } catch { /* The IM bot handles text messages. */ }
        return {
          cursor: { time: row.create_time, ids: [row.message_id] },
          sender: cursor && row.sender?.sender_type === "user" ? row.sender.id : undefined,
          chat: settings.chat, text,
        };
      });
    },
    async send(settings, chat, text) {
      const url = `${base}/open-apis/im/v1/messages?receive_id_type=chat_id`;
      const response = await request(url, jsonPost({
        receive_id: chat, msg_type: "text", content: JSON.stringify({ text }),
      }, `Bearer ${await access(settings)}`));
      if (response.code !== 0) throw new Error("IM platform rejected the reply");
    },
  };
}

export const botTransports = {
  telegram, discord, slack,
  feishu: feishu("https://open.feishu.cn"),
  lark: feishu("https://open.larksuite.com"),
};

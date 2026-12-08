export function apiApprovalPage(base, runtime, locale) {
  const zh = locale === "zh";
  const labels = zh ? {
    title: "VOS API 操作", refresh: "刷新", approve: "执行", decline: "拒绝",
    empty: "没有待确认的操作。", finished: "VOS 已受理操作。", error: "未能加载或执行操作。",
  } : {
    title: "VOS API operations", refresh: "Refresh", approve: "Run", decline: "Decline",
    empty: "No operations are awaiting confirmation.", finished: "VOS accepted the operation.", error: "Could not load or run the operation.",
  };
  return `<!doctype html><html lang="${zh ? "zh-CN" : "en"}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>${labels.title}</title>
<style>html{color-scheme:light dark;font:16px/1.55 system-ui}body{max-width:52rem;margin:2.5rem auto;padding:0 1.25rem}
pre{white-space:pre-wrap;overflow-wrap:anywhere}article{border-block-start:1px solid;padding-block:1.2rem}button{margin-inline-end:.5rem;font:inherit}</style>
<a href="${base}">OpenChamber</a><h1>${labels.title}</h1><button id="refresh">${labels.refresh}</button>
<p id="status" aria-live="polite"></p><main id="requests"></main>
<script>window.__OPENCHAMBER_VOS_BASE__ = ${JSON.stringify(base)};</script>
<script src="${base}_vos/bridge.js"></script>
<script>
(() => {
  const endpoint = ${JSON.stringify(runtime + "api-requests")};
  const labels = ${JSON.stringify(labels)};
  const list = document.getElementById("requests");
  const status = document.getElementById("status");
  async function load() {
    try {
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error();
      const items = (await response.json()).filter(item => item.state === "pending");
      status.textContent = items.length ? "" : labels.empty;
      list.replaceChildren();
      for (const item of items) {
        const article = document.createElement("article");
        const title = document.createElement("strong");
        title.textContent = item.method + " " + item.path;
        article.append(title);
        if (item.input !== undefined) {
          const body = document.createElement("pre");
          body.textContent = JSON.stringify(item.input, null, 2);
          article.append(body);
        }
        for (const decision of ["approve", "decline"]) {
          const button = document.createElement("button");
          button.textContent = labels[decision];
          button.addEventListener("click", async () => {
            for (const action of article.querySelectorAll("button")) action.disabled = true;
            try {
              const reply = await fetch(endpoint + "/" + item.id + "/" + decision, { method: "POST" });
              if (!reply.ok) throw new Error();
              const outcome = await reply.json();
              await load();
              if (outcome.state === "failed") {
                status.textContent = labels.error + (outcome.upstreamStatus ? " HTTP " + outcome.upstreamStatus : "");
              } else if (outcome.state === "finished") status.textContent = labels.finished;
            } catch { status.textContent = labels.error; }
          });
          article.append(button);
        }
        list.append(article);
      }
    } catch { status.textContent = labels.error; }
  }
  document.getElementById("refresh").addEventListener("click", load);
  openchamberVosReady.then(load, () => { status.textContent = labels.error; });
})();
</script></html>`;
}

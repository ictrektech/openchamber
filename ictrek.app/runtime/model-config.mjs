import { isObject } from "./json-types.mjs";
import { lstat, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";

const base = process.env.OPENCHAMBER_VOS_CAPABILITY_URL;
const key = process.env.OPENCHAMBER_VOS_CAPABILITY;
const directory = join(process.env.XDG_CONFIG_HOME, "opencode");
const destination = join(directory, "opencode.jsonc");
const temp = join(directory, `.vos-config-${randomUUID()}.tmp`);
const { applyEdits, modify, parse } = createRequire("/usr/local/lib/openchamber/packages/web/package.json")("jsonc-parser");
const authorization = `Bearer ${key}`;
const adapters = new Map([
  ["openai-chat-completions", ["v-scheduler", "aisdk:@ai-sdk/openai-compatible"]],
  ["openai-responses", ["v-scheduler-responses", "aisdk:@ai-sdk/openai"]],
  ["anthropic-messages", ["v-scheduler-anthropic", "aisdk:@ai-sdk/anthropic"]],
]);
const mcp = { servers: { "vos-mcphub": {
  type: "remote", url: `${base}/mcphub/mcp`, headers: { Authorization: authorization },
} } };
try {
  await writeFile(join(directory, "opencode.json"), "{}\n", { flag: "wx" });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}

async function readProviders() {
  const providers = Object.create(null);
  const response = await fetch(`${base}/v1/models`, {
    headers: { authorization }, signal: AbortSignal.timeout(5000), redirect: "error",
  });
  if (!response.ok) throw new Error("Catalog unavailable");
  for (const model of (await response.json()).data) {
    const adapter = adapters.get(model.api);
    if (!adapter) continue;
    const [providerId, pkg] = adapter;
    const provider = providers[providerId] ??= {
      name: "V-Scheduler", package: pkg, activation: "enabled", env: ["OPENCHAMBER_VOS_CAPABILITY"],
      settings: { baseURL: `${base}/v1`, apiKey: "{env:OPENCHAMBER_VOS_CAPABILITY}" }, models: Object.create(null),
    };
    provider.models[model.id] = {
      modelID: model.id, name: model.name,
      capabilities: { tools: true, input: model.vision ? ["text", "image"] : ["text"], output: ["text"] },
    };
  }
  return providers;
}
let currentConfig;
async function update(initial = false) {
  let providers;
  try {
    providers = await readProviders();
  } catch {
    if (!initial) return;
    providers = {};
    console.warn("V-Scheduler catalog unavailable; custom providers can still be used.");
  }
  let previous = "{}\n";
  try {
    if (!(await lstat(destination)).isSymbolicLink()) previous = await readFile(destination, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const errors = [];
  const config = parse(previous, errors, { allowTrailingComma: true });
  if (errors.length || !config || !isObject(config) || Array.isArray(config)) {
    throw new Error("Invalid user OpenCode configuration");
  }
  const edits = { formattingOptions: { insertSpaces: true, tabSize: 2 } };
  let next = previous;
  for (const [provider] of adapters.values()) {
    if (providers[provider] || config.providers?.[provider]) {
      next = applyEdits(next, modify(next, ["providers", provider], providers[provider], edits));
    }
  }
  next = applyEdits(next, modify(next, ["mcp", "servers", "vos-mcphub"], mcp.servers["vos-mcphub"], edits));
  const opsPlugin = "/usr/local/lib/openchamber/vos/plugins/vos-diagnostics";
  const plugins = Array.isArray(config.plugins) ? config.plugins : [];
  if (!plugins.includes(opsPlugin)) {
    next = applyEdits(next, modify(next, ["plugins"], [...plugins, opsPlugin], edits));
  }
  if (next === previous && next === currentConfig) return;
  await writeFile(temp, next, { flag: "wx" });
  await rename(temp, destination);
  currentConfig = next;
}
await update(true);
if (process.argv.includes("--watch")) {
  for (;;) {
    await new Promise(resolve => setTimeout(resolve, 30_000));
    await update();
  }
}

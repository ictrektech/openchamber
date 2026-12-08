import { isObject } from "./json-types.mjs";
import { forgeBearer, forgeResponse } from "./forge-services.mjs";
import { randomUUID } from "node:crypto";

const methods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);
const identity = /^\/v1000\/(?:oauth2|user\/(?:login|logout|refresh))(?:\/|$)/;
const credentialPath = /(?:^|\/)(?:[^/]*(?:secret|token|credential|password|api[_-]?key|cookie|private[_-]?key)[^/]*)(?:\/|$)/i;
const proposalLife = 10 * 60_000;
const bodyLimit = 1024 * 1024;
const responseLimit = 8 * 1024 * 1024;
const proposals = new Map();
let catalog;

async function registeredOperations(platform) {
  if (catalog?.expires > Date.now()) return catalog.operations;
  const response = await fetch(`${platform}/v1000/openapi.json`, {
    redirect: "error", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("VOS OpenAPI is unavailable");
  const source = await response.json();
  if (!source?.paths || !isObject(source.paths)) throw new Error("VOS OpenAPI paths are unavailable");
  const operations = new Map();
  for (const [path, item] of Object.entries(source.paths)) {
    if (!path.startsWith("/v1000/") || identity.test(path) || credentialPath.test(path)) continue;
    const matcher = new RegExp(`^${path.split("/").map(part => /^\{[^{}]+\}$/.test(part) ?
      "[^/]+" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("/")}$`);
    for (const [key, operation] of Object.entries(item)) {
      const method = key.toUpperCase();
      if (!methods.has(method) || !operation || !isObject(operation)) continue;
      if (!operations.has(method)) operations.set(method, []);
      operations.get(method).push(matcher);
    }
  }
  catalog = { operations, expires: Date.now() + 300_000 };
  return operations;
}

export async function platformTarget(platform, method, url) {
  const path = url.pathname.slice("/platform".length);
  if (/%(?:25|2e|2f|5c)|[\\]/i.test(path) || credentialPath.test(decodeURIComponent(path))) return;
  if (method === "GET" && path === "/v1000/openapi.json") return new URL(path, platform);
  const operations = await registeredOperations(platform);
  if (!operations.get(method)?.some(pattern => pattern.test(path))) return;
  return new URL(path + url.search, platform);
}

function prune() {
  for (const [id, task] of proposals) if (task.expires <= Date.now()) proposals.delete(id);
}
setInterval(prune, 60_000).unref();

export function apiRequests(account) {
  prune();
  return [...proposals.values()].filter(task => task.account === account).map(task => ({
    id: task.id, method: task.method, path: task.path, input: task.input, state: task.state,
  }));
}

export function apiResult(account, id) {
  prune();
  const task = proposals.get(id);
  if (task?.account !== account) return;
  const { state, status, response } = task;
  return { state, status, response };
}

export async function proposeApiRequest(account, method, target, req, forge) {
  prune();
  if (proposals.size >= 256 || apiRequests(account).length >= 12) return { status: 429, error: "api_request_limit" };
  if (req.headers["content-type"] && !req.headers["content-type"].startsWith("application/json")) {
    return { status: 415, error: "approval_requires_json" };
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > bodyLimit) return { status: 413, error: "request_too_large" };
    chunks.push(chunk);
  }
  let input;
  try {
    if (size > 0) input = JSON.parse(Buffer.concat(chunks));
  } catch {
    return { status: 400, error: "invalid_json" };
  }
  if (forge && !forge.validate(input)) return { status: 400, error: "invalid_forge_operation" };
  const id = randomUUID();
  proposals.set(id, {
    account, id, method, path: target.pathname + target.search, target, input, service: forge?.service,
    state: "pending", expires: Date.now() + proposalLife,
  });
  return { status: 202, id, state: "pending" };
}

export async function readApiResponse(response) {
  const chunks = [];
  let size = 0;
  if (response.body) {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > responseLimit) throw new Error("VOS API response exceeded the limit");
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function decideApiRequest(account, id, approve, token) {
  prune();
  const task = proposals.get(id);
  if (task?.account !== account) return { status: 404, error: "not_found" };
  if (task.state !== "pending") return { status: 409, error: "api_request_not_pending" };
  if (!approve) {
    task.state = "declined";
    return { status: 200, state: task.state };
  }
  task.state = "running";
  try {
    const credential = await forgeBearer(task.service, token);
    if (!credential) {
      task.status = 401;
      task.state = "failed";
      return { status: 200, state: task.state, upstreamStatus: task.status };
    }
    const headers = { authorization: `Bearer ${credential}`, accept: "application/json" };
    const hasBody = task.input !== undefined;
    if (hasBody) headers["content-type"] = "application/json";
    const response = await fetch(task.target, {
      method: task.method, headers, redirect: "error",
      body: hasBody ? JSON.stringify(task.input) : undefined, signal: AbortSignal.timeout(90_000),
    });
    task.status = response.status;
    const text = await readApiResponse(response);
    if (task.service === "garm") {
      if (!response.headers.get("content-type")?.includes("application/json")) {
        throw new Error("GARM returned an unexpected content type");
      }
      task.response = forgeResponse(task.service, JSON.parse(text));
    } else {
      try { task.response = JSON.parse(text); }
      catch { task.response = text; }
    }
    const businessCode = task.response && isObject(task.response) ? task.response.code : undefined;
    task.state = response.ok && (businessCode === undefined || businessCode === 0) ? "finished" : "failed";
  } catch {
    task.state = "failed";
  }
  return { status: 200, state: task.state, upstreamStatus: task.status };
}

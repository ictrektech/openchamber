import { isBoolean, isObject, isString } from "./json-types.mjs";

const gitea = process.env.VOS_GITEA_URL ?? "http://gitea:8080/app/com.ictrek.gitea";
const garm = process.env.VOS_GARM_URL ?? "http://garm:9997/app/com.ictrek.garm";
const segment = "[A-Za-z0-9_][A-Za-z0-9_.-]{0,254}";
const repository = `repos/${segment}/${segment}`;
const file = `(?:${segment}|[.]${segment})`;
const number = "[1-9][0-9]{0,19}";
const uuid = "[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}";
const giteaReads = new RegExp(`^/(?:version|user(?:/repos)?|repos/search|orgs/${segment}/repos|${repository}` +
  `(?:/(?:branches(?:/${file}(?:/${file})*)?|commits(?:/[a-fA-F0-9]{7,64})?|contents(?:/${file})*|releases(?:/${number})?|` +
  `issues(?:/${number}(?:/comments)?)?|pulls(?:/${number}(?:/files|/commits)?)?|` +
  `actions/(?:tasks|workflows(?:/${segment}(?:/runs)?)?|runs/${number}(?:/jobs)?|jobs/${number}(?:/logs)?)))?)$`);
const giteaWrites = new RegExp(`^/${repository}/issues(?:/${number}/comments)?$`);
const giteaIssue = new RegExp(`^/${repository}/issues/${number}$`);
const garmReads = new RegExp(`^/(?:controller-info|jobs|instances(?:/${segment})?|pools(?:/${uuid}(?:/instances)?)?|` +
  `(?:repositories|organizations)(?:/${uuid}(?:/pools|/instances)?)?)$`);
const garmPool = new RegExp(`^/pools/${uuid}$`);

function boundedText(value, length) {
  return isString(value) && value.trim() !== "" && value.length <= length;
}

function issueInput(input, path) {
  if (!input || !isObject(input) || Array.isArray(input)) return false;
  if (path.endsWith("/comments")) return Object.keys(input).length === 1 && boundedText(input.body, 65_536);
  const editing = giteaIssue.test(path);
  const allowed = editing ? ["title", "body", "state"] : ["title", "body"];
  return Object.keys(input).length > 0 && Object.keys(input).every(key => allowed.includes(key)) &&
    (editing && input.title === undefined || boundedText(input.title, 255)) &&
    (input.body === undefined || isString(input.body) && input.body.length <= 65_536) &&
    (input.state === undefined || ["open", "closed"].includes(input.state));
}

export function resolveForge(method, url) {
  const match = /^\/(gitea|garm)\/api\/v1(\/[^?#]*)$/.exec(url.pathname);
  if (!match || [...url.searchParams.keys()].some(key => /^(?:access_token|token|api_key|password)$/i.test(key))) return;
  const [, service, path] = match;
  const read = method === "GET";
  if (service === "gitea") {
    if (!(read && giteaReads.test(path) || method === "POST" && giteaWrites.test(path) ||
          method === "PATCH" && giteaIssue.test(path))) return;
    return { service, read, target: new URL(gitea + "/api/v1" + path + url.search), validate: input => issueInput(input, path) };
  }
  if (!(read && garmReads.test(path) || method === "PUT" && garmPool.test(path))) return;
  return { service, read, target: new URL(garm + "/api/v1" + path + url.search),
    validate: input => Boolean(input && isObject(input) && Object.keys(input).length === 1 && isBoolean(input.enabled)) };
}

export async function forgeBearer(service, vosToken) {
  if (service !== "garm") return vosToken;
  const response = await fetch(garm + "/api/v1/auth/vos", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ access_token: vosToken }), redirect: "error", signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return;
  const { token } = await response.json();
  return isString(token) && token ? token : undefined;
}

export function forgeResponse(service, value) {
  if (service !== "garm") return value;
  if (Array.isArray(value)) return value.map(item => forgeResponse(service, item));
  if (value === null || !isObject(value)) return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([name]) => !/(?:extra_specs|secret|password|token|credential|private_key|authorization)/i.test(name))
    .map(([name, item]) => [name, forgeResponse(service, item)]));
}

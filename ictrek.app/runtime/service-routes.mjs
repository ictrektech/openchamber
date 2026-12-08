// VOS service contracts follow the corresponding v-harness capability routes.
const internal = "http://172.17.0.1:1182";
const services = {
  office: {
    base: process.env.VOS_OFFICE_URL ?? `${internal}/api/com.ictrek.v-office`,
    GET: /^\/api\/v1\/(?:health|me|files(?:\/[^/]+)?|documents\/editor-link)$/,
    PUT: /^\/api\/v1\/files\/[^/]+$/,
    PATCH: /^\/api\/v1\/files\/[^/]+$/,
    DELETE: /^\/api\/v1\/files\/[^/]+$/,
  },
  "v-lens": {
    base: process.env.VOS_LENS_URL ?? `${internal}/app/com.ictrek.v-lens`,
    GET: /^\/api\/(?:health|invoices\/ocr-models)$/,
    POST: /^\/api\/invoices\/extract$/,
  },
  photocraft: {
    base: process.env.VOS_PHOTOCRAFT_URL ?? `${internal}/app/com.ictrek.photocraft/storage`,
    GET: /^\/(?:volumes|index|download|mcp)$/,
    POST: /^\/(?:upload|new_folder|mcp)$/,
    DELETE: /^\/mcp$/,
  },
  "image-studio": {
    base: process.env.VOS_IMAGE_STUDIO_URL ?? "http://image-studio-backend:5000",
    GET: /^\/(?:health|api\/v1\/(?:about|me|models(?:\/[^/]+)?|compute(?:\/placements)?|jobs(?:\/[^/]+)?|outputs\/[^/]+\/[^/]+))$/,
    POST: /^\/api\/v1\/(?:inputs|generate|models\/[^/]+\/(?:pull|stop|sync)|compute\/deployments(?:\/[a-f0-9]{32}\/(?:start|stop|models))?)$/,
    DELETE: /^\/api\/v1\/(?:jobs\/[^/]+|compute\/deployments\/[a-f0-9]{32}(?:\/models\/[\w.@%+-]+)?)$/,
  },
  album: {
    base: process.env.VOS_ALBUM_URL ?? `${internal}/app/com.ictrek.ai-album/api`,
    GET: /^\/(?:health|me|search\/(?:person|explore|cities|places)|albums(?:\/[^/]+)?|assets\/[^/]+(?:\/(?:thumbnail|original))?)$/,
    POST: /^\/(?:search\/(?:smart|metadata)|albums(?:\/[^/]+\/assets)?|assets)$/,
  },
};

export function resolveService(method, url) {
  const match = /^\/([a-z-]+)(\/.*)$/.exec(url.pathname);
  if (!match) return;
  const [, name, path] = match;
  if (!Object.hasOwn(services, name)) return;
  const service = services[name];
  if (!Object.hasOwn(service, method) || !service[method].test(path)) return;
  if (/%(?:2f|5c|2e|25)|[\\]/i.test(path)) return;
  const translated = name === "album" ? ({ "/health": "/server/ping", "/me": "/users/me" })[path] ?? path : path;
  return { name, base: service.base, destination: service.base + translated + url.search, mcp: name === "photocraft" && path === "/mcp" };
}

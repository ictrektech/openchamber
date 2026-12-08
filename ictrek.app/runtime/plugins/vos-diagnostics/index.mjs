import { isString } from "../../json-types.mjs";
const routes = [
  "inventory", "status", "logs", "app-logs", "diagnose", "nodes", "nodes/apps",
  "nodes/diagnose", "backends", "backend-diagnose", "backend-logs", "deployments",
  "issues", "host-containers", "host-logs", "host-diagnose", "proposal",
];

export default {
  id: "vos-diagnostics",
  async setup(context) {
    await context.tool.transform(tools => {
      tools.add({
        name: "vos_diagnostics",
        options: { codemode: false },
        description: "Read VOS diagnostics or propose a repair for browser confirmation. Enable VOS operations access in this OpenChamber conversation first.",
        input: {
          type: "object",
          properties: {
            operation: { type: "string", enum: routes },
            id: { type: "string" },
            ids: { type: "array", items: { type: "string" } },
            action: { type: "string" },
            since: { type: "string" },
            until: { type: "string" },
            after: { type: "string" },
            pattern: { type: "string" },
            context: { type: "number" },
            node: { type: "string" },
          },
          required: ["operation"],
          additionalProperties: false,
        },
        async execute(args, toolContext) {
          const session = toolContext.sessionID;
          if (!routes.includes(args.operation) || !isString(session)) {
            return { content: [{ type: "text", text: "A valid VOS operation and conversation are required." }] };
          }
          const { operation, action, id, ids, ...query } = args;
          if (operation === "app-logs" && id) query.appId = id;
          else if (id) query.id = id;
          const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined));
          const post = operation === "proposal";
          const base = process.env.OPENCHAMBER_VOS_CAPABILITY_URL;
          const response = await fetch(`${base}/vos-ops/${operation}?${params}`, Object.assign({ method: post ? "POST" : "GET", redirect: "error", headers: Object.assign({ authorization: `Bearer ${process.env.OPENCHAMBER_VOS_CAPABILITY}`, "x-openchamber-ops-session": session },
                    post ? { "content-type": "application/json" } : undefined) },
                    post ? { body: JSON.stringify({ action, id, ids }) } : undefined,
                    { signal: AbortSignal.timeout(95_000) }));
          const reply = await response.text();
          const text = response.status === 403
            ? "VOS administrator's confirmation is required. Enable VOS operations in this conversation."
            : reply.slice(0, 49_152);
          return { content: [{ type: "text", text }] };
        },
      });
    });
  },
};

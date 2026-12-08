---
name: vos-platform
description: Use the current VOS account to discover apps, search HybRAG, list V-Office files, use MCPHub, or call VOS service APIs.
---

Run the bundled `vos-call` helper from the current workspace. It authenticates as the current VOS account and prints the upstream response. Use its returned data as task input.

- List application and platform APIs with `vos-call GET /platform/v1000/openapi.json`.
- List this account's V-Office files with `vos-call GET /office/api/v1/files`.
- List HybRAG knowledge bases with `vos-call GET /hybrag/api/v1/knowledge-bases`.
- Search HybRAG with `vos-call POST /hybrag/api/v1/knowledge-search search.json`. Consult the HybRAG API contract for the body before running.
- Use `vos-mcphub` tools from the current OpenCode session. The gateway uses the current VOS identity.
- Query the current V-Scheduler conversation model catalog with `vos-call GET /v1/models`.

When a service is missing or returns an authorization error, tell the user which service or permission is required without printing headers or credentials.

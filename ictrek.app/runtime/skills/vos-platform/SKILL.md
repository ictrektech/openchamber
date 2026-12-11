---
name: vos-platform
description: Use the current VOS account to discover apps, search HybRAG, list V-Office files, use MCPHub, inspect Gitea repositories and CI, manage GARM runner pools, or call VOS service APIs.
---

Run the bundled `vos-call` helper from the current workspace. It authenticates as the current VOS account and prints the upstream response. Use its returned data as task input.

When the prompt contains a shortcut in the form `$vos-platform V-Office:` (or another service name after `$vos-platform`), use that service for the task. Ask what the user wants to do when only the service is specified. Check the installed apps with `vos-call GET /platform/v1000/app/list` when the request concerns app availability.

- List application and platform APIs with `vos-call GET /platform/v1000/openapi.json`.
- List this account's V-Office files with `vos-call GET /office/api/v1/files`.
- For HybRAG knowledge search, load the `hybrag` skill and follow its retrieval and citation steps.
- Use `vos-mcphub` tools from the current OpenCode session. The gateway uses the current VOS identity.
- Query the current V-Scheduler conversation model catalog with `vos-call GET /v1/models`.

For V-Lens, start by listing available OCR models with `vos-call GET /v-lens/api/invoices/ocr-models`. For Image Studio, list the available models with `vos-call GET /image-studio/api/v1/models`. For PhotoCraft, list storage choices with `vos-call GET /photocraft/volumes`. For AI Album, list albums with `vos-call GET /album/albums`. Read the service's API contract for operations beyond these starting points. Ask for explicit confirmation before making a destructive change.

For repository and runner work, start with the authenticated Gitea account and the GARM controller:

- Run `vos-call GET /gitea/api/v1/user` and `vos-call GET '/gitea/api/v1/user/repos?page=1&limit=25'`. Identify the owner and repository from the result before querying branches, commits, contents, issues or pull requests.
- For an Actions failure, read `/gitea/api/v1/repos/OWNER/REPO/actions/tasks`, then read the specific run or job. Download a job log with `vos-call GET /gitea/api/v1/repos/OWNER/REPO/actions/jobs/JOB_ID/logs --output job.log`.
- Read `/garm/api/v1/jobs`, `/garm/api/v1/pools` and `/garm/api/v1/instances` before deciding whether the runner or workflow needs attention. To enable or disable a known pool, submit `vos-call PUT /garm/api/v1/pools/POOL_UUID change.json` with `{"enabled":false}` or `{"enabled":true}`.
- To file or update a Gitea issue or add a comment, submit the corresponding JSON request and ask the user to review it in the in-app VOS API operations page. GARM pool changes use the same approval flow. Use `vos-call GET /platform/requests/REQUEST_ID` to check the outcome, then reread the resource.

When a service is missing or returns an authorization error, tell the user which service or permission is required without printing headers or credentials.

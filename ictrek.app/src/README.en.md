# OpenChamber on VOS

Select **openchamber** in the VOS App Drawer to open the workspace. In **Settings**, the **OpenChamber** group contains **IM bot**. The **VOS** group contains **User and API guide**, **API operations**, and **Diagnostics and repair**. OpenChamber uses your current VOS account and the existing API routes. Select a V-Scheduler model from the chat model menu or open the provider settings to connect a third-party provider with its own credentials and a supported preset.

Your workspace and conversation data live in the app storage selected at installation. Projects can be managed in OpenChamber's project view, and files can be removed from the workspace file browser.

In Workspace, click **Thinking** next to the model name, or click **Thinking** on a highlighted row in the model menu. Select a level to use it for the next message. **Default** uses the model or agent default. The picker shows the levels advertised by the selected model. The workspace selection uses the existing OpenCode model reference (providerID, id and optional variant).

If the workspace shows **Could not initialize workspace.** or `runtime_unavailable`, select **Retry** once. The application waits briefly for a starting connection to the account backend. If the error persists, reopen the app from the VOS App Drawer and report the error if it repeats.

## Panels, notifications, and usage history

In **Settings → General**, set **Panel rail position** to **Bottom** to open panels below the chat. Panels that you moved manually keep their placement. In **Settings → Notifications**, enable **Work looks done** or **Waiting on you** for those agent updates. These controls use the existing app settings.

In the workspace sidebar, open **Stats** and find **History**. Choose a time range, then group by provider, model, or project. The chart groups totals by day or week according to the range. Saved totals survive deletion of the associated session. The history is stored in the current VOS account's app data. Estimated costs shown in the UI are calculated separately from the recorded cost returned by the API.

### Usage history API

Use the current VOS session cookie and the account runtime prefix `/app/com.ictrek.openchamber/runtime/<account>/`. **GET `api/usage-history`** reads saved data. Optional `from` and `to` query values must have the shape `YYYY-MM-DD`, are inclusive in the history time zone, and default to an open bound. Days are ordered by date. There is no pagination. **POST `api/usage-history/sync`** requests a refresh with a same-origin `Origin` and no body. It joins a running sync or reuses a successful sync from the past minute. An individual project failure returns 200 with a non-null error. A later refresh retries that project without losing other projects' totals.

Both return HTTP 200 and JSON with `syncedAt` (last sync time in Unix milliseconds or null), `syncing` (boolean) and `error` (last sync error string or null). GET also returns `timeZone` (string), `projects` and `days` (both empty arrays for a range with no data). A project has string `key` and `path`, nullable string `name`, and string array `opencodeProjectIDs`. Each day has a `date` and `project` key, numeric `sessions`, `subagents`, `prompts`, and `steps`, a `models` array and an `unattributed` object. Model rows have string `providerID` and `modelID`, nullable string `variant`, numeric `steps` and `cost`, and a `tokens` object. The unattributed object has the same `cost` and `tokens` fields for usage outside a model. `cost` is recorded USD, and `tokens` has nonnegative counts for `input`, `output`, `reasoning`, `cacheRead`, and `cacheWrite`.

Errors return an `error` string. Renew the VOS session on 401 (`vos_session_required`). Check the same-origin header on 403 (`invalid_origin_or_content_type`) and the runtime account path on 404 (`not_found`). GET returns 400 (`from and to must be YYYY-MM-DD dates`) for malformed bounds and 500 (`The usage history could not be read`) for a read failure. POST returns 502 (`OpenCode did not answer: <detail>`) on sync failure. Retry after OpenCode is available. A gateway 502 or 503 with `runtime_unavailable` indicates that OpenChamber could not reach the account runtime. Reopen it in VOS and retry. Example query: `api/usage-history?from=2026-12-01&to=2026-12-10`.

## VOS services

Use the vos-platform skill in an OpenCode session to discover VOS APIs and connect installed services. MCPHub tools appear as vos-mcphub. HybRAG and V-Office calls require the respective app and access for the current VOS account. A 401 means the session must be renewed. A 502 means the gateway could not complete the upstream request.

### Call VOS apps from chat

Type `@` in the workspace composer and select **HybRAG knowledge base**, a named service, or **VOS apps**. Type your request after the inserted skill and send it. For example, select HybRAG and ask “Search the Employee Handbook for lodging limits and cite the source.” The assistant searches the named knowledge base if your account can access it. If you leave the name out, it searches available knowledge bases. Check the cited document and excerpt in the reply.

The menu also offers V-Office, MCPHub, V-Scheduler, V-Lens, Image Studio, PhotoCraft, AI Album, Gitea and GARM. Select **VOS apps** to ask which apps are installed or to request an operation supported by the VOS platform API. Access depends on the apps installed on your device and your VOS account permissions. If a service is unavailable, check its installation and your access. If the session expired, reopen OpenChamber from VOS.

These shortcuts insert a skill in the composer. Sending the message uses the existing OpenCode session and VOS capability interfaces described under **Call the VOS platform API**. HybRAG uses the internal calls `vos-call GET /hybrag/api/v1/knowledge-bases` and `vos-call POST /hybrag/api/v1/knowledge-search <body-file>` with the current VOS account. The search sends `query` and the selected `knowledge_base_ids` and uses the returned `data` passages for citations. The shortcut adds no public API. Platform and Gitea/GARM operations that require approval still go through **VOS API operations**.

## Language and IM bot

IM bots keep receiving messages if VOS model authorization expires. For a Scheduler model, the bot tells you to reopen OpenChamber with the original VOS account if the grant was revoked, or to retry if renewal is temporarily unavailable. Keep using the paired chat.

In Settings → Appearance → Language select Follow VOS or a fixed language. The VOS preference is kept for this account in the browser.

In the workspace, open **Settings → OpenChamber → IM bot**. Select the card for Telegram, Feishu, Lark, Discord, Slack, WeChat, WeCom, DingTalk or QQ to open its configuration. Use **Back to platforms** to switch channels. Choose a model provider, then a model from the available chat models for your current VOS account. If the model supports thinking levels, select a level or keep **Default**. Connect third-party providers in Workspace and use **Refresh model list** to load them. For WeChat, scan to link the sender. For other platforms, use the instructions under **Allowed sender ID** to retrieve the correct platform identifier. The bot creates an OpenCode session for each accepted text message. Use a separate bot and a dedicated conversation. Disabling a bot removes its connection credentials.

Telegram uses a token from BotFather and a numeric private-message sender ID. Remove any outgoing webhook before enabling polling. Feishu and Lark use the app ID, app secret, chat ID, and sender open ID. Grant access to message history and sending, and add the bot to the chat. Discord uses its bot token and numeric channel and sender IDs. Grant View Channel, Read Message History, and Send Messages, and enable Message Content where required. Slack uses an xoxb bot token, conversation ID, and member ID. Give the bot the matching history scope and chat:write, and add the bot to the conversation.

For WeChat, generate the login QR code, scan in WeChat, then supply the verification code if prompted. The scanning account becomes the allowed sender. For WeCom, create a long-connection intelligent bot and enter its Bot ID, Secret and allowed user's userid. For DingTalk, enable Stream mode and enter the app Client ID, Client Secret and allowed sender's staff ID. WeCom and DingTalk can use a private chat or a specified dedicated conversation. QQ uses the app ID, app secret and allowed user's open ID, and responds to private messages.

In the linked WeChat private chat, send `/sessions` to list sessions with their numbers, `/switch 2` to continue session 2, or `/new` to start an independent conversation. New WeChat chats and reimbursement sessions appear under **Chats** in OpenChamber. You can also open sessions from **Settings → OpenChamber → IM bot → WeChat → WeChat sessions**. Older sessions are marked as history. Numbered sessions can be switched to from WeChat. Opening a session in OpenChamber lets you view it. The WeChat command controls which session receives later messages. If the WeChat connection expires, scan a new QR code, confirm, and save.

POST runtime/<account>/vos-bot/wechat/qr starts pairing and returns id and image. POST the pairing id beneath the same path to poll, optionally with a JSON code string. The state is pending, code-required, ready or expired. When ready, the response includes sender. Pass the id as pairing when saving the wechat channel. The app stores the resulting credentials for this VOS account. A supplied pairing ID that is invalid or expired returns 400 invalid_bot_settings. Get a new QR code and pair again. Omit pairing to keep a saved binding.

GET runtime/<account>/vos-bot returns enabled (boolean) plus sender, chat, appId, provider, model and variant strings when present. Select the channel with the channel query (telegram, feishu, lark, discord, slack, wechat, wecom, dingtalk, or qq; default telegram). PUT on the same path requires the session cookie, a same-origin Origin and a JSON body of up to 8 KiB. Supply enabled (boolean). When true, sender is a platform-specific sender ID, provider and model are the OpenCode identifiers. The optional variant is the model’s OpenCode variant ID (1–80 ASCII letters, digits, underscores, periods or hyphens). Omit it or send an empty string to use the default. token is the bot token or app secret (empty keeps the saved credential). Supply chat for Feishu, Lark, Discord and Slack. WeCom and DingTalk accept an optional chat. Supply appId for Feishu, Lark, WeCom, DingTalk and QQ. For WeChat, use the pairing workflow to set the account and credential. When false, the gateway removes the saved bot connection. Success returns {"enabled":true} or {"enabled":false}. Invalid fields return 400 invalid_bot_settings. The account path is obtained from the authenticated application page.

The session endpoint accepts an optional refresh_token string from the VOS OAuth2 bridge. It is used to renew the authorization of an enabled bot when the app is closed.

The vos-platform skill also supports the account's V-Lens, Image Studio, PhotoCraft, AI Album, and V-Scheduler audio routes when those services are available. Invoke vos-call GET /platform/v1000/openapi.json to inspect the VOS platform API. Use --upload field=path and --field name=value for multipart uploads or --output path to save a response.

For the WeChat channel, GET runtime/<account>/vos-bot also returns sessionExpired (boolean, true when session expiry is detected) and sessions (an array of IM sessions for the current binding, which can be empty). Each entry has the OpenCode session id (string), a positive integer number used for switching in WeChat, and boolean reimbursement and current flags.

## Expense reimbursement

Type `@` in the workspace composer and select **Reimbursement**. Enter the applicant, department, and expense category (R&D, manufacturing, sales, or administration), then attach invoice PDFs, receipt images, and supporting documents such as itineraries. The workflow detects duplicates and keeps supporting documents separate from billed invoice rows. Say “All files sent”, check the recognized fields, totals, and expense subjects, then choose or send “Confirm export”. Download the Excel workbook and the ZIP containing the originals. Approval and signature fields remain blank. Reports, materials, and exports are stored in the project’s `reimbursements/` directory.

After linking a bot in **Settings → OpenChamber → IM bots → WeChat**, send `/报销` or `/reimburse` in the linked private chat. The command may include the applicant and other report details. Send attachments and corrections in the same chat, then send “All files sent” and review the preview before sending “Confirm export”. The bot sends eligible exports as WeChat file cards. WeChat accepts up to 10 MiB per file. Download larger exports from the matching reimbursement session’s Files panel. Use `/cancel-reimbursement` to leave reimbursement mode and keep the saved materials.

Choose V-Lens, V-Scheduler OCR, or model-based recognition in your account. Check incomplete results against the originals. The workspace and WeChat use existing session and IM interfaces. Reimbursement has no separate public HTTP endpoint.

Review the policy notices for expense subjects and limits before confirming. Lodging, travel meals, overtime transportation and overtime meals use the confirmed number of person-days or meals. Split bills for the same period can be checked together. The workflow flags amounts requiring review and preserves the actual amounts. V-Office can preview workbook totals, settlement and subject summaries. Spare worksheet tabs are hidden.

Keep the current report ID throughout the conversation. After sending “All files sent,” check the preview and send “Confirm export” as a separate message. Review again after changing the amount, subject or source files. The same 20-digit electronic invoice is accepted only once across registered projects, including when its image or PDF changes. Ask the assistant to list the current account’s reimbursement ledger. To include an older project, open it and run reimbursement `status` once. If a WeChat file exceeds 10 MiB, open the app with the original VOS account and download it from the conversation or project files.

`preview --app <ID>` validates the report and returns `app`, `review` and a `receipt` with `totals` and `warnings`. After confirmation, run `fill --app <ID> --review <review> [--package]`. A missing report ID returns `app-required`. A missing or stale preview returns `review-required`. If the PDF page count cannot be read, the command returns `pdf-page-count-unavailable`. Verify the count and run `update --app <ID> --header pages=<total>`. The `ledger` command returns `items` with report ID, project path, state, update time and export records for registered projects under the current VOS account. An unreadable ledger returns `ledger-unavailable`. The existing browser HTTP and WebSocket contracts remain compatible.

## Voice input

Open **Settings → Voice**, enable dictation, and choose **V-Scheduler ASR**. The list shows transcription models available to your current VOS account. **Automatic model** uses the first available model. Choose a model to pin it, or choose **Use configured provider** to use your local or custom transcription settings. Click the microphone beside the composer to dictate. If a selected model is unavailable, reopen Voice settings and select another model. A browser microphone grant is required.

GET `runtime/<account>/api/dictation/status?provider=v-scheduler` uses the VOS session cookie and returns `{"provider":"v-scheduler","available":true,"models":[{"id":"provider/model","name":"Model"}]}`. An empty catalog returns `available: false` and an empty array. A failed discovery returns HTTP 500 with an `error` string. WebSocket `runtime/<account>/api/dictation/ws` uses the same cookie and same-origin Origin. In the existing `start.options` set `provider: "v-scheduler"`, optionally `schedulerModel` to a catalog ID and `language` to a language code. Omitting the model selects the first catalog entry. The existing `final` frame contains transcription text. An unknown or missing available model returns `stt_not_configured`; a service failure during discovery returns `stt_unavailable`. The gateway uses the active account to query Scheduler and transcribe the recording. No API key is required in the browser.

## VOS session API

The following paths are relative to /app/com.ictrek.openchamber/.

GET _vos/health returns HTTP 200 with {"status":"ok"} when the gateway is running. No session is required.

POST _vos/session accepts application/json with a required access_token string from the VOS iframe OAuth2 bridge. The optional numeric expires_in is in seconds, defaults to 900, and is clamped to 1–900. A same-origin Origin is required. A successful response contains same (boolean, whether the browser already had a session for the same subject) and expires_in (number). The browser receives a scoped HttpOnly session cookie.

DELETE _vos/session ends the session and closes its connections. Send the same-origin Origin and the session cookie. It returns 204 even when the session was already gone.

The JSON error field can be invalid_json, access_token_required, invalid_origin_or_content_type, request_too_large, vos_authentication_failed, vos_session_required, runtime_unavailable, or not_found. Invalid JSON or token input returns 400, rejected or expired authorization returns 401, an invalid origin or content type returns 403, input over 16 KiB returns 413, an unavailable upstream returns 502, and a startup or VOS outage returns 503. Reopen the app from VOS to renew the session.

GET _vos/help?lang=en or ?lang=zh-CN opens this guide in the application.

## VOS diagnostics and repair

In the workspace, open **Settings → VOS → Diagnostics and repair**. A system administrator can authorize diagnostics and inspect installed apps, application containers, logs, compute nodes, backends and inference deployments. Before restarting, stopping or removing a target, check its full ID in the preview and confirm. A diagnostics grant lasts 15 minutes and an operation preview lasts 60 seconds.

In an existing OpenChamber conversation, a VOS system administrator can open the permission menu beside the composer (the shield icon), select **VOS operations** and confirm. Ask the vos_diagnostics tool to inspect a target or propose a repair. Uncheck **VOS operations** to revoke the grant early. The host-mode API contract stays the same. The session grant lasts 30 minutes. Signing out, turning off VOS operations, or losing the role revokes access. A repair proposal requires confirmation in that conversation.

The browser API lives at runtime/<account>/vos-ops/. Send the session cookie and X-VH-Ops: 1. POST authorize returns a grant and expiresIn. Send the grant in X-VH-Ops-Grant for subsequent panel operations. GET inventory returns apps, containers, published ports and unreferenced images. GET status, logs, app-logs and diagnose accept id or appId as applicable. POST preview accepts action and id. POST execute accepts confirmation and targetId. POST close revokes the grant. The operations use the corresponding v-harness request and result contracts.

| Method and route | Inputs and result |
| --- | --- |
| GET nodes, issues, inventory | No query fields. Returns the node catalog and freshness, detected issues, or local apps, containers, published ports and image cleanup candidates. |
| GET nodes/apps, nodes/diagnose | Optional `node`, default `local`. Returns installed app versions and state, or the node's inventory and diagnosis. |
| GET backends, deployments | Backends accepts an optional `node` filter. Returns `source`, `available`, nullable `error`, `total`, `truncated` and the corresponding records. Backends also echoes `node`. An unavailable register returns `available: false`. |
| GET status, diagnose, backend-diagnose | Required `id` is the app ID, full container ID, or backend ID respectively. Returns app version and workflow status, container state and recent error groups, or backend status and local runtime facts. |
| GET logs, app-logs, backend-logs | Required `id` for a full container or backend ID, or `appId` for app logs. Returns `text`, `truncated`, `scanned`, `returned` and nullable timestamps `first`, `last`, `next`. App logs merge and label all stack members and return their names in `containers`. |
| POST preview, execute | JSON preview `{"action":"restart","id":"com.example.app"}` returns `action`, `targetId`, `target`, `confirmation` and `expiresIn`. Execute takes the returned `confirmation` and exact `targetId`. A successful response reports acceptance and may return a `taskId`. Refresh the inventory or check app status to verify the result. |
| GET or POST host-mode | Requires `sessionId` from the current conversation. POST accepts a JSON boolean `enabled`. Returns `available` and `enabled`. |
| GET proposal, POST confirm-proposal | Requires the existing conversation's `sessionId`. The pending `proposal` is null or includes the target and confirmation. Send `confirmation`, boolean `approved`, and, when approving, either the exact `targetId` or exact ordered `targetIds`. Decline returns `{"cancelled":true}`. Proposals expire after 120 seconds. |

Log filters are optional. `since` and `until` accept RFC 3339 or a relative duration with an `ms`, `s`, `m`, `h`, or `d` suffix. Use `after` with the previous UTC `next` cursor to request newer records. `after` and `since` are mutually exclusive. `pattern` is a case-insensitive regular expression up to 200 characters. `context` is 0–50 adjacent records, default 0. A scan returns at most 300 records.

Panel actions are `restart`, `stop-container`, `remove-container`, `remove-image`, `backend-start`, `backend-stop`, `deployment-start`, `deployment-stop`, `node-rescan`, `node-drain`, `node-undrain`, and `node-revoke`. Conversation mode also supports `host-start`, `host-stop`, `host-restart`, and `host-remove` for eligible local containers.

Errors return `error` and may include `detail`. For HTTP 400, correct the target, JSON, log filter or confirmation target. HTTP 401 requires signing in through VOS and HTTP 403 requires the administrator role and active authorization. HTTP 404 indicates a missing or nonlocal resource. For 409 `confirmation-unavailable`, `confirmation-pending`, `target-changed`, or `image-delete-conflict`, check the current inventory and review the proposed operation again. HTTP 429 means the grant or proposal limit has been reached. HTTP 502 means Docker, VOS, V-Scheduler or ModelInfer could not complete the request. Read operations use JSON over HTTPS or the scheme of the VOS portal and do not stream.

## Call the VOS platform API

Run vos-call GET /platform/v1000/openapi.json to inspect the installed VOS API. Prefix a /v1000 path from OpenAPI with /platform. GET and HEAD use the current account directly. Writes with JSON return HTTP 202 and an id. Open **Settings → VOS → API operations**, review the request method, target and parameters, then run or decline the request. Use vos-call GET /platform/requests/<id> to read the result.

A request can be pending, running, declined, finished or failed. A finished result includes the upstream HTTP status and the response as JSON or text. Requests expire after 10 minutes. The JSON request limit is 1 MiB and the result limit is 8 MiB. Use the corresponding app's upload and download routes to work with files.

## Use Gitea and GARM

Install the corresponding VOS app on the same device. In OpenChamber, ask for a repository overview, a failed Actions job, or a runner pool status. The bundled `vos-platform` skill uses the current VOS identity. Gitea applies the account's repository permissions. GARM exchanges that account's VOS token and applies its own roles. The gateway holds both credentials and renews the GARM authorization on each call.

- Gitea examples: `vos-call GET /gitea/api/v1/user`, `vos-call GET '/gitea/api/v1/user/repos?page=1&limit=25'`.
- GARM examples: `vos-call GET /garm/api/v1/jobs`, `vos-call GET /garm/api/v1/pools`.
- Issue or runner changes return HTTP 202 with `id` and `state: pending`. Open **Settings → VOS → API operations**, verify the method, target and JSON, then run or decline. Read the result with `vos-call GET /platform/requests/REQUEST_ID`.

| Method and path after /gitea/api/v1 | Request and response |
| --- | --- |
| GET /version, /user, /user/repos, /repos/search, /orgs/ORG/repos | Reads the server version, current user, visible repositories or repository search. List and search query fields are passed to Gitea, such as `page`, `limit` and `q`. |
| GET /repos/OWNER/REPO | Reads repository metadata. Append `/branches`, `/commits`, `/contents/PATH`, `/releases`, `/issues` or `/pulls` for the corresponding collection. Individual branches, commits, releases, issues and PRs can be selected by name, SHA or number as applicable. For a branch like `feature/work`, keep the slash in the path. Issues expose `/comments`; PRs expose `/files` and `/commits`. |
| GET /repos/OWNER/REPO/actions/... | Reads `tasks`, `workflows`, `workflows/WORKFLOW_ID/runs`, `runs/RUN_ID`, `runs/RUN_ID/jobs`, `jobs/JOB_ID` or `jobs/JOB_ID/logs`. Save binary logs with `--output`. |
| POST /repos/OWNER/REPO/issues | JSON requires a nonblank `title` up to 255 characters. Optional `body` allows up to 65,536 characters. |
| PATCH /repos/OWNER/REPO/issues/NUMBER | JSON requires at least one of `title`, `body`, `state`. The limits above apply. `state` accepts `open` or `closed`. |
| POST /repos/OWNER/REPO/issues/NUMBER/comments | JSON requires nonblank `body` up to 65,536 characters. Use the issue number for comments on a pull request conversation. |

| Method and path after /garm/api/v1 | Request and response |
| --- | --- |
| GET /controller-info, /jobs | Reads GARM controller information or jobs. |
| GET /pools, /pools/POOL_UUID, /pools/POOL_UUID/instances | Reads runner pools or lists instances of a pool. |
| GET /instances, /instances/INSTANCE_NAME | Reads runner instances and their state. |
| GET /repositories, /organizations | Reads registered repositories or organizations. Append a UUID, then optionally `/pools` or `/instances` for associated resources. |
| PUT /pools/POOL_UUID | JSON requires exactly one boolean field `enabled`. Use `{"enabled":false}` to pause a pool or `{"enabled":true}` to enable it. Refresh the pool after the approval completes. |

Read requests return upstream status and data. GARM replies use JSON, omit credential and provider-extra-specification fields, and are limited to 8 MiB. A non-JSON reply is reported as `garm_invalid_response`. HTTP 400 `invalid_forge_operation` indicates invalid write fields, HTTP 401 indicates missing identity, HTTP 403 means the account lacks permission, HTTP 404 indicates a missing resource or an unsupported route, and HTTP 502 indicates an unavailable service. Approval uses the request states and limits in **Call the VOS platform API**.

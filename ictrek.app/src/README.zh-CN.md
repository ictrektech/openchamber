# OpenChamber on VOS

在 VOS 应用抽屉点击「openchamber」进入工作区。打开工作区的「设置」，在「OpenChamber」分组打开「IM 机器人」，在「VOS」分组打开「使用与 API」「API 操作」或「诊断与修复」。应用使用当前 VOS 账户，各页面使用原有 API。可在对话的模型菜单选择 V-Scheduler 模型，也可在供应商设置里按预设添加第三方供应商及其凭据。

工作区和会话数据保存在应用安装时选定的存储位置。通过项目页面管理项目，通过工作区文件浏览器清理文件。

在工作区点击模型旁的「思考」，也可打开模型列表后点击对应模型行的「思考」。选定档位后，下一条消息使用该档位。「默认」使用模型或智能体的默认设置。档位由所选模型提供。工作区沿用 OpenCode 的模型引用（providerID、id 和可选的 variant）。

如果工作区显示「无法初始化工作区」或 `runtime_unavailable`，可点一次「重试」。应用会短暂等待账户后端连接就绪。如果错误持续，请从 VOS 应用抽屉重新打开应用，若仍出现，请反馈错误。

## 面板、通知和用量历史

在「设置 → 通用」将「面板侧栏位置」设为「底部」，可在对话下方打开面板。手动移动过的面板保留原位置。在「设置 → 通知」启用「工作似乎已完成」或「智能体正在等你」，接收相应的智能体通知。这些选项沿用应用设置接口。

在工作区侧栏打开「统计」，查看「历史」。选择时间范围，再按提供商、模型或项目分组。图表会根据时间范围按天或按周汇总。删除会话后，已保存的统计仍会保留在当前 VOS 账户的应用存储中。界面的估算费用独立于 API 返回的已记录费用。

### 用量历史 API

使用当前 VOS 会话 Cookie 和账户运行时前缀 `/app/com.ictrek.openchamber/runtime/<account>/`。**GET `api/usage-history`** 读取已保存的统计。可选查询参数 `from` 和 `to` 均为 `YYYY-MM-DD` 格式的字符串，按历史记录时区匹配，包含边界日期，省略时不设对应边界。结果按日期排序，无分页。**POST `api/usage-history/sync`** 请求刷新，带同源 `Origin`，无需请求体。已有刷新时等待同一次刷新，一分钟内已成功时复用结果。单个项目刷新失败时返回 200，`error` 为非空字符串。下一次刷新会重试该项目，其他项目的统计会保留。

两个接口成功时返回 HTTP 200 和 JSON，包含 `syncedAt`（最近一次同步的 Unix 毫秒时间戳或 null）、`syncing`（布尔值）和 `error`（最近一次同步错误的字符串或 null）。GET 还返回字符串 `timeZone` 以及 `projects` 和 `days` 数组，无数据时返回空数组。项目包含字符串 `key`、`path`，可为 null 的字符串 `name`，及字符串数组 `opencodeProjectIDs`。每日数据包含 `date` 日期和 `project` 项目键、数值 `sessions`、`subagents`、`prompts`、`steps`，以及 `models` 数组和 `unattributed` 对象。模型条目包含字符串 `providerID`、`modelID`，可为 null 的字符串 `variant`，数值 `steps`、`cost` 及 `tokens` 对象。`unattributed` 包含同样的 `cost` 和 `tokens` 字段，表示未归入模型的用量。`cost` 为已记录的美元费用。`tokens` 的 `input`、`output`、`reasoning`、`cacheRead`、`cacheWrite` 均为非负用量。

错误响应包含字符串 `error`。401（`vos_session_required`）时更新 VOS 会话，403（`invalid_origin_or_content_type`）时检查同源请求头，404（`not_found`）时检查账户运行时路径。GET 对格式错误的日期边界返回 400（`from and to must be YYYY-MM-DD dates`），读取失败返回 500（`The usage history could not be read`）。POST 同步失败返回 502（`OpenCode did not answer: <detail>`），可待 OpenCode 恢复后重试。网关返回 502 或 503 且错误为 `runtime_unavailable` 时，表示账户运行时不可用，请从 VOS 重新打开应用后重试。查询示例为 `api/usage-history?from=2026-12-01&to=2026-12-10`。

## VOS 服务

在 OpenCode 会话中使用 vos-platform 技能查询 VOS API 或连接已安装的服务。MCPHub 工具显示为 vos-mcphub。调用 HybRAG 和 V-Office 需要安装相应应用，并为当前 VOS 账户授予访问权限。401 表示需要更新会话，502 表示网关未能完成上游请求。

### 在聊天中调用 VOS 应用

在工作区输入框输入 `@`，选择 **HybRAG 知识库**、具体服务或 **VOS 应用**。在插入的技能后面写明需求，再发送消息。例如，选中 HybRAG 后输入「在员工手册中查询差旅住宿标准，并注明来源」。点名知识库时，助手会在当前账户有权访问的指定库内查找。省略库名时，助手会检索可用知识库。可在回复中核对引用的文档和片段。

菜单还提供 V-Office、MCPHub、V-Scheduler、V-Lens、Image Studio、PhotoCraft、AI 相册、Gitea 和 GARM。选择 **VOS 应用**可查询已安装的应用，或请求 VOS 平台 API 支持的操作。可用功能取决于本机安装的应用和当前 VOS 账户的权限。服务不可用时请检查安装及访问权限。会话过期时，从 VOS 重新打开 OpenChamber。

快捷入口会将技能插入输入框。发送后通过现有的 OpenCode 会话和「调用 VOS 平台 API」一节所述的 VOS 能力接口执行。HybRAG 按当前 VOS 账户权限执行内部调用 `vos-call GET /hybrag/api/v1/knowledge-bases` 和 `vos-call POST /hybrag/api/v1/knowledge-search <body-file>`，用 `query` 和选定的 `knowledge_base_ids` 检索，并引用 `data` 中的片段。此入口不新增公开 API。需要审批的平台及 Gitea、GARM 操作仍通过 **VOS API 操作**审核。

## 语言和 IM 机器人

IM 机器人在 VOS 模型授权失效时仍可收取消息，并会提示用原 VOS 账号重新打开 OpenChamber。续期暂时失败时，会提示稍后重试。已绑定的渠道可继续使用。

在「设置 → 外观 → 语言」选择「跟随 VOS」或固定语言。语言偏好按账户保存在当前浏览器中。

在工作区打开「设置 → OpenChamber → IM 机器人」。点击 Telegram、飞书、Lark、Discord、Slack、微信、企业微信、钉钉或 QQ 的平台卡片打开配置。切换平台时点击「返回平台」。从下拉列表选择当前 VOS 账户可用的对话模型供应商和模型。有思考档位的模型可以选择「思考级别」，也可保留「默认」。在工作区连接第三方供应商后，点击「刷新模型列表」。微信扫码后自动绑定允许的发送者。其他平台请按「允许的发送者 ID」下方提示取得对应平台 ID。微信在选中的会话内继续聊天，其他机器人会为每条接收的文本创建 OpenCode 会话。请使用专用机器人和会话。关闭机器人会清除该平台的连接凭据。

Telegram 填写 BotFather 令牌和私聊发送者的数字 ID，启用前关闭已有的 webhook。飞书和 Lark 填写应用 ID、应用密钥、会话 ID 和发送者 open ID，为应用授予读取会话消息和发送消息的权限，再将机器人加入会话。Discord 填写机器人令牌、频道和发送者的数字 ID，允许查看频道、读取历史和发送消息，按需开启 Message Content。Slack 填写 xoxb 机器人令牌、会话 ID 和成员 ID，授予对应历史读取权限和 chat:write，再将机器人加入会话。

微信通过二维码登录，并按页面提示提交验证码。扫码账户成为允许的发送者。企业微信使用长连接智能机器人，填写 Bot ID、Secret 和允许发消息的 userid。钉钉使用 Stream 模式，填写 Client ID、Client Secret 和发送者 staff ID。企业微信和钉钉可使用私聊或指定专用会话。QQ 填写应用 ID、应用密钥和允许的用户 open ID，支持私聊文本。

在微信机器人私聊发 `/会话` 查看当前绑定下的会话和编号，发 `/切换 2` 继续第 2 个会话，或发 `/新会话` 开始独立聊天。新建的微信聊天和报销会话出现在工作区左栏「聊天」。也可以从「设置 → OpenChamber → IM 机器人 → 微信」的「微信会话」打开当前绑定的会话。旧版会话也会在这里标为「历史」，有编号的会话可从微信切换。切换会话只改变此后微信消息的去向，应用中打开会话供查看。微信连接失效时，重新扫码确认并保存。

POST runtime/<account>/vos-bot/wechat/qr 发起微信配对并返回 id 和 image。向同一路径追加配对 id 并发送 POST 可轮询状态，可选 JSON 字符串 code 传验证码。state 可为 pending、code-required、ready 或 expired。ready 时返回 sender。保存 wechat 渠道时通过 pairing 传配对 id，应用将凭据保存在当前 VOS 账户下。传入无效或过期的 pairing 会返回 400 invalid_bot_settings，请重新获取二维码并配对。省略 pairing 可沿用已保存的绑定。

GET runtime/<account>/vos-bot 返回布尔值 enabled，还会返回已配置的 sender、chat、appId、provider、model 和 variant（均为字符串）。查询参数 channel 可为 telegram、feishu、lark、discord、slack、wechat、wecom、dingtalk 或 qq，默认 telegram。PUT 使用相同路径，须携带同源 Origin、会话 Cookie 和不超过 8 KiB 的 JSON 请求体。enabled 为布尔值，启用时，sender 填对应平台的发送者 ID，provider 和 model 填 OpenCode 标识。variant 可选，填写模型的 OpenCode 档位 ID（1–80 个 ASCII 字母、数字、下划线、点或连字符）。省略或传空字符串使用默认档位。token 填机器人令牌或应用密钥（留空沿用已保存凭据）。飞书、Lark、Discord、Slack 需要 chat，企业微信和钉钉可选填 chat。飞书、Lark、企业微信、钉钉及 QQ 需要 appId。微信用扫码绑定设置账户和凭据。禁用时清除机器人连接。成功返回 {"enabled":true} 或 {"enabled":false}，字段无效返回 400 invalid_bot_settings。账户路径可从认证后的应用页面获取。微信渠道还返回 sessionExpired（布尔值，已检测到会话失效时为 true）和 sessions（当前绑定的会话数组，可为空）。数组元素的 id 是 OpenCode 会话 ID，number 是微信切换用的正整数编号，reimbursement 和 current 是布尔值，分别表示报销会话和当前选中。

会话接口接受来自 VOS OAuth2 桥接的可选字符串 refresh_token。启用的机器人可在关闭应用界面后用它刷新授权。

vos-platform 技能还可按当前账户权限使用 V-Lens、Image Studio、PhotoCraft、AI 相册和 V-Scheduler 音频接口。用 vos-call GET /platform/v1000/openapi.json 查看 VOS 平台 API。multipart 上传使用 --upload field=path 和 --field name=value，保存响应使用 --output path。

## 费用报销

在工作区对话框输入 `@` 并选「报销」，填写报销人、部门、费用类别（研发、生产制造、销售或管理），再上传发票 PDF、票据图片和行程单等附件。报销流程会去重并将佐证材料与计入金额的发票分开。发完票据后说「发完了」，核对识别结果、金额和费用科目，补齐缺项，再选择或发送「确认出单」。下载生成的 Excel 报销单和含原件 ZIP。表格的签字和审批栏留空。项目中的 `reimbursements/` 存放申请、附件和导出结果。

在「设置 → OpenChamber → IM 机器人 → 微信」完成绑定后，在对应微信私聊发送 `/报销`，也可同条消息附上报销信息。随后分批发送附件、补填字段、发送「发完了」，核对预览后发送「确认出单」。机器人在同一会话处理这笔申请，并把可发送的结果以文件卡片回复。微信单文件上限为 10 MiB，超限的结果从应用中对应报销会话的文件面板下载。发送 `/取消报销` 可退出报销模式，已保存的材料可在项目中查看。

可按账户启用 V-Lens、V-Scheduler OCR 或对话模型识别。识别不完整时需以票据原件核对并补齐。微信和网页入口复用 OpenCode 会话与现有 IM 接口，报销没有独立的公开 HTTP API。

核对预览时可查看报销制度节选配置给出的限额和科目提示。出差住宿、异地工作餐、加班交通与加班工作餐按已确认的人次或天数计算。拆分的同一笔费用合并核算。超标时提示核对审批要求，保留原金额。Excel 的合计、结算和科目汇总可直接在 V-Office 预览，备用工作表默认隐藏。

会话应始终使用当前报销编号。发送「发完了」后核对预览，再单独发「确认出单」。更正金额、科目或原件后先重新核对。已登记项目中的同一 20 位数电票即使更换图片或 PDF，也只登记一次。可让助手查看当前账户的报销台账。旧项目打开后运行一次报销 `status` 即可纳入台账。微信文件超过 10 MiB 时，使用原 VOS 账户打开应用并从会话或项目文件下载。

`preview --app <ID>` 校验本单并返回 `app`、`review` 和含 `totals`、`warnings` 的 `receipt`。确认后调用 `fill --app <ID> --review <review> [--package]`。未指定申请 ID 返回 `app-required`，预览校验值缺失或已变化返回 `review-required`。无法读取 PDF 页数时返回 `pdf-page-count-unavailable`，核对后用 `update --app <ID> --header pages=<总页数>` 填写。 `ledger` 返回 `items`，含申请 ID、项目路径、状态、更新时间和导出记录，限当前 VOS 账户已登记项目。台账无法读取时返回 `ledger-unavailable`。既有浏览器 HTTP 和 WebSocket 契约保持兼容。

## 语音输入

在「设置 → 语音」开启语音输入，使用「V-Scheduler ASR」。列表显示当前 VOS 账户可用的语音识别模型。「自动选择模型」使用列表中第一个可用模型。可指定一个模型，也可选「使用已配置的供应商」继续使用本地或自定义转写服务。点击输入框旁的麦克风开始录音。已选模型不可用时，请重新打开语音设置并更换模型。浏览器需要授予麦克风权限。

GET `runtime/<account>/api/dictation/status?provider=v-scheduler` 使用 VOS 会话 Cookie，返回 `{"provider":"v-scheduler","available":true,"models":[{"id":"provider/model","name":"Model"}]}`。空列表返回 `available: false` 和空数组。发现失败返回 HTTP 500 及 `error` 字符串。WebSocket `runtime/<account>/api/dictation/ws` 使用同一 Cookie 和同源 Origin。已有的 `start.options` 支持 `provider: "v-scheduler"`、可选的 `schedulerModel`（列表中的 ID）和 `language`（语言代码）。省略模型时选择列表首项。已有的 `final` 消息包含转写文本。模型无效或无可用模型时返回 `stt_not_configured`，发现失败时返回 `stt_unavailable`。网关使用当前账户查询模型并转写，浏览器无需填 API Key。

## VOS 会话 API

以下路径相对于 /app/com.ictrek.openchamber/。

GET _vos/health 无需会话，网关运行时返回 HTTP 200 和 {"status":"ok"}。

POST _vos/session 接收 application/json。必填字符串 access_token 由 VOS iframe OAuth2 桥接获取。可选数字 expires_in 以秒为单位，默认 900，限制在 1–900。请求须携带同源 Origin。成功时返回 same（布尔值，表示浏览器是否已有相同主体的会话）和 expires_in（数字），并设置限定应用路径的 HttpOnly 会话 Cookie。

DELETE _vos/session 结束会话并关闭连接。请求须携带同源 Origin 和会话 Cookie。会话已结束时仍返回 204。

JSON 错误字段 error 的可能值为 invalid_json、access_token_required、invalid_origin_or_content_type、request_too_large、vos_authentication_failed、vos_session_required、runtime_unavailable 或 not_found。JSON 或令牌输入无效返回 400，认证被拒绝或会话过期返回 401，Origin 或内容类型无效返回 403，请求体超过 16 KiB 返回 413，上游不可用返回 502，启动或 VOS 服务异常返回 503。从 VOS 重新打开应用可刷新会话。

GET _vos/help?lang=zh-CN 或 ?lang=en 在应用内打开本文档。

## VOS 诊断与修复

在工作区打开「设置 → VOS → 诊断与修复」，系统管理员点击「授权诊断」。可查看已安装应用、应用容器和日志，诊断设备、后端和推理部署。执行重启、停止或清理前，核对预览中的完整目标 ID，再点击确认。授权有效期为 15 分钟，操作预览有效期为 60 秒。

在已创建的 OpenChamber 会话中，VOS 系统管理员可点击输入框旁的盾牌，选择「VOS 运维」并确认。随后可让 vos_diagnostics 工具查询状态、日志或提出修复。取消勾选可提前收回授权。host-mode 接口契约保持一致。会话授权有效期为 30 分钟，退出登录、关闭授权或角色被撤销后失效。修复提议需在当前对话中核对并确认。

浏览器 API 位于 runtime/<account>/vos-ops/。带会话 Cookie 和 X-VH-Ops: 1。POST authorize 获取 grant 和 expiresIn，其余运维面板请求通过 X-VH-Ops-Grant 发送 grant。GET inventory 查询应用、容器、发布端口和未引用镜像。GET status、logs、app-logs、diagnose 查询状态或诊断，分别使用 id 或 appId 查询参数。POST preview 接收 action 和 id，POST execute 接收 confirmation 和 targetId。POST close 撤销授权。具体对象和请求参数沿用同版本 v-harness 运维协议。

| 方法和路由 | 参数和结果 |
| --- | --- |
| GET nodes、issues、inventory | 无查询参数。分别返回节点和数据时效、已发现的问题，或本机应用、容器、发布端口和可清理的镜像。 |
| GET nodes/apps、nodes/diagnose | 可选 `node`，默认 `local`。返回节点上的应用版本和状态，或节点诊断结果。 |
| GET backends、deployments | backends 可使用 `node` 筛选。返回 `source`、`available`、可空的 `error`、`total`、`truncated` 和对应列表。backends 同时返回 `node`。上游不可用时 `available` 为 false。 |
| GET status、diagnose、backend-diagnose | 必填 `id` 分别为应用 ID、完整容器 ID、后端 ID。返回应用版本和任务状态、容器状态和近期错误分组，或后端状态和本机运行信息。 |
| GET logs、app-logs、backend-logs | 容器和后端使用必填 `id`，应用使用必填 `appId`。返回 `text`、`truncated`、`scanned`、`returned` 和可空时间戳 `first`、`last`、`next`。应用日志汇集并标注各容器，`containers` 返回容器名。 |
| POST preview、execute | 预览 JSON 示例 `{"action":"restart","id":"com.example.app"}`。返回 `action`、`targetId`、`target`、`confirmation`、`expiresIn`。执行提交返回的 `confirmation` 和完整 `targetId`。成功响应表示操作已受理，可能返回 `taskId`。刷新清单或查询状态确认结果。 |
| GET 或 POST host-mode | 必须提供当前对话的 `sessionId`。POST 接收 JSON 布尔值 `enabled`。返回 `available` 和 `enabled`。 |
| GET proposal、POST confirm-proposal | 必须提供已有对话的 `sessionId`。待确认的 `proposal` 包含目标和确认凭证，无提议时为 null。提交 `confirmation` 和布尔值 `approved`。同意时提供完整 `targetId` 或按预览顺序提供 `targetIds`。取消返回 `{"cancelled":true}`。提议有效期 120 秒。 |

日志筛选参数均可省略。`since`、`until` 接收 RFC 3339 或带 `ms`、`s`、`m`、`h`、`d` 后缀的时长。使用上次返回的 UTC `next` 作为 `after` 可查询更新记录。`after` 与 `since` 互斥。`pattern` 是最多 200 字符、忽略大小写的正则。`context` 为 0–50 条上下文，默认 0。每次最多返回 300 条记录。

面板操作值为 `restart`、`stop-container`、`remove-container`、`remove-image`、`backend-start`、`backend-stop`、`deployment-start`、`deployment-stop`、`node-rescan`、`node-drain`、`node-undrain`、`node-revoke`。聊天中的运维授权还可对符合条件的本机容器使用 `host-start`、`host-stop`、`host-restart`、`host-remove`。

错误响应包含 `error`，可能包含 `detail`。HTTP 400 时检查目标、JSON、日志筛选或确认目标。HTTP 401 时重新从 VOS 登录。HTTP 403 时检查管理员角色和授权。HTTP 404 表示目标不存在或位于其他节点。HTTP 409 的 `confirmation-unavailable`、`confirmation-pending`、`target-changed`、`image-delete-conflict` 表示需要核对清单和当前提议。HTTP 429 表示授权或提议超过上限。HTTP 502 表示 Docker、VOS、V-Scheduler 或 ModelInfer 未能完成请求。使用与 VOS 门户相同的协议，请求返回 JSON，不使用流式响应。

## 调用 VOS 平台 API

运行 vos-call GET /platform/v1000/openapi.json 查询当前 VOS 的接口。使用 /platform 加上 OpenAPI 中的 /v1000 路径。GET 和 HEAD 直接使用当前账号授权。需要 JSON 请求体的写操作返回 HTTP 202 和 id，打开工作区的「设置 → VOS → API 操作」查看请求方法、目标和参数，确认或拒绝。使用 vos-call GET /platform/requests/<id> 查询结果。

请求状态为 pending、running、declined、finished 或 failed。finished 的 status 为上游 HTTP 状态码，response 是 JSON 或文本响应。请求保留 10 分钟，写请求 JSON 上限 1 MiB，结果上限 8 MiB。文件操作使用相应应用的上传和下载入口。

## 使用 Gitea 和 GARM

在同一台 VOS 设备安装对应应用。在 OpenChamber 中可请助手查看仓库、排查 Actions 失败或查询 Runner 池。内置的 `vos-platform` 技能使用当前 VOS 账户。Gitea 按该账户的仓库权限处理请求。GARM 使用该账户的 VOS 令牌换取自身授权并检查角色。网关保管凭据，每次调用 GARM 时重新验证授权。

- Gitea 示例：`vos-call GET /gitea/api/v1/user`、`vos-call GET '/gitea/api/v1/user/repos?page=1&limit=25'`。
- GARM 示例：`vos-call GET /garm/api/v1/jobs`、`vos-call GET /garm/api/v1/pools`。
- 修改议题或 Runner 池返回 HTTP 202、`id` 和 `state: pending`。打开工作区的「设置 → VOS → API 操作」，确认方法、目标和 JSON 后执行或拒绝。用 `vos-call GET /platform/requests/REQUEST_ID` 查询结果。

| 方法和 /gitea/api/v1 之后的路径 | 请求和响应 |
| --- | --- |
| GET /version、/user、/user/repos、/repos/search、/orgs/ORG/repos | 查询服务版本、当前用户、可见仓库或搜索仓库。`page`、`limit`、`q` 等查询字段由 Gitea 处理。 |
| GET /repos/OWNER/REPO | 返回仓库信息。追加 `/branches`、`/commits`、`/contents/PATH`、`/releases`、`/issues` 或 `/pulls` 查询对应资源。可按名称、SHA 或编号读取单个资源。查询 `feature/work` 这类分支时保留路径中的斜杠。议题支持 `/comments`，PR 支持 `/files` 和 `/commits`。 |
| GET /repos/OWNER/REPO/actions/... | 可读 `tasks`、`workflows`、`workflows/WORKFLOW_ID/runs`、`runs/RUN_ID`、`runs/RUN_ID/jobs`、`jobs/JOB_ID`、`jobs/JOB_ID/logs`。二进制日志可用 `--output` 保存。 |
| POST /repos/OWNER/REPO/issues | JSON 必填 `title`，非空，上限 255 字符。可选 `body`，上限 65,536 字符。 |
| PATCH /repos/OWNER/REPO/issues/NUMBER | JSON 至少提供 `title`、`body`、`state` 之一。长度限制同上。`state` 为 `open` 或 `closed`。 |
| POST /repos/OWNER/REPO/issues/NUMBER/comments | JSON 必填非空 `body`，上限 65,536 字符。可使用 PR 对应的议题编号在 PR 会话中留言。 |

| 方法和 /garm/api/v1 之后的路径 | 请求和响应 |
| --- | --- |
| GET /controller-info、/jobs | 查询 GARM 控制器或任务。 |
| GET /pools、/pools/POOL_UUID、/pools/POOL_UUID/instances | 查询 Runner 池及池内实例。 |
| GET /instances、/instances/INSTANCE_NAME | 查询 Runner 实例和状态。 |
| GET /repositories、/organizations | 查询已登记的仓库或组织。可追加 UUID，再追加 `/pools` 或 `/instances` 查看关联资源。 |
| PUT /pools/POOL_UUID | JSON 只接收必填布尔值 `enabled`。`{"enabled":false}` 暂停池，`{"enabled":true}` 启用池。确认后刷新池状态。 |

读取请求返回上游状态和数据。GARM 的 JSON 响应会过滤凭据字段和供应商附加配置，上限 8 MiB。非 JSON 响应返回 `garm_invalid_response`。HTTP 400 的 `invalid_forge_operation` 表示写操作字段无效。HTTP 401 表示身份不可用，403 表示账户权限不足，404 表示资源或路由不存在，502 表示服务不可用。确认流程的状态和限额参见「调用 VOS 平台 API」。

# MCP 接入与 AI 写稿

onebis 启动后会提供本机 MCP 服务，默认地址是 `http://127.0.0.1:8790/mcp`。Cursor、Claude Code、Codex、Trae 等支持 MCP 的 AI 工具可以读取和修改同一个稿件目录。配置前先按 [README 的启动步骤](../README.md#下载与安装)保持 onebis 运行；onebis 退出后，MCP 服务也会停止。

## 接入客户端

支持 Streamable HTTP 的客户端可以使用下面的通用配置。不同客户端的外层字段可能是 `mcpServers`、`servers` 或其他名称；客户端提供专用格式时，优先使用专用格式。

```json
{
  "mcpServers": {
    "onebis": {
      "type": "http",
      "url": "http://127.0.0.1:8790/mcp",
      "headers": {
        "Authorization": "Bearer <你的 MCP 访问令牌>"
      }
    }
  }
}
```

把片段放到工具的 MCP 配置中，或粘贴到“手动添加 MCP”输入框，然后重新加载工具。也可以在 onebis 的“AI 能力 → MCP”页复制当前客户端的专用片段。页面生成的 JSON HTTP 片段已经填入当前 MCP 令牌，不需要手工替换上面的占位符；Codex 的 TOML 片段使用环境变量，具体配置见下节。

### MCP 令牌从哪里来

onebis 首次启动 MCP 服务时生成独立的随机令牌，并保存到当前用户的 onebis 配置目录中的 `tokens.json`（与 Desk 令牌同一个文件、不同字段；macOS 和 Linux 目录权限 `0700`、文件权限 `0600`，Windows 依赖用户配置目录的 NTFS 权限）。Desk 和独立 MCP 进程读取同一份令牌，因此重启后令牌保持不变。`ONEBIS_MCP_TOKEN` 可以在启动前显式指定令牌，适合自动化、容器或需要固定配置的开发环境；设置后优先使用这个值。使用固定值时，Desk、独立 MCP 服务、doctor 和 stdio 客户端必须持有同一个值，否则健康检查或工具调用会返回 401。MCP 服务不再接受无令牌请求，`/health` 同样需要授权。

HTTP 客户端在每个请求中发送 `Authorization: Bearer <MCP 令牌>`。Codex 的 TOML 配置使用 `bearer_token_env_var = "ONEBIS_MCP_TOKEN"` 从进程环境读取令牌，其他宿主使用各自 JSON 结构中的 `headers`；MCP 页面生成的片段已经包含这些配置。Codex 不会自动读取 onebis 的令牌文件，因此使用 Codex HTTP 配置时需要在启动 Codex 的 shell 或宿主环境中提供同一个 `ONEBIS_MCP_TOKEN`。如果没有显式设置过这个环境变量，可以先复制任一 HTTP 配置片段，从 `Authorization: Bearer …` 中取出当前令牌；不想配置环境变量时，也可以直接改用页面生成的 stdio 桥接配置。

stdio 桥接默认从当前用户配置目录的令牌文件读取 MCP 服务已经保存的令牌，不会自行生成另一份，因此生成的 `env` 只包含 `ONEBIS_MCP_URL`，不会再复制一份秘密到 AI 客户端配置。如果启动 onebis 时设置了非空的 `ONEBIS_MCP_TOKEN`，生成的 stdio 片段会包含同一个环境变量，桥接进程优先使用它。`ONEBIS_DESK_TOKEN` 只用于工作台 API 和浏览器会话，不能用于 MCP。

| 工具 | 配置方式 |
| --- | --- |
| Codex | 复制 MCP 页面生成的 TOML，其中包含 `bearer_token_env_var`；在 Codex 进程环境中提供同一个令牌，再用 `codex mcp get onebis` 核对。[官方说明](https://developers.openai.com/codex/mcp/) |
| Cursor | 写入项目 `.cursor/mcp.json` 或全局 `~/.cursor/mcp.json`，也可以在设置的 MCP 页面添加。[官方说明](https://cursor.com/docs/mcp) |
| Claude Code | 执行 `claude mcp add --transport http onebis http://127.0.0.1:8790/mcp`，或写入项目 `.mcp.json`。[官方说明](https://code.claude.com/docs/en/mcp) |
| Trae | 打开“设置 → MCP”，选择手动添加并粘贴配置。[官方说明](https://docs.trae.ai/ide/add-mcp-servers?_lang=zh) |
| VS Code | 写入工作区 `.vscode/mcp.json`，或执行 `MCP: Open User Configuration`。[官方说明](https://code.visualstudio.com/docs/copilot/customization/mcp-servers) |
| 其他客户端 | 在 MCP 页选择对应工具。完整源码仓库还可以在仓库根目录运行 `npm run mcp:config -- --host generic`。 |

### 命令行生成配置（仅完整源码仓库）

已安装 npm 包或桌面应用时，直接在 MCP 页选择并复制对应客户端的配置。完整源码仓库可以在仓库根目录运行 `npm run mcp:config -- --host <宿主>`。支持以下宿主 ID：

| 工具 | 宿主 ID |
| --- | --- |
| Cursor | `cursor` |
| Claude Code | `claude-code` |
| Codex | `codex` |
| Trae | `trae` |
| Qoder IDE | `qoder` |
| Qoder CLI | `qoder-cli` |
| CodeBuddy IDE | `codebuddy` |
| CodeBuddy CLI | `codebuddy-cli` |
| WorkBuddy | `workbuddy` |
| VS Code | `vscode` |
| Gemini CLI | `gemini-cli` |
| Windsurf | `windsurf` |
| 通用客户端 | `generic` |

例如：`npm run mcp:config -- --host trae`。运行 `npm run mcp:config -- --help` 可以列出同样的宿主 ID。

只支持 stdio 的客户端可以使用桥接：

```bash
npm run mcp:config -- --host cursor --transport stdio
```

桥接进程只负责转发，**不会自行启动 onebis**。onebis 未运行时，npm 包用户先执行 `npx onebis`，完整源码仓库则执行 `npm run studio`。

如果不启动工作台，而是直接运行 `onebis-mcp-server`，需要用 `--content-root <已有目录>` 或 `STUDIO_CONTENT_ROOT` 指定稿件目录；已经在工作台设置中保存过目录时，启动器会读取这项设置。未指定目录，或指定的目录不存在、不是文件夹、不可写时，服务会直接退出，避免把稿件写进 npm 包内的示例目录。工作台启动的 MCP 沿用当前稿件目录，并由同一个“MCP”页面控制启动、停止和重启。

## 验证连接

先让 AI 调用 `health`，确认返回的 `contentRoot` 是当前使用的稿件目录，且目录可写。连接失败时，在 MCP 页点击“检查”。完整源码仓库还可以在仓库根目录运行 `npm run mcp:doctor`；npm 包和桌面应用不需要这份源码命令。端口占用、配置未生效和目录权限的处理见 [常见问题](./常见问题.md)。

## 可以直接交给 AI 的任务

```text
请通过 onebis MCP 在 X 新建一篇稿件，标题为“MCP 流程测试”，正文为“这是一篇由 AI 通过 onebis 创建的测试稿，不会自动发布。”
先读取平台字段规范，再创建并保存。保存后检查字段，进入审校并导出，核对导出文本。
请向我报告稿件 ID、当前阶段和导出结果。不要切换到发布阶段，也不要把示例链接写成已经发布。
```

## 标准操作顺序

1. `health`：确认服务和稿件目录。
2. `get_pipeline`：读取目标平台的字段、出口和阶段转换；不确定平台 ID 时先调用 `list_channels`。
3. `list_items` 查找已有稿件，或用 `create_item` 新建。
4. 写入和阶段操作前，用 `get_item` 或最近一次写入结果取得 `revision`。
5. `save_item` 保存正文，再用 `check_item` 检查字段和素材。
6. 内容齐全后用 `set_stage` 进入 `review`；正式导出前可以再次 `check_item`，然后用 `export_item` 导出。不能通过 `save_item` 修改阶段。
7. 只有作者已经在平台后台实际发布后，才用 `set_stage` 进入 `published`，再用 `save_item` 更新 `ship` 中的发布记录。

X 稿件保存正文时，`save_item` 的参数形状如下。`id` 和 `expectedRevision` 都取自创建结果或最近一次 `get_item`，不要照抄示例值：

```json
{
  "channel": "x",
  "id": "01",
  "expectedRevision": "最近一次读取到的 revision",
  "patch": {
    "body": "要保存的正文"
  }
}
```

切换到审校时使用同一个 `id` 和最新 revision：

```json
{
  "channel": "x",
  "id": "01",
  "stage": "review",
  "expectedRevision": "最近一次读取到的 revision"
}
```

### 修订号与冲突

`expectedRevision` 是并发保护，不是可选备注。返回 `conflict` 时，让 AI 重新 `get_item`，核对别人或你在界面里的修改，再用新的修订号保存；不要沿用旧号反复重试。

### 检查结果与发布记录

`check_item` 的 `items` 只表示字段和素材是否齐全，`ok` 和 `exportReady` 还要求稿件已经进入审校或发布。草稿阶段即使正文完整，也需要先进入审校才能正式导出。

`ship` 是发布记录，不是正文。它以 `get_pipeline` 返回的平台出口为键，值包含 `url` 和 `stats`；`stats` 是一周数据的结构化快照，可为 `null`（尚未填写）或 `{ capturedAt, metrics }`：

```json
{
  "ship": {
    "x": {
      "url": "https://example.com/post/123",
      "stats": {
        "capturedAt": "2026-12-31",
        "metrics": { "impression": 1200, "reply": 14, "repost": 3 }
      }
    }
  }
}
```

其中 `x` 要换成当前平台的出口，`metrics` 只填 `get_pipeline` 为该出口声明的指标键，留空的指标不要传，传 `null` 清除已有值；`capturedAt` 是 `YYYY-MM-DD` 采集日期，省略时按当天记录。只更新链接或一周数据不会改变正文 revision。`published` 只是 onebis 内的阶段，不代表已经向平台发布。

### 写作技能

`list_skills` 只列出可选的写作技能，`get_skill` 才读取正文。没有技能不影响新建、保存和导出；平台字段仍以 `get_pipeline` 为准。技能文件的位置和刷新方式见 [稿件台](./稿件台.md#技能)。

### AI 成稿进度

在工作台草稿阶段点击“AI 成稿”并复制指令时，指令会带上 `channel`、`id`、写作想法，并列出可用 MCP 工具签名与任务清单（先 `start_ai_draft`，再并行 `get_item`、`get_pipeline`、`list_skills`，按需 `get_skill`、`get_artifact`、`list_items`，每写完 1–2 段或每写完一节立即调用一次 `save_item` 写回当前全文，`report_progress` 汇报中间步骤，`check_item` 核对，最后调用 `finish_ai_draft` 结束）。指令同时提示 CodeBuddy 等客户端中的 `mcp__onebis__` 工具前缀，并要求稿件内容通过 onebis MCP 读写、只写回当前稿件文案，不新建、不改阶段、不发布；不限制外部 AI 如何组织思考，也不限制其新增或改写已有段落。

生命周期由独立工具通知工作区，不需要把完成写进进度步骤：

- `start_ai_draft(channel, id, message?)`：把等待会话切到运行态并记录启动说明。
- `report_progress(channel, id, step, message)`：汇报中间进度，`step` 只使用 `research`（定题与取证）、`write`（分段撰写并写回）、`verify`（校验并写回）。`message` 用于在弹窗中显示当前进展；未识别的 `step` 不改变环轨。
- `finish_ai_draft(channel, id, status, message?)`：`status` 使用 `completed` 进入完成态，或 `failed` 进入未完成终态并停止流光。

这些生命周期与进度工具只更新工作区会话，不写入稿件、附件或阶段，也不会生成操作记录；只在当前稿件已有 AI 成稿会话时驱动弹窗、中栏正文区域以及平台/稿单项的流光状态。除 `start_ai_draft` 外，外部 AI 第一次调用该稿件的 `get_item`、`save_item`、`check_item`、`get_artifact`、`put_artifact` 或 `export_item` 也会立即把“等待 AI 调用”会话切到运行态，之后仍可用 `start_ai_draft` 补上启动说明；重复的开始、结束通知不会把已完成或未完成会话改回运行态。

成稿内容通过 `save_item` 分段写回：指令按平台内容形态说明写法——长文写标题、摘要与正文段落，动态按 `body`（即刻用 `body` + `segments`），图文写标题与 `body`，视频写标题与说明文字 `caption`；封面图、配图、视频等素材字段不要编造文件名，缺项留空。外部 AI 先写标题/说明和第一段，之后每写完 1–2 段或每写完一节就立即把该字段截至当前的完整内容再次保存，`expectedRevision` 使用上一条工具结果 `data.revision`，返回后再单独调用 `report_progress` 汇报已写回段数；不同平台按 `fieldSpecs` 写入对应的数组或文本字段。每次写回后，中栏与右侧预览会在保持运行锁定的同时持续刷新：长文新追加的正文卡片淡入上移，被改写的旧段落或字段通过更新提示闪一次，滚动区默认跟随最新内容，用户向上滚动后停止跟随；动态、图文和视频稿件的标题、正文/说明卡片同样有更新提示。

AI 成稿会话由本地服务进程维护，而不是挂在某个浏览器页面上：复制指令或点击“再写一轮”会建立或重置会话，`start_ai_draft`、`report_progress`、`finish_ai_draft` 推进会话状态。刷新页面、切换稿件或短暂断线重连都不会丢失仍在进行的会话，旧状态不会让页面显示倒退。稿件被删除时会同步清理对应会话。

`completed` 表示文案字段已写回并保存，不代表素材齐全或可导出。稿件仍有配图、视频等缺项时，`check_item` 会继续标出缺项，草稿阶段的 `exportReady` 仍为 `false`；外部 AI 不要为了消除缺项而修改阶段或伪造素材。无法继续时调用 `finish_ai_draft(status="failed")` 留下原因，工作台会进入“写作未完成”终态并停止流光。

应用内也可以配置模型后使用字段旁的“写稿”，无需连接外部 MCP 客户端。通过 MCP 整篇写回不会保留应用内逐句“写稿”留下的“未改写的模型句子”标记，旧标记会在下一次写回时清空。外部接口见 [外部接口](./外部接口.md)，Apple Silicon 本机模型见 [本机模型](./本机模型.md)。

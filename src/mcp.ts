/**
 * onebis MCP：本机 Streamable HTTP。
 * 工具只有一套。stdio 宿主走 bin/onebis-mcp-stdio.mjs，不在这里复制工具。
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { CLIENT_INFO_META_KEY, InMemoryTransport, McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import { Client } from '@modelcontextprotocol/client'
import { localhostHostValidation, localhostOriginValidation, toNodeHandler } from '@modelcontextprotocol/node'
import { z } from 'zod'
import {
  checkItem,
  createItem,
  exportItem,
  getArtifact,
  getItem,
  getPipeline,
  healthReport,
  listChannels,
  listItems,
  notifyAiDraftCall,
  notifyAiDraftFinish,
  notifyAiDraftStart,
  putArtifact,
  rememberListener,
  reportProgress,
  saveItem,
  setItemStage,
  type HealthReport,
} from './channels/service.ts'
import { listSkillHints, readSkillDocument } from './core/skills.ts'
import type { ServiceResult } from './channels/errors.ts'
import { activeClients, recordClient } from './mcpClients.ts'
import { mcpAuthorization, mcpToken } from './mcpAuth.ts'
import { AI_DRAFT_FINISH_STATUSES, AI_DRAFT_PROGRESS_STEPS } from './core/aiDraft.ts'

export const MCP_INSTRUCTIONS = `onebis 内容服务。阶段 draft/review/published；不审内容、不发布。先 health，get_pipeline 查字段与转换；技能 list_skills、get_skill。create_item 新建，save_item 保存，set_stage 改阶段。AI 成稿：start_ai_draft、report_progress、finish_ai_draft，save_item 分段写回。写入带最新 expectedRevision，conflict 先 get_item。check_item 看字段素材，ok/exportReady 需 review/published。ship 记 {出口:{url,stats}}，不改 revision。export_item：审校或发布且条件齐备返回内容，draft 只给预览。出错看 nextAction。`

const envelope = z.object({
  ok: z.boolean(),
  data: z.unknown().optional(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      field: z.string().optional(),
      nextAction: z.string().optional(),
      revision: z.string().optional(),
    })
    .optional(),
})

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const CREATE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
const SAVE = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
const STATUS = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }

const channelField = z.string().describe('平台 ID，例如 wechat；可用 list_channels 查询')
const itemIdField = z.string().describe('稿件 ID')
const revisionField = z.string().describe('最近一次 get_item 或写入结果返回的稿件修订号')

function toolResult(result: ServiceResult<unknown>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
    structuredContent: result,
    isError: !result.ok,
  }
}

function packageVersion(): string {
  return healthReport().version
}

export function buildMcpServer(): McpServer {
  const server = new McpServer({ name: 'onebis', version: packageVersion() }, { instructions: MCP_INSTRUCTIONS })
  server.registerTool(
    'list_skills',
    {
      title: '列出技能',
      description: '列出内容根 skills 目录中当前启用且通过结构检查的技能。每项包含名称、说明、生效路径和相对目录，不包含正文；需要正文时调用 get_skill。',
      inputSchema: z.object({}),
      outputSchema: envelope,
      annotations: READ,
    },
    async () => toolResult({ ok: true, data: { skills: listSkillHints() } }),
  )
  server.registerTool(
    'get_skill',
    {
      title: '读取技能',
      description: '按 name 读取技能正文，并返回正文链接到的技能目录内 .md/.txt 说明文档；超过 64 KB 的关联文件省略全文。同名技能可用 dir 区分，停用或结构异常的技能无法读取。本工具只读取文档，不执行技能。',
      inputSchema: z.object({
        name: z.string().describe('技能名称；可先用 list_skills 查询'),
        dir: z.string().describe('同名技能的目录名，用于区分技能').optional(),
      }),
      outputSchema: envelope,
      annotations: READ,
    },
    async ({ name, dir }) => {
      const result = readSkillDocument(name, dir)
      if (!result.ok) {
        return toolResult({ ok: false, error: { code: 'not_found', message: result.error, nextAction: '请先调用 list_skills 查询可用技能' } })
      }
      return toolResult({ ok: true, data: result.data })
    },
  )
  server.registerTool(
    'health',
    {
      title: '服务自检',
      description: '返回服务版本、支持的协议版本、当前内容根、写入权限模式和客户端信息。用于确认服务与内容根状态，不检查稿件内容。',
      inputSchema: z.object({}),
      outputSchema: envelope,
      annotations: READ,
    },
    async () => toolResult({ ok: true, data: healthReport({ clients: activeClients() }) }),
  )
  server.registerTool(
    'list_channels',
    {
      title: '列出平台',
      description: '列出全部平台及其稿件类型、字段规范、素材要求、导出格式、出口和可用阶段。需要确认 create_item、save_item、set_stage 或 export_item 的参数时，可用本工具或 get_pipeline；不返回旧的 statuses。',
      inputSchema: z.object({}),
      outputSchema: envelope,
      annotations: READ,
    },
    async () => toolResult(listChannels()),
  )
  server.registerTool(
    'list_items',
    {
      title: '列出稿件',
      description: '列出指定平台的稿件摘要，可用 stage 筛选，并用 query 对标题和稿件 ID 做简单包含匹配。limit 为整数，默认 50；超过 200 时按 200 处理，小于 0 时按 0 处理。结果没有分页游标。返回 items 和 truncated，需要详情时用 get_item。',
      inputSchema: z.object({
        channel: channelField,
        stage: z.enum(['draft', 'review', 'published']).describe('只列出指定阶段').optional(),
        query: z.string().describe('按标题和稿件 ID 做简单包含匹配').optional(),
        limit: z.number().int().describe('最多返回多少条；默认 50，最大 200').optional(),
      }),
      outputSchema: envelope,
      annotations: READ,
    },
    async ({ channel, stage, query, limit }) => toolResult(listItems(channel, { stage, query, limit })),
  )
  server.registerTool(
    'get_item',
    {
      title: '读取稿件',
      description: '按 channel 和 id 读取一篇稿件，返回当前 stage、revision、publishedRevision、publishedBehind、字段内容、素材、导出条件和 notes/review 附件列表。写入前先读取 revision；附件正文需用 get_artifact 读取。',
      inputSchema: z.object({ channel: channelField, id: itemIdField }),
      outputSchema: envelope,
      annotations: READ,
    },
    async ({ channel, id }) => {
      notifyAiDraftCall(channel, id)
      return toolResult(getItem(channel, id))
    },
  )
  server.registerTool(
    'create_item',
    {
      title: '新建稿件',
      description: '在指定 channel 下创建稿件，初始阶段为 draft，标题为必填的非空字符串。fields 可省略；提供时只能包含该平台的可写字段，格式以 fieldSpecs 为准。contentType 可省略，多类型平台用 get_pipeline 确认取值。返回包含 revision 的稿件详情。',
      inputSchema: z.object({
        channel: channelField,
        title: z.string().describe('用于区分稿件的标题；是否属于发布字段以平台规范为准'),
        fields: z.record(z.string(), z.unknown()).describe('平台字段内容；只允许该平台的可写字段').optional(),
        contentType: z.string().describe('稿件类型；多类型平台可先用 get_pipeline 确认').optional(),
      }),
      outputSchema: envelope,
      annotations: CREATE,
    },
    async ({ channel, title, fields, contentType }) => toolResult(await createItem(channel, title, fields, contentType, 'mcp')),
  )
  server.registerTool(
    'save_item',
    {
      title: '保存稿件',
      description: '用 patch 更新指定稿件的标题、正文、其他平台字段或 ship 发布记录，不能修改 stage 或 status，也不能用本工具切换阶段。可在 AI 成稿过程中多次调用，每次写回当前已完成的段落或字段，让中栏与预览实时显示进展；数组或长文本字段每次传截至目前已写出的完整内容。expectedRevision 必填，应填最近一次 get_item 或写入结果 data.revision；不一致返回 conflict 和当前 revision，此时先重新 get_item。ship 按 get_pipeline 返回的出口和 {url, stats:{capturedAt, metrics}} 结构填写，metrics 只填该平台声明的指标，只更新发布记录，不改变正文 revision。保存成功后返回包含最新 revision 的稿件详情。',
      inputSchema: z.object({
        channel: channelField,
        id: itemIdField,
        patch: z.record(z.string(), z.unknown()).describe('要更新的平台字段；不能用它修改阶段或状态'),
        expectedRevision: revisionField,
      }),
      outputSchema: envelope,
      annotations: SAVE,
    },
    async ({ channel, id, patch, expectedRevision }) => {
      notifyAiDraftCall(channel, id)
      return toolResult(await saveItem(channel, id, patch, expectedRevision))
    },
  )
  server.registerTool(
    'check_item',
    {
      title: '检查稿件',
      description: '返回导出条件检查结果。items 逐项表示必填字段和素材是否完成；exportReady 与 ok 还要求稿件处于 review 或 published，因此 draft 中即使 items 全部 done，也会因阶段未到而不能正式导出。按 get_pipeline 的 transitions 进入 review 后再导出。只检查数据、素材和阶段，不检查禁用词、事实、错别字或文风。',
      inputSchema: z.object({ channel: channelField, id: itemIdField }),
      outputSchema: envelope,
      annotations: READ,
    },
    async ({ channel, id }) => {
      notifyAiDraftCall(channel, id)
      return toolResult(checkItem(channel, id))
    },
  )
  server.registerTool(
    'get_pipeline',
    {
      title: '读取阶段与字段规范',
      description: '按 channel 和可选 contentType 返回阶段及允许的转换、字段规范、导出格式、出口、附件类型和该平台可用的技能。需要确认创建或保存参数、选择导出格式时调用；不提供写作步骤或内容质量审校清单。',
      inputSchema: z.object({
        channel: channelField,
        contentType: z.string().describe('要查询的稿件类型；省略时返回平台默认或全部适用规范').optional(),
      }),
      outputSchema: envelope,
      annotations: READ,
    },
    async ({ channel, contentType }) => toolResult(getPipeline(channel, contentType)),
  )
  server.registerTool(
    'set_stage',
    {
      title: '设置阶段',
      description: '把稿件切换为 draft、review 或 published。只能执行 get_pipeline 返回的当前阶段允许的转换；同一阶段可重复提交。expectedRevision 必填，规则与 save_item 相同，冲突时返回当前 revision。本工具不检查正文质量或导出条件，也不会在正文变化后自动退回阶段。',
      inputSchema: z.object({
        channel: channelField,
        id: itemIdField,
        stage: z.enum(['draft', 'review', 'published']).describe('目标阶段；必须是当前阶段允许的转换'),
        expectedRevision: revisionField,
      }),
      outputSchema: envelope,
      annotations: STATUS,
    },
    async ({ channel, id, stage, expectedRevision }) => toolResult(await setItemStage(channel, id, stage, expectedRevision, 'mcp')),
  )
  server.registerTool(
    'put_artifact',
    {
      title: '写入附件',
      description: '保存 note 或 review 附件，不修改稿件正文字段，也不影响阶段和导出。kind 只能是 note 或 review；format 只能是 md 或 json；name 只能包含 ASCII 字母、数字、点、下划线和连字符，不能是 . 或 ..；json 内容必须能解析。expectedRevision 必填，冲突时返回 conflict 和当前 revision。单份内容上限为 256 KB。',
      inputSchema: z.object({
        channel: channelField,
        id: itemIdField,
        kind: z.enum(['note', 'review']).describe('附件类别：笔记或审校记录'),
        name: z.string().describe('附件文件名；只允许 ASCII 字母、数字、点、下划线和连字符'),
        format: z.enum(['md', 'json']).describe('附件格式；json 内容必须可以解析'),
        content: z.string().describe('附件正文；单份最多 256 KB'),
        expectedRevision: revisionField,
      }),
      outputSchema: envelope,
      annotations: SAVE,
    },
    async ({ channel, id, kind, name, format, content, expectedRevision }) => {
      notifyAiDraftCall(channel, id)
      return toolResult(await putArtifact(channel, id, kind, name, format, content, expectedRevision, 'mcp'))
    },
  )
  server.registerTool(
    'get_artifact',
    {
      title: '读取附件',
      description: '按 kind 和 name 读取 note 或 review 附件的文本、格式、大小和更新时间。name 应与 get_item 返回的 artifacts 列表一致；文件不存在时返回 not_found。本工具只返回文件内容，不解释其中的业务含义。',
      inputSchema: z.object({
        channel: channelField,
        id: itemIdField,
        kind: z.enum(['note', 'review']).describe('附件类别：笔记或审校记录'),
        name: z.string().describe('附件文件名，应与 get_item 返回的附件列表一致'),
      }),
      outputSchema: envelope,
      annotations: READ,
    },
    async ({ channel, id, kind, name }) => {
      notifyAiDraftCall(channel, id)
      return toolResult(getArtifact(channel, id, kind, name))
    },
  )
  server.registerTool(
    'start_ai_draft',
    {
      title: '开始成稿',
      description: '通知工作区这篇稿件的外部 AI 成稿已经开始：把等待会话切到运行态并记录启动说明。先调用本工具再读取稿件；只更新工作区进度，不写入稿件，也不改变阶段；稿件必须存在。',
      inputSchema: z.object({
        channel: channelField,
        id: itemIdField,
        message: z.string().describe('显示在工作台的启动说明；省略时使用默认提示').optional(),
      }),
      outputSchema: envelope,
      annotations: STATUS,
    },
    async ({ channel, id, message }) => toolResult(notifyAiDraftStart(channel, id, message)),
  )
  server.registerTool(
    'report_progress',
    {
      title: '报告进度',
      description: '向工作台汇报 AI 成稿的中间进度。按 research（定题与取证）→ write（分段撰写并写回）→ verify（校验并写回）顺序调用；message 用简短说明当前进展。开始和结束分别用 start_ai_draft、finish_ai_draft。不会写入稿件正文或附件，也不会改变阶段；稿件必须存在。',
      inputSchema: z.object({
        channel: channelField,
        id: itemIdField,
        step: z.enum(AI_DRAFT_PROGRESS_STEPS).describe('中间进度步骤：research、write、verify'),
        message: z.string().describe('显示在工作台的进度说明'),
      }),
      outputSchema: envelope,
      annotations: READ,
    },
    async ({ channel, id, step, message }) => toolResult(reportProgress(channel, id, step, message, 'mcp')),
  )
  server.registerTool(
    'finish_ai_draft',
    {
      title: '结束成稿',
      description: '通知工作区这篇稿件的外部 AI 成稿已经结束：status=completed 进入完成态，status=failed 进入未完成态并停止运行中提示。写入稿件后调用，只更新工作区进度，不修改稿件或阶段；稿件必须存在。',
      inputSchema: z.object({
        channel: channelField,
        id: itemIdField,
        status: z.enum(AI_DRAFT_FINISH_STATUSES).describe('结束状态：completed 表示完成，failed 表示未能完成'),
        message: z.string().describe('显示在工作台的结束说明；省略时使用默认提示').optional(),
      }),
      outputSchema: envelope,
      annotations: STATUS,
    },
    async ({ channel, id, status, message }) => toolResult(notifyAiDraftFinish(channel, id, status, message)),
  )
  server.registerTool(
    'export_item',
    {
      title: '导出稿件',
      description: '导出当前稿件的最终文字、图片或视频内容及素材引用，不写入文件，也不检查内容质量。draft 阶段只返回 preview、channel 和 id，不校验 outlet 或 format；review 或 published 阶段会校验导出条件，齐备后才返回产物。非 draft 导出时，outlet 省略则使用 channel，format 省略则使用第一种可用格式，显式传入的值必须属于该平台的 outlets 和 exportFormats。可用 check_item 查看缺失项。',
      inputSchema: z.object({
        channel: channelField,
        id: itemIdField,
        outlet: z.string().describe('发布出口；省略时使用平台默认出口').optional(),
        format: z.string().describe('导出格式；省略时使用该出口的第一种可用格式').optional(),
      }),
      outputSchema: envelope,
      annotations: READ,
    },
    async ({ channel, id, outlet, format }) => {
      notifyAiDraftCall(channel, id)
      return toolResult(exportItem(channel, id, outlet, format))
    },
  )
  return server
}

export type McpToolCatalog = Awaited<ReturnType<Client['listTools']>>['tools']

let toolCatalog: Promise<McpToolCatalog> | null = null

/** 只通过内存连接读取注册表元数据，不调用任何工具，也不改动稿件。 */
export function readMcpToolCatalog(): Promise<McpToolCatalog> {
  toolCatalog ??= (async () => {
    const server = buildMcpServer()
    const client = new Client({ name: 'desk-tool-catalog', version: packageVersion() })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    try {
      await Promise.all([client.connect(clientTransport), server.connect(serverTransport)])
      return (await client.listTools()).tools
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })().catch((error) => {
    toolCatalog = null
    throw error
  })
  return toolCatalog
}

export function mcpPort(): number {
  const raw = process.env.ONEBIS_MCP_PORT
  if (!raw) return 8790
  const port = Number(raw)
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('ONEBIS_MCP_PORT 必须是 0～65535 之间的整数，请修改后重试')
  }
  return port
}

export function mcpBaseUrl(port = mcpPort()): string {
  return `http://127.0.0.1:${port}`
}

function authorized(req: IncomingMessage, token: string): boolean {
  const header = req.headers.authorization ?? ''
  const expected = Buffer.from(mcpAuthorization(token))
  const actual = Buffer.from(header)
  if (actual.length !== expected.length) return false
  return timingSafeEqual(actual, expected)
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

/** 读取请求体文本。超过 8 MiB 返回空串，交由下游按无效请求拒绝，避免本机服务被大 body 占满内存。 */
async function readBodyText(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  const limit = 8 * 1024 * 1024
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) return ''
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export async function startMcpHttp(options?: { port?: number }): Promise<{ port: number; url: string; close: () => Promise<void> }> {
  const token = mcpToken()
  const handler = createMcpHandler(() => buildMcpServer())
  const nodeHandler = toNodeHandler(handler)
  const validateHost = localhostHostValidation()
  const validateOrigin = localhostOriginValidation()

  // POST /mcp 先读 body，从协议规定的 _meta.clientInfo 记录客户端活动，再把预解析 body 交给 handler。
  // 传 parsedBody 是 toNodeHandler 的官方用法，避免 stream 被读两次。
  async function handleMcpRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== 'POST') {
      await nodeHandler(req, res)
      return
    }
    const text = await readBodyText(req)
    let parsed: unknown = null
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = null
    }
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      // 2026-07-28 起，每请求的 _meta 信封放在 params._meta 里，而不是 body 顶层。
      // 客户端标识取自协议规定的 io.modelcontextprotocol/clientInfo，用于显示和排障。
      const params = (parsed as Record<string, unknown>).params
      if (params !== null && typeof params === 'object' && !Array.isArray(params)) {
        // 2025 及更早版本在 initialize.params.clientInfo 里声明客户端；
        // 2026-07-28 起改为每请求 _meta 信封。两处都读，才能覆盖新旧宿主。
        if ((parsed as Record<string, unknown>).method === 'initialize') {
          recordClient((params as Record<string, unknown>).clientInfo)
        }
        const meta = (params as Record<string, unknown>)._meta
        if (meta !== null && typeof meta === 'object') {
          recordClient((meta as Record<string, unknown>)[CLIENT_INFO_META_KEY])
        }
      }
    }
    await nodeHandler(req, res, parsed)
  }

  const server = createServer((req, res) => {
    if (!validateHost(req, res) || !validateOrigin(req, res)) return
    if (!authorized(req, token)) {
      sendJson(res, 401, { ok: false, error: { code: 'write_denied', message: '请求未通过鉴权，请在 Authorization 请求头中使用 Bearer 方式携带 onebis MCP 访问令牌' } })
      return
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, healthReport({ clients: activeClients() }))
      return
    }
    if (url.pathname === '/mcp') {
      void handleMcpRequest(req, res)
      return
    }
    sendJson(res, 404, { ok: false, error: { code: 'not_found', message: '未找到该路径，请检查请求地址' } })
  })
  const port = options?.port ?? mcpPort()
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  const bound = typeof address === 'object' && address ? address.port : port
  const at = new Date().toISOString()
  rememberListener(bound, at)
  const parent = parentPid()
  const timer = parent
    ? setInterval(() => {
        try {
          process.kill(parent, 0)
        } catch {
          void close()
        }
      }, 1000)
    : null
  timer?.unref()
  async function close() {
    if (timer) clearInterval(timer)
    await handler.close()
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
  return { port: bound, url: `${mcpBaseUrl(bound)}/mcp`, close }
}

function parentPid(): number {
  const index = process.argv.indexOf('--parent-pid')
  const value = index >= 0 ? Number(process.argv[index + 1]) : 0
  return Number.isInteger(value) && value > 0 ? value : 0
}

export type { HealthReport }

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const started = await startMcpHttp()
  process.stderr.write(`onebis MCP 正在 ${mcpBaseUrl(started.port)} 监听\n`)
  const stop = () => {
    void started.close().finally(() => process.exit(0))
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

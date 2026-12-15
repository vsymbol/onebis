/**
 * 以全新内容目录验证 AI 新手主流程。只监听本机随机端口，不访问真实平台。
 * 运行：npm run verify:onboarding
 */
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'onebis-onboarding-')))
const config = mkdtempSync(path.join(tmpdir(), 'onebis-onboarding-config-'))
process.env.STUDIO_CONTENT_ROOT = root
process.env.STUDIO_CONFIG_DIR = config
process.env.ONEBIS_SKILLS_STATE_FILE = path.join(root, '.onebis', 'skills-state.json')
const deskToken = 'onebis-onboarding-token'
const mcpToken = 'onebis-onboarding-mcp-token'
process.env.ONEBIS_DESK_TOKEN = deskToken
process.env.ONEBIS_MCP_TOKEN = mcpToken

const { Client, StreamableHTTPClientTransport } = await import('@modelcontextprotocol/client')
const { startMcpHttp } = await import('../src/mcp.ts')
const { listenDesk } = await import('../src/server/desk.ts')
import type { ChannelCapability, ItemDetail } from '../src/channels/types.ts'

const mcp = await startMcpHttp({ port: 0 })
const desk = await listenDesk(0)
const client = new Client({ name: 'onebis-onboarding-verification', version: '1.0.0' })
const steps: { tool: string; id?: string; stage?: string; revision?: string }[] = []
let expectedConflicts = 0

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

type McpBody = {
  ok: boolean
  data?: unknown
  error?: { code: string; message: string; nextAction?: string }
}

async function callResult(name: string, args: Record<string, unknown> = {}): Promise<McpBody> {
  const result = await client.callTool({ name, arguments: args })
  return result.structuredContent as McpBody
}

async function call<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const body = await callResult(name, args)
  if (!body?.ok) {
    throw new Error(`${name} 失败：${JSON.stringify(body?.error)}`)
  }
  const data = body.data && typeof body.data === 'object' ? body.data as Record<string, unknown> : {}
  steps.push({
    tool: name,
    id: typeof data.id === 'string' ? data.id : undefined,
    stage: typeof data.stage === 'string' ? data.stage : undefined,
    revision: typeof data.revision === 'string' ? data.revision : undefined,
  })
  return body.data as T
}

try {
  await client.connect(new StreamableHTTPClientTransport(new URL(mcp.url), {
    requestInit: { headers: { authorization: `Bearer ${mcpToken}` } },
  }))
  const health = await call<{ contentRoot: string }>('health')
  assert(health.contentRoot === root, `health 内容根应为 ${root}，实际为 ${health.contentRoot}`)
  const skills = await call<{ skills: unknown[] }>('list_skills')
  assert(Array.isArray(skills.skills) && skills.skills.length === 0, '空内容目录不应返回技能')

  const channels = await call<ChannelCapability[]>('list_channels')
  assert(channels.length === 16, `应有 16 个平台，实际为 ${channels.length}`)
  const x = channels.find((row) => row.id === 'x')
  const ship = x?.fieldSpecs.find((field) => field.name === 'ship')
  const shipExample = ship?.example as { x?: { url?: string } } | undefined
  assert(shipExample?.x?.url, 'list_channels 应给出 x.ship.url 示例')
  assert(String(ship?.note).includes('stats'), 'ship 说明应包含 stats')

  const pipeline = await call<{
    transitions: Record<string, string[]>
    fieldSpecs: ChannelCapability['fieldSpecs']
  }>('get_pipeline', { channel: 'x' })
  assert(pipeline.transitions.draft?.includes('review'), 'draft 应允许进入 review')
  assert(pipeline.fieldSpecs.some((field) => field.name === 'body'), 'X 应有 body 字段')

  const created = await call<ItemDetail>('create_item', {
    channel: 'x',
    title: '新手流程验收（自动测试）',
  })
  const id = created.id
  const createdShip = created.fieldSpecs.find((field) => field.name === 'ship')
  assert(createdShip?.example && JSON.stringify(createdShip.example).includes('"x"'), 'create_item 详情应带 x.ship 字段规范')
  const text = '这是一篇通过 Onebis MCP 创建的测试稿，只写入临时目录，不会发布。'
  const saved = await call<ItemDetail>('save_item', {
    channel: 'x',
    id,
    expectedRevision: created.revision,
    patch: { body: text },
  })
  assert(saved.content.body === text, '保存后的正文应与输入一致')

  const stale = await callResult('save_item', {
    channel: 'x',
    id,
    expectedRevision: created.revision,
    patch: { body: '不应覆盖当前稿件的旧草稿' },
  })
  assert(stale.ok === false && stale.error?.code === 'conflict', '旧 revision 应返回 conflict')
  expectedConflicts += 1
  const reread = await call<ItemDetail>('get_item', { channel: 'x', id })
  assert(reread.content.body === text, '冲突的旧草稿不应覆盖当前正文')
  const recovered = await call<ItemDetail>('save_item', {
    channel: 'x',
    id,
    expectedRevision: reread.revision,
    patch: { body: text },
  })
  assert(recovered.content.body === text, '重新读取后应能用最新 revision 保存')

  const checkedDraft = await call<{ ok: boolean; items: { id: string; done: boolean }[] }>('check_item', { channel: 'x', id })
  const bodyItem = checkedDraft.items.find((item) => item.id === 'body')
  assert(bodyItem?.done === true, '正文已保存时，body 检查项应为 done')
  assert(checkedDraft.ok === false, 'draft 阶段不能正式导出，check_item.ok 应为 false')

  const review = await call<ItemDetail>('set_stage', {
    channel: 'x',
    id,
    stage: 'review',
    expectedRevision: saved.revision,
  })
  const checkedReview = await call<{ exportReady: boolean }>('check_item', { channel: 'x', id })
  assert(checkedReview.exportReady === true, '审校阶段且正文齐全时应可导出')
  const exported = await call<{ text: string }>('export_item', { channel: 'x', id })
  assert(exported.text === text, '导出文本应与正文一致')

  const published = await call<ItemDetail>('set_stage', {
    channel: 'x',
    id,
    stage: 'published',
    expectedRevision: review.revision,
  })
  const recorded = await call<ItemDetail>('save_item', {
    channel: 'x',
    id,
    expectedRevision: published.revision,
    patch: { ship: { x: { url: 'https://example.com/onebis-onboarding', stats: '' } } },
  })
  assert(recorded.revision === published.revision, '只保存发布链接不应改变正文 revision')
  assert(recorded.publishedBehind === false, '只保存发布链接不应标记为发布后有改动')

  const current = await call<ItemDetail>('get_item', { channel: 'x', id })
  assert(current.fieldSpecs.filter((field) => field.name === 'ship').length === 1, 'get_item 应返回唯一的 ship 字段规范')
  assert(current.stage === 'published', '最终阶段应为 published')
  assert(current.ship.x.url === 'https://example.com/onebis-onboarding', '发布链接应已保存')

  const deskResponse = await fetch(`http://127.0.0.1:${desk.port}/api/x/${encodeURIComponent(id)}`, {
    headers: { authorization: `Bearer ${deskToken}` },
  })
  assert(deskResponse.ok, `Desk 读取稿件失败：HTTP ${deskResponse.status}`)
  const deskItem = await deskResponse.json() as {
    body?: string
    stage?: string
    ship?: Record<string, { url?: string }>
    publishedBehind?: boolean
  }
  assert(deskItem.body === text, 'Desk API 应读到 MCP 保存的正文')
  assert(deskItem.stage === 'published', 'Desk API 应读到发布阶段')
  assert(deskItem.ship?.x?.url === 'https://example.com/onebis-onboarding', 'Desk API 应读到发布链接')
  assert(deskItem.publishedBehind === false, 'Desk API 不应误报发布后有改动')

  const pageResponse = await fetch(`http://127.0.0.1:${desk.port}/x/posts/${encodeURIComponent(id)}`)
  assert(pageResponse.status === 200, `稿件页面应返回 200，实际为 ${pageResponse.status}`)

  process.stdout.write(`${JSON.stringify({
    ok: true,
    contentRoot: root,
    channelCount: channels.length,
    itemId: id,
    stage: current.stage,
    revision: current.revision,
    exportMatches: true,
    deskReadsSameItem: true,
    successfulSteps: steps.length,
    expectedConflicts,
    steps,
  }, null, 2)}\n`)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
  process.exitCode = 1
} finally {
  await client.close().catch(() => undefined)
  await mcp.close().catch(() => undefined)
  await desk.close().catch(() => undefined)
  rmSync(root, { recursive: true, force: true })
  rmSync(config, { recursive: true, force: true })
}

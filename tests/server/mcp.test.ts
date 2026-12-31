import { afterEach, expect, test } from 'vitest'
import { Client } from '@modelcontextprotocol/client'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { MCP_INSTRUCTIONS, readMcpToolCatalog, startMcpHttp } from '../../src/mcp.ts'
import { createItem, exportItem, getItem, getPipeline, listChannels, saveItem, setItemStage } from '../../src/channels/service.ts'
import { listSkillHints, readSkillDocument } from '../../src/core/skills.ts'
import { removeOutboxFile } from '../../src/core/saveOutbox.ts'
import { loadOutbox, outboxDirectory } from '../../src/core/outbox.ts'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ARTICLES_DIR, channelItemsDir } from '../../src/paths.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { copyEn } from '../../web/src/lib/copy/en.ts'

const created: { kind: 'wechat' | 'outbox'; id: string; line?: 'x' | 'jike' }[] = []

afterEach(() => {
  for (const row of created.splice(0)) {
    if (row.kind === 'wechat') rmSync(path.join(ARTICLES_DIR, row.id), { recursive: true, force: true })
    else {
      const item = loadOutbox(outboxDirectory(row.line ?? 'x'), row.line ?? 'x').find((entry) => entry.id === row.id)
      if (item) removeOutboxFile(item)
    }
  }
})

test('说明很短，技能目录不含正文', () => {
  expect(MCP_INSTRUCTIONS).toContain('list_skills')
  expect(MCP_INSTRUCTIONS).toContain('get_skill')
  expect(MCP_INSTRUCTIONS).toContain('export_item')
  expect(MCP_INSTRUCTIONS).toContain('conflict')
  expect(MCP_INSTRUCTIONS).toContain('ship')
  expect(MCP_INSTRUCTIONS).toContain('nextAction')
  expect(MCP_INSTRUCTIONS.length).toBeLessThan(400)
  const hints = listSkillHints()
  const hint = hints.find((skill) => skill.name === 'wechat-article-demo')
  expect(hint && !('body' in hint)).toBe(true)
  expect(hint?.dir.startsWith('/')).toBe(false)
  const doc = readSkillDocument('wechat-article-demo')
  expect(doc.ok).toBe(true)
})

test('工具目录提供当前输入 Schema，不执行工具', async () => {
  const tools = await readMcpToolCatalog()
  expect(tools).toHaveLength(17)
  const save = tools.find((tool) => tool.name === 'save_item')
  expect(save?.inputSchema?.required).toEqual(
    expect.arrayContaining(['channel', 'id', 'patch', 'expectedRevision']),
  )
  expect(save?.annotations?.readOnlyHint).toBe(false)
  const start = tools.find((tool) => tool.name === 'start_ai_draft')
  expect(start?.inputSchema?.required).toEqual(expect.arrayContaining(['channel', 'id']))
  const progress = tools.find((tool) => tool.name === 'report_progress')
  expect((progress?.inputSchema?.properties?.step as { enum?: string[] } | undefined)?.enum).toEqual([
    'research', 'write', 'verify',
  ])
  expect(progress?.description).toContain('research（定题与取证）')
  const finish = tools.find((tool) => tool.name === 'finish_ai_draft')
  expect(finish?.inputSchema?.required).toEqual(expect.arrayContaining(['channel', 'id', 'status']))
  expect((finish?.inputSchema?.properties?.status as { enum?: string[] } | undefined)?.enum).toEqual([
    'completed', 'failed',
  ])
  expect(tools.every((tool) => !('structuredContent' in tool))).toBe(true)
  for (const tool of tools) {
    const properties = tool.inputSchema?.properties ?? {}
    const labels = copyZh.mcp.tools[tool.name as keyof typeof copyZh.mcp.tools]
    expect(labels, `缺少 ${tool.name} 的双语文案`).toBeTruthy()
    for (const [name, schema] of Object.entries(properties)) {
      const description = (schema as { description?: unknown }).description
      expect(typeof description, `${tool.name}.${name} 缺少 Schema 说明`).toBe('string')
      expect(description).toBeTruthy()
      expect(copyZh.mcp.toolParameterHelp(tool.name, name, String(description))).toBe(description)
      const english = copyEn.mcp.toolParameterHelp(tool.name, name, String(description))
      expect(english, `缺少 ${tool.name}.${name} 的英文说明`).toBeTruthy()
      expect(english).not.toMatch(/[\u3400-\u9fff]/)
    }
  }
})

test('每个平台都能发现自己的发布记录结构和阶段转换', () => {
  const channels = listChannels()
  expect(channels.ok).toBe(true)
  if (!channels.ok) return
  for (const channel of channels.data) {
    const ship = channel.fieldSpecs.find((field) => field.name === 'ship')
    expect(ship, channel.id).toBeTruthy()
    expect(ship?.example, channel.id).toHaveProperty(channel.outlets[0]!)
    expect(ship?.note, channel.id).toContain('url')
    expect(ship?.note, channel.id).toContain('stats')
    expect(ship?.note, channel.id).toContain('metrics')
    const pipeline = getPipeline(channel.id)
    expect(pipeline.ok, channel.id).toBe(true)
    if (!pipeline.ok) continue
    const data = pipeline.data as {
      transitions: Record<string, string[]>
      fieldSpecs: { name: string; example?: unknown }[]
    }
    expect(data.transitions.draft).toContain('review')
    expect(data.fieldSpecs.find((field) => field.name === 'ship')?.example).toEqual(ship?.example)
  }
})

test('16 个平台的创建和读取详情都带唯一的 ship 规范', async () => {
  const channels = listChannels()
  expect(channels.ok).toBe(true)
  if (!channels.ok) return
  expect(channels.data).toHaveLength(16)
  for (const channel of channels.data) {
    const createdItem = await createItem(channel.id, '详情字段规范测试')
    expect(createdItem.ok, `${channel.id}: ${createdItem.ok ? '' : createdItem.error.message}`).toBe(true)
    if (!createdItem.ok) continue
    try {
      for (const detail of [createdItem, getItem(channel.id, createdItem.data.id)]) {
        expect(detail.ok, `${channel.id}: ${detail.ok ? '' : detail.error.code + ' ' + detail.error.message}`).toBe(true)
        if (!detail.ok) continue
        const ships = detail.data.fieldSpecs.filter((field) => field.name === 'ship')
        expect(ships, channel.id).toHaveLength(1)
        expect(ships[0]?.example, channel.id).toHaveProperty(channel.outlets[0]!)
      }
    } finally {
      rmSync(path.join(channelItemsDir(channel.id), createdItem.data.id), { recursive: true, force: true })
    }
  }
})

test('未知渠道不会落到公众号', async () => {
  const missing = await createItem('nope', '不会写成稿')
  expect(missing.ok).toBe(false)
  if (!missing.ok) expect(missing.error.code).toBe('unknown_channel')
})

test('公众号空稿可以创建，缺封面也能进入审校，但不能导出', async () => {
  const createdItem = await createItem('wechat', '接入测试')
  expect(createdItem.ok).toBe(true)
  if (!createdItem.ok) return
  created.push({ kind: 'wechat', id: createdItem.data.id })
  expect(createdItem.data.readiness.items.some((item) => item.id === 'cover' && !item.done)).toBe(true)
  expect(createdItem.data.content.cover).toBeNull()
  const review = await setItemStage('wechat', createdItem.data.id, 'review', createdItem.data.revision)
  expect(review.ok).toBe(true)
  const blocked = exportItem('wechat', createdItem.data.id)
  expect(blocked.ok).toBe(false)
  if (!blocked.ok) expect(blocked.error.code).toBe('export_blocked')
})

test('保存带上过期修订号会冲突', async () => {
  const createdItem = await createItem('wechat', '修订测试')
  expect(createdItem.ok).toBe(true)
  if (!createdItem.ok) return
  created.push({ kind: 'wechat', id: createdItem.data.id })
  const first = await saveItem('wechat', createdItem.data.id, { digest: '第一稿' }, createdItem.data.revision)
  expect(first.ok).toBe(true)
  const stale = await saveItem('wechat', createdItem.data.id, { digest: '第二稿' }, createdItem.data.revision)
  expect(stale.ok).toBe(false)
  if (!stale.ok) expect(stale.error.code).toBe('conflict')
})

test('非法字段被拒绝，渠道列表含抖音出口', async () => {
  const channels = listChannels()
  expect(channels.ok).toBe(true)
  if (!channels.ok) return
  const douyin = channels.data.find((row) => row.id === 'douyin')
  expect(douyin?.outlets).toEqual(['douyin'])
  const channelsLine = channels.data.find((row) => row.id === 'wechat-channels')
  expect(channelsLine?.outlets).toEqual(['wechat-channels'])
  const createdItem = await createItem('x', '短帖', { cover: 'nope' })
  expect(createdItem.ok).toBe(false)
  if (!createdItem.ok) expect(createdItem.error.code).toBe('invalid_patch')
  expect(channels.data.map((row) => row.id)).toEqual([...channels.data.map((row) => row.id)].sort())
})

test('MCP 详情只返回当前平台声明的内容字段', async () => {
  const createdItem = await createItem('x', '字段投影', { body: '正文' })
  expect(createdItem.ok, createdItem.ok ? '' : createdItem.error.message).toBe(true)
  if (!createdItem.ok) return
  created.push({ kind: 'outbox', id: createdItem.data.id, line: 'x' })
  const item = loadOutbox(outboxDirectory('x'), 'x').find((row) => row.id === createdItem.data.id)
  if (!item) throw new Error('找不到测试稿')
  const source = JSON.parse(readFileSync(item.sourcePath, 'utf8')) as Record<string, unknown>
  writeFileSync(item.sourcePath, JSON.stringify({ ...source, body: '正文', tags: ['残留标签'], summary: '残留摘要', location: '杭州' }))
  const detail = getItem('x', item.id)
  expect(detail.ok, detail.ok ? '' : detail.error.message).toBe(true)
  if (!detail.ok) return
  expect(detail.data.content.body).toBe('正文')
  expect(detail.data.content).not.toHaveProperty('tags')
  expect(detail.data.content).not.toHaveProperty('summary')
  expect(detail.data.content).not.toHaveProperty('location')
})

test('短帖进入审校后可以只读导出，起草只返回预览', async () => {
  const createdItem = await createItem('x', '短帖导出', { body: '周三前给大纲，周五对齐一次。' })
  expect(createdItem.ok).toBe(true)
  if (!createdItem.ok) return
  created.push({ kind: 'outbox', id: createdItem.data.id, line: 'x' })
  const preview = exportItem('x', createdItem.data.id)
  expect(preview.ok).toBe(true)
  if (preview.ok) expect(preview.data).toEqual({ preview: true, channel: 'x', id: createdItem.data.id })
  const review = await setItemStage('x', createdItem.data.id, 'review', createdItem.data.revision)
  expect(review.ok, review.ok ? '' : review.error.message).toBe(true)
  if (!review.ok) return
  const exported = exportItem('x', createdItem.data.id)
  expect(exported.ok).toBe(true)
  if (!exported.ok || !('format' in exported.data)) return
  expect(exported.data.format).toBe('text')
  expect(exported.data.text).toContain('周三前给大纲')
  expect(exported.data).not.toHaveProperty('script')
})

test('即刻按片段顺序导出文字和话题，不含管理标题', async () => {
  const channels = listChannels()
  if (!channels.ok) return
  const jike = channels.data.find((row) => row.id === 'jike')
  expect(jike?.fieldSpecs.map((field) => field.name)).toContain('segments')
  const createdItem = await createItem('jike', '内部管理名称', { segments: [{ type: 'text', text: '第一段' }, { type: 'topic', topic: '独立开发' }, { type: 'text', text: '第二段' }] })
  expect(createdItem.ok, createdItem.ok ? '' : createdItem.error.message).toBe(true)
  if (!createdItem.ok) return
  created.push({ kind: 'outbox', id: createdItem.data.id, line: 'jike' })
  const review = await setItemStage('jike', createdItem.data.id, 'review', createdItem.data.revision)
  expect(review.ok).toBe(true)
  const exported = exportItem('jike', createdItem.data.id)
  expect(exported.ok).toBe(true)
  if (!exported.ok || !('text' in exported.data)) return
  expect(exported.data.text).toBe('第一段\n\n#独立开发\n\n第二段')
  expect(exported.data.text).not.toContain('内部管理名称')
})

test('起草导出只返回预览，不改稿件', async () => {
  const createdItem = await createItem('wechat', '导出测试')
  expect(createdItem.ok).toBe(true)
  if (!createdItem.ok) return
  created.push({ kind: 'wechat', id: createdItem.data.id })
  const blocked = exportItem('wechat', createdItem.data.id)
  expect(blocked.ok).toBe(true)
  if (blocked.ok) expect(blocked.data).toEqual({ preview: true, channel: 'wechat', id: createdItem.data.id })
  const again = getItem('wechat', createdItem.data.id)
  expect(again.ok).toBe(true)
  if (again.ok) expect(again.data.stage).toBe('draft')
})

test('HTTP 能列出工具并读到 health', async () => {
  const server = await startMcpHttp({ port: 0 })
  try {
    {
      const anonymous = await fetch(new URL('/health', server.url))
      expect(anonymous.status).toBe(401)
      const wrong = await fetch(new URL('/health', server.url), {
        headers: { authorization: 'Bearer wrong-token' },
      })
      expect(wrong.status).toBe(401)
      const authorized = await fetch(new URL('/health', server.url), {
        headers: { authorization: `Bearer ${process.env.ONEBIS_MCP_TOKEN}` },
      })
      expect(authorized.status).toBe(200)
      await authorized.arrayBuffer()
    }

    const client = new Client({ name: 'onebis-test', version: '0.0.0' }, { versionNegotiation: { mode: 'auto' } })
    await client.connect(new StreamableHTTPClientTransport(new URL(server.url), {
      requestInit: { headers: { authorization: `Bearer ${process.env.ONEBIS_MCP_TOKEN}` } },
    }))
    const listed = await client.listTools()
    const names = listed.tools.map((tool) => tool.name)
    expect(names).toEqual([
      'list_skills',
      'get_skill',
      'health',
      'list_channels',
      'list_items',
      'get_item',
      'create_item',
      'save_item',
      'check_item',
      'get_pipeline',
      'set_stage',
      'put_artifact',
      'get_artifact',
      'start_ai_draft',
      'report_progress',
      'finish_ai_draft',
      'export_item',
    ])
    const actualTools = new Map(listed.tools.map((tool) => [tool.name, tool]))
    for (const copy of [copyZh.mcp, copyEn.mcp]) {
      expect(Object.keys(copy.tools).sort()).toEqual([...names].sort())
      for (const [id, labels] of Object.entries(copy.tools)) {
        expect(labels.label).toBeTruthy()
        expect(labels.desc).toBeTruthy()
        expect(actualTools.has(id)).toBe(true)
      }
    }
    const health = await client.callTool({ name: 'health', arguments: {} })
    expect(health.isError).not.toBe(true)
    const conflictItem = await createItem('wechat', 'MCP 冲突返回')
    expect(conflictItem.ok).toBe(true)
    if (conflictItem.ok) {
      created.push({ kind: 'wechat', id: conflictItem.data.id })
      const updated = await saveItem('wechat', conflictItem.data.id, { digest: '最新摘要' }, conflictItem.data.revision)
      expect(updated.ok).toBe(true)
      const conflict = await client.callTool({
        name: 'save_item',
        arguments: {
          channel: 'wechat',
          id: conflictItem.data.id,
          patch: { digest: '过期摘要' },
          expectedRevision: conflictItem.data.revision,
        },
      })
      expect(conflict.isError).toBe(true)
      const structured = conflict.structuredContent as {
        error?: { code?: string; revision?: string }
      }
      expect(structured.error?.code).toBe('conflict')
      expect(structured.error?.revision).toBe(updated.ok ? updated.data.revision : '')
    }
    const healthResponse = await fetch(new URL('/health', server.url), {
      headers: { authorization: `Bearer ${process.env.ONEBIS_MCP_TOKEN}` },
    })
    const healthBody = (await healthResponse.json()) as { clients: { name: string }[] }
    expect(healthBody.clients.some((row) => row.name === 'onebis-test')).toBe(true)
    await client.close()
  } finally {
    await server.close()
  }
})

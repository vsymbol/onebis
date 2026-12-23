// @vitest-environment happy-dom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { McpToolCatalogEntry } from '../../web/src/lib/http.ts'
import { McpPage } from '../../web/src/pages/Mcp.tsx'
import { renderWithProviders } from './helpers/render.tsx'
import { server } from './helpers/server.ts'

type McpState = {
  state: 'stopped' | 'starting' | 'ready' | 'error'
  error: string
  pid: number | null
  endpoint?: string
  latencyMs?: number | null
  health: {
    version?: string
    port?: number
    contentRoot?: string
    channelCount?: number
    protocolVersions?: string[]
    warnings?: string[]
    startedAt?: string
    clients?: Array<{ name: string; version: string | null; host: string; lastSeen: number }>
  } | null
}

const readyState: McpState = {
  state: 'ready',
  error: '',
  pid: 4321,
  endpoint: 'http://127.0.0.1:37821/mcp',
  latencyMs: 36,
  health: {
    version: '0.1.0-test',
    port: 37821,
    contentRoot: '/tmp/onebis-content',
    channelCount: 16,
    protocolVersions: ['2025-06-18', '2025-03-26'],
    warnings: [],
    startedAt: '2026-12-23T00:00:00.000Z',
    clients: [{ name: 'cursor', version: '1.0', host: 'cursor', lastSeen: Date.now() }],
  },
}

const toolsFixture: McpToolCatalogEntry[] = [
  {
    name: 'health',
    title: '服务自检',
    description: '返回服务状态',
    annotations: { readOnlyHint: true },
  },
  {
    name: 'list_items',
    title: '列出稿件',
    description: '按平台、阶段和关键词列出稿件',
    inputSchema: {
      properties: {
        stage: {
          description: '按阶段筛选',
          anyOf: [{ type: 'string', enum: ['draft', 'review', 'published'] }, { type: 'null' }],
        },
        limit: { type: 'integer', description: '最多返回条数' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'save_item',
    title: '保存稿件',
    description: '核对修订号后保存正文修改',
    inputSchema: {
      properties: {
        expectedRevision: { type: 'string', description: '稿件当前修订号' },
        title: { type: 'string', description: '标题' },
      },
      required: ['expectedRevision'],
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: 'list_channels',
    title: '列出平台',
    description: '返回平台与导出格式',
    annotations: { readOnlyHint: true },
  },
  {
    name: 'list_skills',
    title: '列出技能',
    description: '列出技能与范围',
    annotations: { readOnlyHint: true },
  },
  {
    name: 'get_artifact',
    title: '读取附件',
    description: '读取笔记或审校记录',
    annotations: { readOnlyHint: true },
  },
]

function serveMcp() {
  let state = readyState
  const requests: Array<{ path: string; body?: unknown; method: string }> = []
  server.use(
    http.get('/api/mcp', () => HttpResponse.json(state)),
    http.get('/api/mcp/tools', () => HttpResponse.json({ tools: toolsFixture })),
    http.get('/api/mcp/config', ({ request }) => {
      const url = new URL(request.url)
      requests.push({ method: 'GET', path: `/api/mcp/config?${url.searchParams.toString()}` })
      return HttpResponse.json({
        text: `# ${url.searchParams.get('host')} ${url.searchParams.get('transport')} config`,
      })
    }),
    http.post('/api/mcp/stop', () => {
      requests.push({ method: 'POST', path: '/api/mcp/stop' })
      state = { ...readyState, state: 'stopped', pid: null, latencyMs: null, health: null }
      return HttpResponse.json(state)
    }),
    http.post('/api/mcp/start', () => {
      requests.push({ method: 'POST', path: '/api/mcp/start' })
      state = readyState
      return HttpResponse.json(state)
    }),
    http.post('/api/mcp/restart', () => {
      requests.push({ method: 'POST', path: '/api/mcp/restart' })
      state = readyState
      return HttpResponse.json(state)
    }),
    http.post('/api/mcp/doctor', () => {
      requests.push({ method: 'POST', path: '/api/mcp/doctor' })
      return HttpResponse.json({
        ok: true,
        checks: [
          { name: 'health', ok: true, detail: '服务响应正常' },
          { name: 'dist', ok: true, detail: 'dist/mcp.js 为最新构建' },
          { name: 'http', ok: true, detail: '两种协议握手通过' },
          { name: 'bridge', ok: true, detail: 'stdio 桥接转发成功' },
        ],
      })
    }),
  )
  return { requests, state: () => state }
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('studio-locale', 'zh')
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

test('MCP 控制台加载服务、筛选工具、切换宿主配置、启停服务与四项自检', async () => {
  const user = userEvent.setup()
  const api = serveMcp()
  renderWithProviders(<McpPage />)

  expect(await screen.findByRole('heading', { name: 'MCP 服务与接入', exact: true })).toBeTruthy()
  expect(document.querySelectorAll('.mcp-host-row')).toHaveLength(13)
  expect(screen.getAllByText('正常运行').length).toBeGreaterThan(0)
  expect(screen.getByText('本机 MCP 服务正在运行，已提供 13 类客户端的接入配置')).toBeTruthy()
  expect(await screen.findByText('# cursor http config')).toBeTruthy()

  const rail = screen.getByRole('complementary', { name: 'MCP 接口' })
  await user.click(within(rail).getByRole('button', { name: /^稿件 / }))
  expect(document.querySelectorAll('.capability-rail .skills-item')).toHaveLength(2)
  const search = screen.getByRole('searchbox', { name: '搜索工具' })
  await user.type(search, 'save_item')
  expect(document.querySelectorAll('.capability-rail .skills-item')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: /保存稿件/ }))

  const workspace = screen.getByRole('region', { name: '输入参数' })
  expect(workspace.textContent).toContain('保存稿件')
  const table = workspace.querySelector('.mcp-parameter-table') as HTMLElement
  expect(table.textContent).toContain('expectedRevision')
  expect(table.textContent).toContain('必填')
  expect(table.textContent).toContain('title')
  expect(workspace.querySelector('.mcp-tool-example .mcp-code')?.textContent).toContain('"name": "save_item"')
  expect(screen.getByText('工具属性')).toBeTruthy()

  await user.type(search, '{Backspace>9/}')
  await user.type(search, 'list_items')
  await user.click(screen.getByRole('button', { name: /列出稿件/ }))
  const listTable = document.querySelector('.mcp-parameter-table') as HTMLElement
  expect(listTable.textContent).toContain('draft | review | published')
  expect(listTable.textContent).not.toContain('null')
  expect(document.querySelector('.mcp-tool-example .mcp-code')?.textContent).not.toContain('"stage"')

  await user.click(screen.getByRole('button', { name: /^Codex/ }))
  expect(await screen.findByRole('complementary', { name: 'Codex · 接入向导' })).toBeTruthy()
  expect(await screen.findByText('# codex http config')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'stdio 桥接' }))
  expect(await screen.findByText('# codex stdio config')).toBeTruthy()
  expect(api.requests).toContainEqual({ method: 'GET', path: '/api/mcp/config?host=codex&transport=stdio' })

  await user.click(screen.getByRole('button', { name: '检查', exact: true }))
  await waitFor(() => expect(document.querySelectorAll('.mcp-check-item')).toHaveLength(4))
  expect(screen.getByRole('complementary', { name: 'Onebis 本机服务诊断' })).toBeTruthy()
  expect(document.querySelector('.mcp-check-list')?.textContent).toContain('stdio 桥接转发成功')
  expect(api.requests).toContainEqual({ method: 'POST', path: '/api/mcp/doctor' })

  await user.click(screen.getByRole('button', { name: '停止服务' }))
  expect(await screen.findByRole('button', { name: '启动服务' })).toBeTruthy()
  expect(api.state().state).toBe('stopped')
  await user.click(screen.getByRole('button', { name: '启动服务' }))
  await waitFor(() => expect(api.state().state).toBe('ready'))
  expect(await screen.findByRole('button', { name: '停止服务' })).toBeTruthy()
  expect(api.requests.map((r) => r.path)).toEqual(
    expect.arrayContaining(['/api/mcp/stop', '/api/mcp/start']),
  )
})

test('工具目录读取失败时页内提示并可重试恢复', async () => {
  const user = userEvent.setup()
  let failed = false
  server.use(
    http.get('/api/mcp', () => HttpResponse.json(readyState)),
    http.get('/api/mcp/config', () => HttpResponse.json({ text: 'config' })),
    http.get('/api/mcp/tools', () => {
      if (!failed) {
        failed = true
        return HttpResponse.json({ error: '目录读取失败' }, { status: 500 })
      }
      return HttpResponse.json({ tools: toolsFixture })
    }),
  )
  renderWithProviders(<McpPage />)

  expect(await screen.findByText(/工具参数暂时读取失败/)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '重试' }))
  await waitFor(() => expect(document.querySelectorAll('.capability-rail .skills-item')).toHaveLength(6))
})

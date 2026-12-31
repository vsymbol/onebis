// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import type { LlmPayload } from '../../web/src/lib/http.ts'
import { LlmPage } from '../../web/src/pages/Llm.tsx'
import { renderWithProviders } from './helpers/render.tsx'
import { server } from './helpers/server.ts'

// happy-dom 不会因点击 submit 按钮触发隐式表单提交，直接派发 submit 事件走真实 onSubmit。
function submit(button: HTMLButtonElement) {
  if (!button.form) throw new Error('Button is not inside a form')
  fireEvent.submit(button.form)
}

const pluginChoices: LlmPayload['plugins'] = [
  { id: 'a', label: '轻量模型', model: 'Qwen3-4B', quant: 'Q4_K_M', diskGb: 2.2 },
  { id: 'b', label: '场景二', model: 'Qwen3-8B', quant: 'Q5_K_M', diskGb: 4.8 },
]

function llmFixture(overrides: Partial<LlmPayload> = {}): LlmPayload {
  return {
    phase: 'ready',
    line: '就绪',
    pluginLine: '就绪',
    pluginDetail: '模型已载入内存，可以生成',
    error: null,
    identity: {
      id: 'a',
      hub: 'mlx-community/Qwen3-4B',
      pluginModel: 'Qwen3-4B',
      quant: 'Q4_K_M',
      diskGb: 2.2,
      host: '127.0.0.1',
      port: 18080,
    },
    usage: {
      window: '今天 00:00 起',
      requests: 3,
      promptTokens: 1200,
      completionTokens: 480,
      last: { tokensPerSec: 42.5, durationMs: 1200 },
    },
    idleUntil: null,
    loadingSince: null,
    writingKind: null,
    endpoint: {
      source: 'plugin',
      pluginId: 'a',
      remoteId: null,
      baseUrl: 'http://127.0.0.1:18080/v1',
      model: 'Qwen3-4B',
      apiKeySet: false,
      remotes: [],
    },
    write: { temperature: null, maxTokens: 4096 },
    idleMinutes: 15,
    plugins: pluginChoices,
    ...overrides,
  }
}

function serveLlm(initial = llmFixture()) {
  let current = initial
  const requests: Array<{ path: string; body?: unknown; method: string }> = []
  const pluginFor = (id: string) => pluginChoices.find((item) => item.id === id) ?? pluginChoices[0]!
  const withEndpoint = (patch: Record<string, unknown>) => {
    const source = (patch.source as 'plugin' | 'remote' | undefined) ?? current.endpoint.source
    const remotes = current.endpoint.remotes
    const pluginId = (patch.pluginId as string | undefined) ?? current.endpoint.pluginId
    const nextRemotes = remotes.map((remote) =>
      remote.id === (patch.remoteId as string | undefined) && patch.clearKey
        ? { ...remote, apiKeySet: false }
        : remote,
    )
    let endpoint = current.endpoint
    if (source === 'remote') {
      const remoteId = (patch.remoteId as string | undefined) ?? current.endpoint.remoteId ?? remotes[0]?.id ?? null
      const remote = nextRemotes.find((item) => item.id === remoteId) ?? nextRemotes[0]
      if (remote) {
        endpoint = {
          ...endpoint,
          source: 'remote',
          remoteId: remote.id,
          baseUrl: remote.baseUrl,
          model: remote.model,
          apiKeySet: remote.apiKeySet,
          remotes: nextRemotes,
        }
      }
    } else {
      const plugin = pluginFor(pluginId)
      endpoint = {
        ...endpoint,
        source: 'plugin',
        pluginId,
        remoteId: null,
        baseUrl: `http://127.0.0.1:18080/v1`,
        model: plugin.model,
        apiKeySet: false,
        remotes: nextRemotes,
      }
    }
    const write =
      patch.temperature !== undefined || patch.maxTokens !== undefined
        ? {
            temperature: patch.temperature !== undefined ? (patch.temperature as number | null) : current.write.temperature,
            maxTokens: (patch.maxTokens as number | undefined) ?? current.write.maxTokens,
          }
        : current.write
    const idleMinutes = (patch.idleMinutes as number | undefined) ?? current.idleMinutes
    current = { ...current, endpoint, write, idleMinutes }
  }

  server.use(
    http.get('/api/llm', () => HttpResponse.json(current)),
    http.post('/api/llm/test', async ({ request }) => {
      const body = await request.json().catch(() => ({}))
      requests.push({ method: 'POST', path: '/api/llm/test', body })
      return HttpResponse.json({ ...current, ok: true, message: '握手成功' })
    }),
    http.post('/api/llm/start', () => {
      requests.push({ method: 'POST', path: '/api/llm/start' })
      current = { ...current, phase: 'ready', error: null }
      return HttpResponse.json(current)
    }),
    http.post('/api/llm/stop', () => {
      requests.push({ method: 'POST', path: '/api/llm/stop' })
      current = { ...current, phase: 'unloaded', idleUntil: null }
      return HttpResponse.json(current)
    }),
    http.post('/api/llm/endpoint', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      requests.push({ method: 'POST', path: '/api/llm/endpoint', body })
      withEndpoint(body)
      return HttpResponse.json(current)
    }),
    http.post('/api/llm/remotes', async ({ request }) => {
      const body = (await request.json()) as { name: string; baseUrl: string; model: string; apiKey?: string }
      requests.push({ method: 'POST', path: '/api/llm/remotes', body })
      const remote = {
        id: 'r1',
        name: body.name,
        baseUrl: body.baseUrl,
        model: body.model,
        apiKeySet: Boolean(body.apiKey),
      }
      current = {
        ...current,
        endpoint: {
          ...current.endpoint,
          remotes: [...current.endpoint.remotes, remote],
        },
      }
      withEndpoint({ source: 'remote', remoteId: 'r1' })
      return HttpResponse.json(current)
    }),
    http.patch('/api/llm/remotes/:id', async ({ request, params }) => {
      const body = (await request.json()) as {
        name?: string
        baseUrl?: string
        model?: string
        clearKey?: boolean
      }
      requests.push({ method: 'PATCH', path: `/api/llm/remotes/${String(params.id)}`, body })
      current = {
        ...current,
        endpoint: {
          ...current.endpoint,
          remotes: current.endpoint.remotes.map((remote) =>
            remote.id === params.id
              ? {
                  ...remote,
                  name: body.name ?? remote.name,
                  baseUrl: body.baseUrl ?? remote.baseUrl,
                  model: body.model ?? remote.model,
                  apiKeySet: body.clearKey ? false : remote.apiKeySet,
                }
              : remote,
          ),
        },
      }
      withEndpoint({ source: 'remote', remoteId: String(params.id) })
      return HttpResponse.json(current)
    }),
    http.delete('/api/llm/remotes/:id', ({ params }) => {
      requests.push({ method: 'DELETE', path: `/api/llm/remotes/${String(params.id)}` })
      current = {
        ...current,
        endpoint: {
          ...current.endpoint,
          remotes: current.endpoint.remotes.filter((remote) => remote.id !== params.id),
        },
      }
      withEndpoint({ source: 'plugin', pluginId: 'b' })
      return HttpResponse.json(current)
    }),
  )
  return { requests, current: () => current }
}

test('模型页支持连接测试、写稿参数与空闲释放保存、启停本机模型并切换本机模型', async () => {
  const user = userEvent.setup()
  const api = serveLlm()
  renderWithProviders(<LlmPage />)

  expect(await screen.findByRole('heading', { name: '模型', exact: true, level: 1 })).toBeTruthy()
  const rail = screen.getByRole('complementary', { name: '模型接口' })
  expect(rail.textContent).toContain('轻量模型')
  expect(rail.textContent).toContain('场景二')
  expect(screen.getAllByText('http://127.0.0.1:18080/v1').length).toBeGreaterThan(0)
  expect(screen.getAllByText('Q4_K_M · 约 2.2 GB').length).toBeGreaterThan(0)

  const connection = screen.getByRole('region', { name: '连接方式' })
  await user.click(within(connection).getByRole('button', { name: '测试连接' }))
  expect(await screen.findByText('连接测试：握手成功')).toBeTruthy()
  expect(api.requests.some((item) => item.path === '/api/llm/test')).toBe(true)

  const temperature = screen.getByRole('spinbutton', { name: '温度' }) as HTMLInputElement
  await user.clear(temperature)
  await user.type(temperature, '0.7')
  const maxTokens = screen.getByRole('spinbutton', { name: '最大输出 Token' }) as HTMLInputElement
  await user.clear(maxTokens)
  await user.type(maxTokens, '2048')
  const saveBtn = within(connection).getByRole('button', { name: '保存' }) as HTMLButtonElement
  expect(saveBtn.disabled).toBe(false)
  submit(saveBtn)
  await waitFor(() =>
    expect(api.requests).toContainEqual({
      method: 'POST',
      path: '/api/llm/endpoint',
      body: { source: 'plugin', temperature: 0.7, maxTokens: 2048 },
    }),
  )

  const idle = screen.getByLabelText('空闲后释放') as HTMLInputElement
  await user.clear(idle)
  await user.type(idle, '30')
  const idleSave = within(screen.getByRole('region', { name: '当前接口' })).getByRole('button', { name: '保存' }) as HTMLButtonElement
  expect(idleSave.disabled).toBe(false)
  submit(idleSave)
  await waitFor(() =>
    expect(api.requests).toContainEqual({
      method: 'POST',
      path: '/api/llm/endpoint',
      body: { source: 'plugin', idleMinutes: 30 },
    }),
  )

  await user.click(screen.getByRole('button', { name: '释放模型' }))
  expect(await screen.findByRole('button', { name: '加载模型' })).toBeTruthy()
  expect(api.current().phase).toBe('unloaded')
  await user.click(screen.getByRole('button', { name: '加载模型' }))
  await waitFor(() => expect(api.current().phase).toBe('ready'))
  expect(api.requests.map((r) => r.path)).toEqual(expect.arrayContaining(['/api/llm/stop', '/api/llm/start']))

  await user.click(within(rail).getByRole('button', { name: /场景二/ }))
  await waitFor(() => expect(api.current().endpoint.pluginId).toBe('b'))
  expect(api.requests).toContainEqual({
    method: 'POST',
    path: '/api/llm/endpoint',
    body: { source: 'plugin', pluginId: 'b' },
  })
  expect(screen.getAllByText('Q5_K_M · 约 4.8 GB').length).toBeGreaterThan(0)
})

test('外部接口可新增、测试、编辑清除密钥并确认删除，删除后回到本机模型', async () => {
  const user = userEvent.setup()
  const api = serveLlm()
  renderWithProviders(<LlmPage />)
  await screen.findByRole('heading', { name: '模型', exact: true, level: 1 })
  const rail = screen.getByRole('complementary', { name: '模型接口' })

  await user.click(screen.getByRole('button', { name: '添加外部接口' }))
  const dialog = await screen.findByRole('dialog', { name: '添加外部接口' })
  await user.type(within(dialog).getByLabelText('连接名称'), 'DeepSeek 写作')
  await user.type(within(dialog).getByLabelText('接口地址'), 'https://api.deepseek.com/v1')
  await user.type(within(dialog).getByLabelText('模型名称'), 'deepseek-chat')
  await user.type(within(dialog).getByLabelText('API 密钥'), 'sk-local-test')
  await user.click(within(dialog).getByRole('button', { name: '测试连接' }))
  expect(await within(dialog).findByText('连接测试：握手成功')).toBeTruthy()
  await user.click(within(dialog).getByRole('button', { name: '保存并使用' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(api.requests).toContainEqual({
    method: 'POST',
    path: '/api/llm/remotes',
    body: {
      name: 'DeepSeek 写作',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      apiKey: 'sk-local-test',
    },
  })

  expect(rail.textContent).toContain('DeepSeek 写作')
  const connection = screen.getByRole('region', { name: '连接方式' })
  expect(connection.textContent).toContain('DeepSeek 写作')
  expect(connection.textContent).toContain('已保存')

  await user.click(within(connection).getByRole('button', { name: '编辑连接' }))
  const edit = await screen.findByRole('dialog', { name: '编辑 DeepSeek 写作' })
  expect((within(edit).getByLabelText('连接名称') as HTMLInputElement).value).toBe('DeepSeek 写作')
  await user.click(within(edit).getByRole('checkbox', { name: '清除已保存的密钥' }))
  await user.click(within(edit).getByRole('button', { name: '保存' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(api.requests).toContainEqual({
    method: 'PATCH',
    path: '/api/llm/remotes/r1',
    body: { name: 'DeepSeek 写作', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', clearKey: true },
  })
  expect(connection.textContent).toContain('尚未设置')

  await user.click(within(connection).getByRole('button', { name: '删除连接' }))
  const confirm = await screen.findByRole('alertdialog', { name: '删除“DeepSeek 写作”？' })
  expect(within(confirm).getByText(/这条连接的地址、模型设置和已保存密钥都会从本机删除/)).toBeTruthy()
  await user.click(within(confirm).getByRole('button', { name: '删除连接' }))
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  expect(api.requests).toContainEqual({ method: 'DELETE', path: '/api/llm/remotes/r1' })
  expect(rail.textContent).not.toContain('DeepSeek 写作')
  expect(screen.getByText(/Qwen3-8B/)).toBeTruthy()
})

test('模型加载失败时显示服务端错误，重新加载可从失败恢复', async () => {
  const user = userEvent.setup()
  let current = llmFixture({ phase: 'failed', error: '上次加载失败' })
  let failStart = true
  server.use(
    http.get('/api/llm', () => HttpResponse.json(current)),
    http.post('/api/llm/start', () => {
      if (failStart) {
        failStart = false
        return HttpResponse.json({ error: '内存不足，无法加载模型' }, { status: 500 })
      }
      current = { ...current, phase: 'ready', error: null }
      return HttpResponse.json(current)
    }),
  )
  renderWithProviders(<LlmPage />)

  expect(await screen.findByText('上次加载失败')).toBeTruthy()
  const load = screen.getByRole('button', { name: '加载模型' })
  await user.click(load)
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', '内存不足，无法加载模型')
  expect(current.phase).toBe('failed')

  await user.click(screen.getByRole('button', { name: '加载模型' }))
  await waitFor(() => expect(current.phase).toBe('ready'))
  expect(screen.queryByRole('alert')).toBeNull()
})

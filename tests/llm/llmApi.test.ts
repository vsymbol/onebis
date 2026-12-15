import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { generateLlmSse, handleLlmApi, messageJobsForGenerate, messagesForGenerate } from '../../src/llm/api.ts'
import type { LlmRuntime, LlmView } from '../../src/llm/runtime.ts'
import type { LlmGenerateHandlers } from '../../src/llm/status.ts'
import type { GenerateJob, LlmGenerateResult } from '../../src/llm/runtime.ts'

const writer = readFileSync(fileURLToPath(new URL('../../src/llm/writer.md', import.meta.url)), 'utf8')

function view(phase: LlmView['phase'] = 'unloaded'): LlmView {
  return {
    phase,
    line: phase === 'ready' ? '就绪' : '未加载',
    pluginLine: phase === 'ready' ? '就绪' : '未加载',
    pluginDetail: phase === 'ready' ? '模型已在内存中，可以生成' : '选择“加载”，把模型载入内存，完成后即可生成',
    error: null,
    identity: { id: 'fake', hub: 'fake/model', pluginModel: 'fake', quant: '8bit', diskGb: 1, host: '127.0.0.1', port: 8801 },
    usage: {
      window: '11:32 至今',
      requests: 0,
      promptTokens: 0,
      completionTokens: 0,
      last: null,
    },
    idleUntil: null,
    loadingSince: null,
    writingKind: null,
    plugins: [],
    endpoint: {
      source: 'plugin',
      pluginId: 'qwen3-8b-mlx-8bit',
      baseUrl: 'http://127.0.0.1:8801/v1',
      model: 'fake',
      apiKeySet: false,
      remoteId: null,
      remotes: [],
    },
    write: { temperature: 0.7, maxTokens: 2048 },
    idleMinutes: 2,
  }
}

function stub(overrides: Partial<LlmRuntime> & { phase?: LlmView['phase'] } = {}): LlmRuntime {
  let phase = overrides.phase ?? 'unloaded'
  let stored = view(phase)
  return {
    start: async () => {
      phase = 'ready'
    },
    stop: async () => {
      phase = 'unloaded'
    },
    snapshot: async () => ({ ...view(phase), ...stored, phase, line: phase === 'ready' ? '就绪' : stored.line }),
    generate: async (_jobs: GenerateJob[], handlers: LlmGenerateHandlers): Promise<LlmGenerateResult> => {
      handlers.onStatus?.('generating')
      handlers.onReasoning?.('先看。')
      handlers.onDelta('本机')
      handlers.onDelta('模型')
      return { usage: { at: 1, promptTokens: 4, completionTokens: 2, durationMs: 20 }, truncated: [] }
    },
    saveEndpoint: async (patch) => {
      const usePlugin = patch.source === 'plugin'
      const remote = stored.endpoint.remotes.find((item) => item.id === patch.remoteId)
      if (!usePlugin && !remote && !patch.remoteId) throw new Error('请选择一个已保存的外部接口')
      stored = {
        ...view(phase),
        ...stored,
        endpoint: {
          ...stored.endpoint,
          source: patch.source,
          pluginId: patch.pluginId ?? stored.endpoint.pluginId,
          remoteId: patch.remoteId ?? stored.endpoint.remoteId,
          baseUrl: usePlugin ? 'http://127.0.0.1:8801/v1' : remote?.baseUrl ?? stored.endpoint.baseUrl,
          model: usePlugin ? 'fake' : remote?.model ?? stored.endpoint.model,
          apiKeySet: usePlugin ? false : remote?.apiKeySet ?? stored.endpoint.apiKeySet,
        },
        write: {
          temperature: patch.temperature !== undefined ? patch.temperature : stored.write.temperature,
          maxTokens: patch.maxTokens ?? stored.write.maxTokens,
        },
        idleMinutes: patch.idleMinutes ?? stored.idleMinutes,
        line: usePlugin ? (phase === 'ready' ? '就绪' : '未加载') : '',
      }
    },
    createRemote: async (input) => {
      const id = `remote-${stored.endpoint.remotes.length + 1}`
      const remote = {
        id,
        name: input.name,
        baseUrl: input.baseUrl,
        model: input.model,
        apiKeySet: Boolean(input.apiKey),
      }
      stored = {
        ...stored,
        endpoint: {
          ...stored.endpoint,
          source: 'remote',
          remoteId: id,
          baseUrl: remote.baseUrl,
          model: remote.model,
          apiKeySet: remote.apiKeySet,
          remotes: [...stored.endpoint.remotes, remote],
        },
      }
    },
    updateRemote: async (id, patch) => {
      const remotes = stored.endpoint.remotes.map((item) =>
        item.id === id
          ? {
              ...item,
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              ...(patch.baseUrl !== undefined ? { baseUrl: patch.baseUrl } : {}),
              ...(patch.model !== undefined ? { model: patch.model } : {}),
              apiKeySet: patch.clearKey ? false : item.apiKeySet || Boolean(patch.apiKey),
            }
          : item,
      )
      stored = {
        ...stored,
        endpoint: {
          ...stored.endpoint,
          remotes,
          ...(stored.endpoint.remoteId === id
            ? { ...remotes.find((item) => item.id === id), source: 'remote' as const }
            : {}),
        },
      }
    },
    deleteRemote: async (id) => {
      const deletingCurrent = stored.endpoint.remoteId === id
      stored = {
        ...stored,
        endpoint: {
          ...stored.endpoint,
          source: deletingCurrent ? 'plugin' : stored.endpoint.source,
          remoteId: deletingCurrent ? null : stored.endpoint.remoteId,
          remotes: stored.endpoint.remotes.filter((item) => item.id !== id),
        },
      }
    },
    testConnection: async (input) =>
      input?.baseUrl === ''
        ? { ok: false, message: '请填写接口地址' }
        : { ok: phase === 'ready', message: phase === 'ready' ? '已连通' : '本机模型尚未加载，请先选择“加载”，再测试连接' },
    ...overrides,
  }
}

function api(path: string, req?: { method?: string; body?: string }, runtime?: LlmRuntime) {
  return handleLlmApi(new URL(path, 'http://127.0.0.1'), req, runtime ?? stub())
}

test('查询、加载和释放走本机写作接口', async () => {
  const runtime = stub()
  const idle = await api('/api/llm', { method: 'GET' }, runtime)
  expect(idle?.status).toBe(200)
  expect(JSON.parse(idle?.body ?? '{}').phase).toBe('unloaded')
  const started = await api('/api/llm/start', { method: 'POST' }, runtime)
  expect(started?.status).toBe(200)
  expect(JSON.parse(started?.body ?? '{}').phase).toBe('ready')
  const stopped = await api('/api/llm/stop', { method: 'POST' }, runtime)
  expect(JSON.parse(stopped?.body ?? '{}').phase).toBe('unloaded')
})

test('加载失败时带上失败原因', async () => {
  const runtime = stub({
    start: async () => {
      throw new Error('模型文件尚未准备好')
    },
  })
  const r = await api('/api/llm/start', { method: 'POST' }, runtime)
  expect(r?.status).toBe(409)
  expect(JSON.parse(r?.body ?? '{}').error).toBe('模型文件尚未准备好')
})

test('试写和字段请求都能拼出对话', () => {
  const trial = messagesForGenerate(JSON.stringify({ prompt: '写一句。' }), writer)
  expect(trial[0]?.content).toBe(writer)
  expect(trial[1]?.content).toBe('写一句。')
  const field = messagesForGenerate(
    JSON.stringify({ stage: '初稿', field: '段落', currentText: '旧句。' }),
    writer,
  )
  expect(field[1]?.content ?? '').toMatch(/<current field="段落" stage="初稿"/)
  expect(field[1]?.content ?? '').toMatch(/<scheme name="理清">/)
})

test('字段请求按勾选方案各拼一份，共用前面的材料，只换 scheme', () => {
  const jobs = messageJobsForGenerate(
    JSON.stringify({
      stage: '定稿',
      field: '段落',
      currentText: '旧句。',
      schemes: ['clarify', 'shorten', 'explain'],
    }),
    writer,
  )
  expect(jobs.length).toBe(3)
  const users = jobs.map((job) => job.messages[1]?.content ?? '')
  expect(users[0] ?? '').toMatch(/<scheme name="理清">/)
  expect(users[1] ?? '').toMatch(/<scheme name="缩写">/)
  expect(users[2] ?? '').toMatch(/<scheme name="补解释">/)
  const prefix = (users[0] ?? '').split('<scheme')[0]
  expect(prefix.includes('<current')).toBeTruthy()
  expect(users.every((user) => user.startsWith(prefix))).toBe(true)
  expect(new Set(users).size).toBe(3)
})

test('空栏时改语病不发出请求；只勾选改语病则拒绝', () => {
  const jobs = messageJobsForGenerate(
    JSON.stringify({
      stage: '初稿',
      field: '标题',
      currentText: '',
      schemes: ['copyedit', 'clarify'],
    }),
    writer,
  )
  expect(jobs.length).toBe(1)
  expect(jobs[0]?.messages[1]?.content ?? '').toMatch(/<scheme name="理清">/)
  expect(() =>
    messageJobsForGenerate(
      JSON.stringify({
        stage: '初稿',
        field: '标题',
        currentText: '',
        schemes: ['copyedit'],
      }),
      writer,
    )).toThrow(/请选择适用于当前栏位的写作方式/)
  expect(() =>
    messageJobsForGenerate(
      JSON.stringify({
        stage: '初稿',
        field: '标题',
        currentText: '旧句。',
        schemes: [],
      }),
      writer,
    )).toThrow(/请选择适用于当前栏位的写作方式/)
})

test('字段请求带上作者要求和邻格', () => {
  const field = messagesForGenerate(
    JSON.stringify({
      stage: '定稿',
      field: '判断',
      currentText: '先确认。',
      instruction: '不超过两句。',
      neighbors: { before: '上一句。', after: '下一句。' },
    }),
    writer,
  )
  const user = field[1]?.content ?? ''
  expect(user).toMatch(/<request>\n不超过两句。/)
  expect(user).toMatch(/<before>\n上一句。/)
  expect(user).toMatch(/<after>\n下一句。/)
})

test('默认只写一份；按勾选方案份数并行写出', async () => {
  let jobs = 0
  const runtime = stub({
    generate: async (input, handlers) => {
      jobs = input.length
      handlers.onStatus?.('generating')
      handlers.onDelta('本机')
      return { usage: { at: 1, promptTokens: 1, completionTokens: 1, durationMs: 20 }, truncated: [] }
    },
  })
  await generateLlmSse(JSON.stringify({ stage: '定稿', field: '标题', currentText: '' }), runtime, () => {})
  expect(jobs).toBe(1)
  await generateLlmSse(
    JSON.stringify({ stage: '定稿', field: '标题', currentText: '', schemes: ['clarify', 'shorten', 'explain'] }),
    runtime,
    () => {},
  )
  expect(jobs).toBe(3)
})

test('保存写稿参数后快照带回温度和最长写出', async () => {
  const runtime = stub()
  const r = await api('/api/llm/endpoint', {
    method: 'POST',
    body: JSON.stringify({ source: 'plugin', temperature: 0.2, maxTokens: 512 }),
  }, runtime)
  expect(r?.status).toBe(200)
  const body = JSON.parse(r?.body ?? '{}') as { write: { temperature: number; maxTokens: number } }
  expect(body.write).toEqual({ temperature: 0.2, maxTokens: 512 })

  const cleared = await api('/api/llm/endpoint', {
    method: 'POST',
    body: JSON.stringify({ source: 'plugin', temperature: null }),
  }, runtime)
  expect(cleared?.status).toBe(200)
  expect(JSON.parse(cleared?.body ?? '{}').write).toEqual({ temperature: null, maxTokens: 512 })
})

test('保存空闲释放后快照带回分钟数', async () => {
  const runtime = stub()
  const r = await api('/api/llm/endpoint', {
    method: 'POST',
    body: JSON.stringify({ source: 'plugin', idleMinutes: 5 }),
  }, runtime)
  expect(r?.status).toBe(200)
  const body = JSON.parse(r?.body ?? '{}') as { idleMinutes: number }
  expect(body.idleMinutes).toBe(5)
})

test('生成接口按事件流写出状态、思考和增量', async () => {
  const chunks: string[] = []
  await generateLlmSse(JSON.stringify({ prompt: '写一句。' }), stub(), (chunk) => chunks.push(chunk))
  const body = chunks.join('')
  expect(body).toMatch(/"status":"generating"/)
  expect(body).toMatch(/"reasoning":"先看。"/)
  expect(body).toMatch(/"delta":"本机"/)
  expect(body).toMatch(/"done":true/)
  expect(body).toMatch(/"completionTokens":2/)
})

test('字段生成把候选序号写进事件流', async () => {
  const chunks: string[] = []
  const runtime = stub({
    generate: async (_jobs, handlers) => {
      handlers.onStatus?.('generating')
      handlers.onDelta('第一份。', 0)
      handlers.onDelta('第二份。', 1)
      return { usage: { at: 1, promptTokens: 1, completionTokens: 2, durationMs: 20 }, truncated: [false, false] }
    },
  })
  await generateLlmSse(JSON.stringify({ stage: '定稿', field: '标题', currentText: '' }), runtime, (chunk) =>
    chunks.push(chunk),
  )
  const body = chunks.join('')
  expect(body).toMatch(/"delta":"第一份。","index":0/)
  expect(body).toMatch(/"delta":"第二份。","index":1/)
})

test('非写作路径不接管', async () => {
  const r = await api('/api/articles')
  expect(r).toBe(null)
})

test('提示词文件约束写出形态', () => {
  expect(writer).toMatch(/作者在终审时选中了一栏文字/)
  expect(writer).toMatch(/保留现有文字里的事实、数字、条件和结论/)
  expect(writer).toMatch(/【缺材料：要补什么】/)
  expect(writer).toMatch(/只输出改好的这一栏正文/)
  expect(writer.includes('这一格')).toBe(false)
  expect(writer.includes('点赞')).toBe(false)
  expect(writer.includes('金句')).toBe(false)
  expect(writer.includes('扮演')).toBe(false)
  expect(writer.includes('口吻')).toBe(false)
  expect(writer.includes('导流')).toBe(false)
  expect(writer.includes('道歉')).toBe(false)
  expect(writer.includes('微信')).toBe(false)
  expect(writer.includes('扫码')).toBe(false)
  expect(writer.includes('密钥')).toBe(false)
  expect(writer.includes('推广')).toBe(false)
})

test('新增、编辑、选择和删除外部连接都不回传密钥', async () => {
  const runtime = stub()
  const created = await api('/api/llm/remotes', {
    method: 'POST',
    body: JSON.stringify({
      name: '写作接口',
      baseUrl: 'https://api.example.com/v1',
      model: 'demo',
      apiKey: 'secret-value',
    }),
  }, runtime)
  expect(created?.status).toBe(200)
  const createdBody = JSON.parse(created?.body ?? '{}')
  expect(createdBody.endpoint.remotes).toHaveLength(1)
  expect(createdBody.endpoint.remoteId).toBe('remote-1')
  expect(createdBody.endpoint.apiKeySet).toBe(true)
  expect(created?.body.includes('secret-value')).toBe(false)

  const updated = await api('/api/llm/remotes/remote-1', {
    method: 'PATCH',
    body: JSON.stringify({ name: '新名称', apiKey: 'new-secret' }),
  }, runtime)
  expect(updated?.status).toBe(200)
  expect(JSON.parse(updated?.body ?? '{}').endpoint.remotes[0].name).toBe('新名称')
  expect(updated?.body.includes('new-secret')).toBe(false)

  const selected = await api('/api/llm/endpoint', {
    method: 'POST',
    body: JSON.stringify({ source: 'plugin' }),
  }, runtime)
  expect(selected?.status).toBe(200)
  const resumed = await api('/api/llm/endpoint', {
    method: 'POST',
    body: JSON.stringify({ source: 'remote', remoteId: 'remote-1' }),
  }, runtime)
  expect(resumed?.status).toBe(200)
  expect(JSON.parse(resumed?.body ?? '{}').endpoint.remoteId).toBe('remote-1')

  const removed = await api('/api/llm/remotes/remote-1', { method: 'DELETE' }, runtime)
  expect(removed?.status).toBe(200)
  const removedBody = JSON.parse(removed?.body ?? '{}')
  expect(removedBody.endpoint.remotes).toEqual([])
  expect(removedBody.endpoint.source).toBe('plugin')
  expect(removedBody.endpoint.remoteId).toBe(null)
})

test('新增连接忽略仅用于编辑的清除密钥标记', async () => {
  const runtime = stub()
  const created = await api('/api/llm/remotes', {
    method: 'POST',
    body: JSON.stringify({
      name: '写作接口',
      baseUrl: 'https://api.example.com/v1',
      model: 'demo',
      clearKey: true,
    }),
  }, runtime)
  expect(created?.status).toBe(200)
  expect(JSON.parse(created?.body ?? '{}').endpoint.apiKeySet).toBe(false)
})

test('新增外部连接时缺少名称、地址或模型会被拒绝', async () => {
  const r = await api('/api/llm/remotes', {
    method: 'POST',
    body: JSON.stringify({ name: '只有名称' }),
  })
  expect(r?.status).toBe(400)
  expect(JSON.parse(r?.body ?? '{}').error).toMatch(/连接名称/)
})

test('测试连接把结果放在 ok 与 message', async () => {
  const idle = await api('/api/llm/test', { method: 'POST' })
  expect(idle?.status).toBe(200)
  const idleBody = JSON.parse(idle?.body ?? '{}') as { ok: boolean; message: string }
  expect(idleBody.ok).toBe(false)
  expect(idleBody.message).toMatch(/未加载/)
  const ready = await api('/api/llm/test', { method: 'POST' }, stub({ phase: 'ready' }))
  const readyBody = JSON.parse(ready?.body ?? '{}') as { ok: boolean; message: string }
  expect(readyBody.ok).toBe(true)
  expect(readyBody.message).toBe('已连通')
})

test('生成入口只解析一次请求体', () => {
  const src = readFileSync(new URL('../../src/llm/api.ts', import.meta.url), 'utf8')
  expect(src).toMatch(/function parseGenerateBody/)
  expect(src.includes('function generateField')).toBe(false)
})

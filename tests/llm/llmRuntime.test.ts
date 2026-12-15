import { spawn } from 'node:child_process'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'node:net'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { createLlmRuntime } from '../../src/llm/runtime.ts'
import { loadStored } from '../../src/llm/endpoint.ts'
import { memoryRemoteSecrets, type RemoteSecretStore } from '../../src/llm/remoteSecrets.ts'

const fakeServer = join(dirname(fileURLToPath(import.meta.url)), 'llmFakeServer.mjs')

function freePort(): Promise<number> {
  const server = createServer()
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      server.close((err) => (err ? reject(err) : resolve(port)))
    })
    server.on('error', reject)
  })
}

function runtimeAt(
  port: number,
  extra: {
    dir?: string
    secrets?: RemoteSecretStore
    idleMs?: number
    args?: string[]
    selectIdentity?: (pluginId: string) => {
      id: string
      hub: string
      pluginModel: string
      quant: string
      diskGb: number
      host: string
      port: number
    }
  } = {},
) {
  const dir = extra.dir ?? mkdtempSync(join(tmpdir(), 'onebis-llm-rt-'))
  const identity = {
    id: 'fake',
    hub: 'fake/model',
    pluginModel: 'fake',
    quant: '8bit',
    diskGb: 1,
    host: '127.0.0.1',
    port,
  }
  const runtime = createLlmRuntime({
    command: process.execPath,
    host: '127.0.0.1',
    port,
    pidFile: join(dir, 'server.pid'),
    logFile: join(dir, 'server.log'),
    usageFile: join(dir, 'usage.jsonl'),
    endpointFile: join(dir, 'llm.json'),
    secrets: extra.secrets ?? memoryRemoteSecrets(),
    idleMs: extra.idleMs ?? 60_000,
    readyTimeoutMs: 5_000,
    venvReady: () => true,
    select: (pluginId) => ({
      identity: extra.selectIdentity?.(pluginId) ?? identity,
      args: extra.args ?? [fakeServer, String(port)],
      weightsReady: true,
    }),
  })
  return { dir, runtime }
}

test('本机默认模型名是插件模型，不是仓库名', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port)
  try {
    const snap = await runtime.snapshot()
    expect(snap.endpoint.model).toBe('fake')
    expect(snap.endpoint.source).toBe('plugin')
    expect(snap.pluginDetail).toBe('选择“加载”，把模型载入内存，完成后即可生成')
    expect(snap.usage.window).toMatch(/至今$/)
    expect(snap.write).toEqual({ temperature: null, maxTokens: 2048 })
    expect(snap.idleMinutes).toBe(15)
    expect(snap.loadingSince).toBe(null)
    expect(snap.identity.pluginModel).toBe('fake')
    expect(snap.identity.hub).toBe('fake/model')
    expect(snap.endpoint.pluginId).toBe('qwen3-8b-mlx-8bit')
    expect(snap.plugins).toEqual([
      { id: 'qwen3-8b-mlx-8bit', label: 'Qwen3 8B', model: 'Qwen3-8B-MLX-8bit', quant: '8bit', diskGb: 8.45 },
      { id: 'qwen3-14b-mlx-8bit', label: 'Qwen3 14B', model: 'Qwen3-14B-MLX-8bit', quant: '8bit', diskGb: 15.2 },
    ])
    await runtime.saveEndpoint({ source: 'plugin', temperature: 0.2, maxTokens: 512 })
    expect((await runtime.snapshot()).write).toEqual({ temperature: 0.2, maxTokens: 512 })
    await runtime.saveEndpoint({ source: 'plugin', idleMinutes: 5 })
    expect((await runtime.snapshot()).idleMinutes).toBe(5)
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('保存空闲分钟后按新时长重设计时', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port, { idleMs: 80_000 })
  try {
    await runtime.start()
    const ready = await runtime.snapshot()
    expect(ready.idleUntil != null).toBeTruthy()
    const remainBefore = ready.idleUntil! - Date.now()
    expect(remainBefore > 50_000).toBeTruthy()
    expect(remainBefore <= 80_000).toBeTruthy()
    await runtime.saveEndpoint({ source: 'plugin', idleMinutes: 5 })
    const after = await runtime.snapshot()
    expect(after.idleMinutes).toBe(5)
    const remain = after.idleUntil! - Date.now()
    expect(remain > 4 * 60_000).toBeTruthy()
    expect(remain <= 5 * 60_000).toBeTruthy()
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('切换本机模型会更新身份，已加载时先释放', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port, {
    selectIdentity: (pluginId) => ({
      id: pluginId,
      hub: pluginId === 'qwen3-14b-mlx-8bit' ? 'Qwen/Qwen3-14B-MLX-8bit' : 'Qwen/Qwen3-8B-MLX-8bit',
      pluginModel: 'fake',
      quant: '8bit',
      diskGb: pluginId === 'qwen3-14b-mlx-8bit' ? 15.2 : 8.45,
      host: '127.0.0.1',
      port,
    }),
  })
  try {
    await runtime.start()
    expect((await runtime.snapshot()).phase).toBe('ready')
    expect((await runtime.snapshot()).identity.hub).toBe('Qwen/Qwen3-8B-MLX-8bit')
    await runtime.saveEndpoint({ source: 'plugin', pluginId: 'qwen3-14b-mlx-8bit' })
    const after = await runtime.snapshot()
    expect(after.phase).toBe('unloaded')
    expect(after.identity.hub).toBe('Qwen/Qwen3-14B-MLX-8bit')
    expect(after.endpoint.pluginId).toBe('qwen3-14b-mlx-8bit')
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('保存本机模型选择前重新读取配置，保留等待释放期间新增的连接', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port)
  try {
    await runtime.start()
    const saving = runtime.saveEndpoint({ source: 'plugin', pluginId: 'qwen3-14b-mlx-8bit' })
    await runtime.createRemote({ name: '等待期间新增', baseUrl: 'https://a.test/v1', model: 'demo' })
    await saving
    const snap = await runtime.snapshot()
    expect(snap.endpoint.pluginId).toBe('qwen3-14b-mlx-8bit')
    expect(snap.endpoint.source).toBe('plugin')
    expect(snap.endpoint.remoteId).toBe(snap.endpoint.remotes[0]?.id)
    expect(snap.endpoint.remotes.map((item) => item.name)).toContain('等待期间新增')
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('启动后探活为就绪，停止后回到未加载', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port)
  try {
    expect((await runtime.snapshot()).phase).toBe('unloaded')
    await runtime.start()
    const ready = await runtime.snapshot()
    expect(ready.phase).toBe('ready')
    expect(ready.line.startsWith('就绪')).toBe(true)
    await runtime.stop()
    expect((await runtime.snapshot()).phase).toBe('unloaded')
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('进程已起、接口未开时是正在加载', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port, { args: [fakeServer, String(port), '400'] })
  try {
    const starting = runtime.start()
    await new Promise((resolve) => setTimeout(resolve, 80))
    const loading = await runtime.snapshot()
    expect(loading.phase).toBe('loading')
    expect(typeof loading.loadingSince).toBe('number')
    expect(loading.pluginDetail).toBe('正在加载模型，完成后即可生成')
    await starting
    expect((await runtime.snapshot()).phase).toBe('ready')
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('空闲到期后从内存释放', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port, { idleMs: 80 })
  try {
    await runtime.start()
    expect((await runtime.snapshot()).phase).toBe('ready')
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect((await runtime.snapshot()).phase).toBe('unloaded')
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('生成流式写出并记下用量', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port)
  try {
    await runtime.start()
    const pieces: string[] = []
    const result = await runtime.generate([{ messages: [{ role: 'user', content: '试写' }] }], {
      onDelta: (delta) => pieces.push(delta),
    })
    const text = pieces.join('')
    expect(text).toMatch(/不常驻/)
    expect(result.usage.completionTokens > 0).toBe(true)
    const snap = await runtime.snapshot()
    expect(snap.usage.requests).toBe(1)
    expect(snap.usage.completionTokens > 0).toBe(true)
    expect(typeof result.usage.durationMs).toBe('number')
    expect(result.truncated).toEqual([false])
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('重建运行时仍累计同一文件里的用量', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port)
  try {
    await runtime.start()
    await runtime.generate([{ messages: [{ role: 'user', content: '试写' }] }], { onDelta: () => {} })
    const first = await runtime.snapshot()
    expect(first.usage.requests).toBe(1)
    expect(first.usage.completionTokens > 0).toBeTruthy()
    await runtime.stop()
    const { runtime: again } = runtimeAt(port, { dir })
    try {
      const snap = await again.snapshot()
      expect(snap.usage.requests).toBe(first.usage.requests)
      expect(snap.usage.promptTokens).toBe(first.usage.promptTokens)
      expect(snap.usage.completionTokens).toBe(first.usage.completionTokens)
    } finally {
      await again.stop().catch(() => {})
    }
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('并行写出三份不同候选，用量记成一次', async () => {
  const src = readFileSync(new URL('../../src/llm/runtime.ts', import.meta.url), 'utf8')
  expect(src).toMatch(/Promise\.all/)
  expect(/for \(let index = 0; index < choices/.test(src)).toBe(false)
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port)
  try {
    await runtime.start()
    const byIndex = ['', '', '']
    const job = { messages: [{ role: 'user' as const, content: '<current field="标题"></current>' }] }
    const result = await runtime.generate([job, job, job], {
      onDelta: (delta, index = 0) => {
        byIndex[index] += delta
      },
    })
    expect(byIndex.every((row) => row.trim().length > 0)).toBe(true)
    expect(new Set(byIndex).size).toBe(3)
    expect((await runtime.snapshot()).usage.requests).toBe(1)
    expect(result.usage.completionTokens > 0).toBe(true)
    expect(result.truncated).toEqual([false, false, false])
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('未加载时生成先报正在加载，轨上文案不是正在生成', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port, { args: [fakeServer, String(port), '400'] })
  try {
    const statuses: string[] = []
    const pending = runtime.generate([{ messages: [{ role: 'user', content: '试写' }] }], {
      onDelta: () => {},
      onStatus: (status) => statuses.push(status),
    })
    await new Promise((resolve) => setTimeout(resolve, 80))
    const loading = await runtime.snapshot()
    expect(loading.line).toBe('正在加载')
    expect(loading.writingKind).toBe('loading')
    await pending
    expect(statuses[0]).toBe('loading')
    expect(statuses.includes('generating')).toBe(true)
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('停止生成会中断加载中的请求', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port, { args: [fakeServer, String(port), '800'] })
  try {
    const ac = new AbortController()
    const pending = runtime.generate([{ messages: [{ role: 'user', content: '试写' }] }], {
      onDelta: () => {},
      signal: ac.signal,
    })
    await new Promise((resolve) => setTimeout(resolve, 80))
    const began = Date.now()
    ac.abort()
    await expect(() => pending).rejects.toThrow(/已停止生成/)
    expect(Date.now() - began < 400).toBe(true)
    expect((await runtime.snapshot()).writingKind).toBe(null)
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('调用入口指向其它地址时不加载本机插件', async () => {
  const pluginPort = await freePort()
  const chatPort = await freePort()
  const { dir, runtime } = runtimeAt(pluginPort)
  const child = spawn(process.execPath, [fakeServer, String(chatPort)], { stdio: 'ignore' })
  try {
    const began = Date.now()
    while (Date.now() - began < 4000) {
      try {
        const res = await fetch(`http://127.0.0.1:${chatPort}/v1/models`)
        if (res.ok) break
      } catch {
        /* wait */
      }
      await new Promise((resolve) => setTimeout(resolve, 40))
    }
    await runtime.createRemote({
      name: '测试接口',
      baseUrl: `http://127.0.0.1:${chatPort}/v1`,
      model: 'demo',
      apiKey: 'secret-value',
    })
    const pieces: string[] = []
    await runtime.generate([{ messages: [{ role: 'user', content: '试写' }] }], { onDelta: (delta) => pieces.push(delta) })
    expect(pieces.join('')).toMatch(/不常驻/)
    const snap = await runtime.snapshot()
    expect(snap.phase).toBe('unloaded')
    expect(snap.line).toBe('')
    expect(snap.endpoint.source).toBe('remote')
    expect(snap.endpoint.apiKeySet).toBe(true)
    expect(snap.endpoint.remotes[0]?.baseUrl).toBe(`http://127.0.0.1:${chatPort}/v1`)
  } finally {
    child.kill('SIGTERM')
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('正式生成按当前连接 ID 携带对应密钥，无密钥连接不读取钥匙串', async () => {
  const pluginPort = await freePort()
  const secrets = memoryRemoteSecrets()
  const { dir, runtime } = runtimeAt(pluginPort, { secrets })
  const authorizations: string[] = []
  const server = createHttpServer((req, res) => {
    authorizations.push(req.headers.authorization ?? '')
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end('data: {"choices":[{"delta":{"content":"好"}}]}\n\ndata: [DONE]\n\n')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  try {
    await runtime.createRemote({ name: '甲', baseUrl: `http://127.0.0.1:${port}/v1`, model: 'a', apiKey: 'key-a' })
    await runtime.createRemote({ name: '乙', baseUrl: `http://127.0.0.1:${port}/v1`, model: 'b', apiKey: 'key-b' })
    await runtime.generate([{ messages: [{ role: 'user', content: '试写' }] }], { onDelta: () => {} })
    const [first] = (await runtime.snapshot()).endpoint.remotes
    await runtime.saveEndpoint({ source: 'remote', remoteId: first!.id })
    await runtime.generate([{ messages: [{ role: 'user', content: '试写' }] }], { onDelta: () => {} })
    expect(authorizations).toEqual(['Bearer key-b', 'Bearer key-a'])

    await runtime.createRemote({ name: '无密钥本地接口', baseUrl: `http://127.0.0.1:${port}/v1`, model: 'local' })
    const keyless = (await runtime.snapshot()).endpoint.remotes[2]!
    const getSecret = secrets.get
    secrets.get = (id) => {
      if (id === keyless.id) throw new Error('不应读取无密钥连接')
      return getSecret(id)
    }
    await runtime.generate([{ messages: [{ role: 'user', content: '试写' }] }], { onDelta: () => {} })
    expect(authorizations.at(-1)).toBe('')
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
    rmSync(dir, { recursive: true, force: true })
  }
})

test('连不上入口时给出中文原因，本机插件仍是未加载', async () => {
  const pluginPort = await freePort()
  const dead = await freePort()
  const { dir, runtime } = runtimeAt(pluginPort)
  try {
    await runtime.createRemote({
      name: '失效接口',
      baseUrl: `http://127.0.0.1:${dead}/v1`,
      model: 'demo',
    })
    await expect(
      () => runtime.generate([{ messages: [{ role: 'user', content: '试写' }] }], { onDelta: () => {} })
    ).rejects.toThrow(/无法连接模型服务/)
    const snap = await runtime.snapshot()
    expect(snap.phase).toBe('unloaded')
    expect(snap.line).toBe('')
    expect(snap.error ?? '').toMatch(/无法连接模型服务/)
    expect((snap.error ?? '').includes('fetch failed')).toBe(false)
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('外部接口连不上时测试连接失败', async () => {
  const pluginPort = await freePort()
  const dead = await freePort()
  const { dir, runtime } = runtimeAt(pluginPort)
  try {
    await runtime.createRemote({
      name: '失效接口',
      baseUrl: `http://127.0.0.1:${dead}/v1`,
      model: 'demo',
    })
    const began = Date.now()
    const result = await runtime.testConnection()
    expect(result.ok).toBe(false)
    expect(result.message).toMatch(/无法连接模型服务/)
    expect(Date.now() - began < 2000).toBeTruthy()
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('本机未加载时测试连接不启进程；加载后可以连通', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port)
  try {
    const idle = await runtime.testConnection()
    expect(idle.ok).toBe(false)
    expect(idle.message).toMatch(/未加载/)
    expect((await runtime.snapshot()).phase).toBe('unloaded')
    await runtime.start()
    const ready = await runtime.testConnection()
    expect(ready.ok).toBe(true)
    expect(ready.message).toBe('已连通')
    await expect(runtime.testConnection({ baseUrl: '', model: '' })).rejects.toThrow(/请填写接口地址/)
    await runtime.createRemote({
      name: '本机兼容接口',
      baseUrl: `http://127.0.0.1:${port}/v1`,
      model: 'missing-name',
    })
    const remote = await runtime.testConnection()
    expect(remote.ok).toBe(true)
    expect(remote.message).toBe('已连通')
  } finally {
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('多条外部连接可以新增、编辑、切换和删除，密钥按 ID 保存在仓库', async () => {
  const port = await freePort()
  const secrets = memoryRemoteSecrets()
  const { dir, runtime } = runtimeAt(port, { secrets })
  try {
    await runtime.createRemote({
      name: '写作主接口',
      baseUrl: 'https://one.example.com/v1',
      model: 'one-model',
      apiKey: 'key-one',
    })
    await runtime.createRemote({
      name: '备用接口',
      baseUrl: 'https://two.example.com/v1',
      model: 'two-model',
      apiKey: 'key-two',
    })
    let snap = await runtime.snapshot()
    expect(snap.endpoint.remotes).toHaveLength(2)
    const [first, second] = snap.endpoint.remotes
    expect(snap.endpoint.remoteId).toBe(second!.id)
    expect(secrets.get(first!.id)).toBe('key-one')
    expect(secrets.get(second!.id)).toBe('key-two')
    expect(readFileSync(join(dir, 'llm.json'), 'utf8')).not.toContain('key-one')

    await runtime.updateRemote(first!.id, { name: '改名后的主接口', apiKey: 'rotated-key' })
    snap = await runtime.snapshot()
    expect(snap.endpoint.remotes[0]?.name).toBe('改名后的主接口')
    expect(secrets.get(first!.id)).toBe('rotated-key')
    await runtime.saveEndpoint({ source: 'remote', remoteId: first!.id })
    expect((await runtime.snapshot()).endpoint.remoteId).toBe(first!.id)

    await runtime.deleteRemote(second!.id)
    snap = await runtime.snapshot()
    expect(snap.endpoint.remotes).toHaveLength(1)
    expect(snap.endpoint.remoteId).toBe(first!.id)
    expect(secrets.get(second!.id)).toBe('')

    await runtime.saveEndpoint({ source: 'plugin' })
    await runtime.deleteRemote(first!.id)
    snap = await runtime.snapshot()
    expect(snap.endpoint.source).toBe('plugin')
    expect(snap.endpoint.remoteId).toBe(null)
    expect(snap.endpoint.remotes).toEqual([])
    expect(secrets.get(first!.id)).toBe('')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('本机状态下删除上次选择的连接也会清除连接 ID', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port)
  try {
    await runtime.createRemote({ name: '备用接口', baseUrl: 'https://one.example.com/v1', model: 'model' })
    const id = (await runtime.snapshot()).endpoint.remoteId!
    await runtime.saveEndpoint({ source: 'plugin' })
    await runtime.deleteRemote(id)
    const snap = await runtime.snapshot()
    expect(snap.endpoint.source).toBe('plugin')
    expect(snap.endpoint.remoteId).toBe(null)
    expect(snap.endpoint.remotes).toEqual([])
    expect(() => loadStored(join(dir, 'llm.json'))).not.toThrow()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('删除没有密钥的连接不访问钥匙串', async () => {
  const port = await freePort()
  const secrets = memoryRemoteSecrets()
  const { dir, runtime } = runtimeAt(port, { secrets })
  try {
    await runtime.createRemote({ name: '无密钥接口', baseUrl: 'https://one.example.com/v1', model: 'model' })
    const id = (await runtime.snapshot()).endpoint.remoteId!
    let deletes = 0
    secrets.delete = () => {
      deletes += 1
      throw new Error('keychain unavailable')
    }
    await runtime.deleteRemote(id)
    expect(deletes).toBe(0)
    expect((await runtime.snapshot()).endpoint.remotes).toEqual([])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('配置标记已有密钥但钥匙串条目缺失时，在请求前要求重新填写', async () => {
  const port = await freePort()
  const secrets = memoryRemoteSecrets()
  const { dir, runtime } = runtimeAt(port, { secrets })
  try {
    await runtime.createRemote({
      name: '密钥丢失的接口',
      baseUrl: `http://127.0.0.1:${port}/v1`,
      model: 'model',
      apiKey: 'original',
    })
    const id = (await runtime.snapshot()).endpoint.remoteId!
    secrets.values.delete(id)
    await expect(runtime.testConnection()).rejects.toThrow(/没有读到这条连接已保存的 API 密钥/)
    await expect(runtime.generate([{ messages: [{ role: 'user', content: '试写' }] }], { onDelta: () => {} }))
      .rejects.toThrow(/没有读到这条连接已保存的 API 密钥/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('测试连接同时要求清除和填写新密钥时直接拒绝', async () => {
  const port = await freePort()
  const { dir, runtime } = runtimeAt(port)
  try {
    await expect(runtime.testConnection({ baseUrl: 'https://one.example.com/v1', model: 'm', apiKey: 'new', clearKey: true }))
      .rejects.toThrow(/不能同时清空/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('删除时钥匙串清理失败会恢复配置，不留下半删除状态', async () => {
  const port = await freePort()
  const secrets = memoryRemoteSecrets()
  const { dir, runtime } = runtimeAt(port, { secrets })
  try {
    await runtime.createRemote({
      name: '待删除接口',
      baseUrl: 'https://one.example.com/v1',
      model: 'model',
      apiKey: 'secret',
    })
    const id = (await runtime.snapshot()).endpoint.remoteId!
    secrets.delete = () => {
      throw new Error('keychain unavailable')
    }
    await expect(runtime.deleteRemote(id)).rejects.toThrow(/keychain unavailable/)
    const snap = await runtime.snapshot()
    expect(snap.endpoint.remotes).toHaveLength(1)
    expect(snap.endpoint.remoteId).toBe(id)
    expect(snap.endpoint.source).toBe('remote')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('外部接口按写稿入口探测，不请求模型列表，也不等待生成结束', async () => {
  const pluginPort = await freePort()
  const { dir, runtime } = runtimeAt(pluginPort)
  let modelsHits = 0
  const server = createHttpServer((req, res) => {
    if (req.method === 'GET' && (req.url ?? '').startsWith('/v1/models')) {
      modelsHits += 1
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'missing required parameter: model', code: 400 } }))
      return
    }
    if (req.method === 'POST' && (req.url ?? '').startsWith('/v1/chat/completions')) {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
      res.flushHeaders()
      setTimeout(() => {
        if (res.writableEnded || res.destroyed) return
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '好' } }] })}\n\n`)
        res.write('data: [DONE]\n\n')
        res.end()
      }, 2500)
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  try {
    await runtime.createRemote({
      name: '探测接口',
      baseUrl: `http://127.0.0.1:${port}/v1`,
      model: 'GLM-5.2',
      apiKey: 'secret-value',
    })
    const began = Date.now()
    const result = await runtime.testConnection()
    expect(result.ok).toBe(true)
    expect(result.message).toBe('已连通')
    expect(modelsHits).toBe(0)
    expect(Date.now() - began < 1000).toBeTruthy()
    expect((await runtime.snapshot()).usage.requests).toBe(0)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
    await runtime.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

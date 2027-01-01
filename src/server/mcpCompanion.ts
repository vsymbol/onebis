import { spawn, type ChildProcess } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { json, type ApiResult } from '../http.ts'
import { CONTENT_ROOT, STUDIO_PACKAGE_ROOT } from '../paths.ts'
import { mcpEndpoint, renderMcpConfig, parseHost } from '../mcpConfig.ts'
import type { McpHostId } from '../mcpHosts.ts'
import { runDoctor } from '../mcpDoctor.ts'
import { mcpBaseUrl, mcpPort, readMcpToolCatalog } from '../mcp.ts'
import { mcpAuthorization, mcpToken } from '../mcpAuth.ts'
import { emitStudioEvent } from '../core/events.ts'
import { isStage } from '../core/status.ts'
import { userConfigDir } from '../../local-llm/paths.mjs'
import { applyAiDraftFinish, applyAiDraftProgress, applyAiDraftStart, markAiDraftStarted } from './aiDraftStore.ts'

type McpCompanionState = {
  state: 'stopped' | 'starting' | 'ready' | 'error'
  error: string
  pid: number | null
  endpoint: string
  latencyMs: number | null
  health: unknown
}

type CompanionStore = {
  runtime: Omit<McpCompanionState, 'endpoint'>
  child: ChildProcess | null
  stopping: boolean
  mutation: Promise<void>
}

// Desk 入口和 Vite 插件会各加载一份本模块。状态放在同一进程的 globalThis 上，接口才读得到已经拉起的那一个子进程。

const STORE_KEY = Symbol.for('onebis.mcpCompanion')
const globalRef = globalThis as typeof globalThis & { [STORE_KEY]?: CompanionStore }
const store: CompanionStore = (globalRef[STORE_KEY] ??= {
  runtime: {
    state: 'stopped',
    error: '',
    pid: null,
    latencyMs: null,
    health: null,
  },
  child: null,
  stopping: false,
  mutation: Promise.resolve(),
})
const { runtime } = store

function logFile(): string {
  const dir = path.join(userConfigDir(), 'logs')
  mkdirSync(dir, { recursive: true })
  return path.join(dir, 'mcp.log')
}

function mcpCompanionState(): McpCompanionState {
  return { ...runtime, endpoint: mcpEndpoint(), health: runtime.health }
}

async function probeReadyHealth(): Promise<void> {
  if (runtime.state !== 'ready') return
  const url = `${mcpBaseUrl(mcpPort())}/health`
  const started = performance.now()
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(400),
      headers: { authorization: mcpAuthorization(mcpToken()) },
    })
    if (response.ok) {
      runtime.health = await response.json()
      runtime.latencyMs = Math.max(1, Math.round(performance.now() - started))
    }
  } catch {
    runtime.latencyMs = null
  }
}

export function startMcpCompanion(): Promise<void> {
  const run = store.mutation.then(async () => {
    if (store.child && runtime.state === 'ready') return
    let token: string
    try {
      token = mcpToken()
    } catch (error) {
      runtime.state = 'error'
      runtime.error = error instanceof Error ? error.message : String(error)
      throw error
    }
    store.stopping = false
    runtime.state = 'starting'
    runtime.error = ''
    runtime.latencyMs = null
    const bin = path.join(STUDIO_PACKAGE_ROOT, 'bin', 'onebis-mcp-server.mjs')
    const log = logFile()
    const spawned = spawn(process.execPath, [bin, '--parent-pid', String(process.pid)], {
      env: { ...process.env, STUDIO_CONTENT_ROOT: CONTENT_ROOT, ONEBIS_MCP_TOKEN: token, ONEBIS_MCP_IPC: '1' },
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    })
    store.child = spawned
    runtime.pid = spawned.pid ?? null
    spawned.stderr?.on('data', (chunk: Buffer) => {
      appendFileSync(log, chunk)
    })
    // 子进程的 report_progress 瞬时进度经 IPC 回到工作台进程，再由已有的 SSE 事件总线推给界面。
    spawned.on('message', (raw) => {
      if (!raw || typeof raw !== 'object') return
      const event = (raw as { onebisEvent?: Record<string, unknown> }).onebisEvent
      if (!event) return
      if (event.type === 'ai-draft-call') {
        if (typeof event.channel === 'string' && typeof event.id === 'string') markAiDraftStarted(event.channel, event.id)
        return
      }
      if (event.type === 'ai-draft-lifecycle') {
        if (typeof event.channel !== 'string' || typeof event.id !== 'string') return
        const message = typeof event.message === 'string' ? event.message : ''
        if (event.action === 'start') applyAiDraftStart(event.channel, event.id, message)
        else if (event.action === 'finish' && (event.status === 'completed' || event.status === 'failed')) {
          applyAiDraftFinish(event.channel, event.id, event.status, message)
        }
        return
      }
      if (event.type !== 'progress') return
      if (typeof event.channel !== 'string' || typeof event.id !== 'string') return
      if (!isStage(event.stage)) return
      if (typeof event.step !== 'string' || typeof event.message !== 'string') return
      const consumed = applyAiDraftProgress({
        channel: event.channel,
        id: event.id,
        step: event.step,
        message: event.message,
      })
      emitStudioEvent({
        type: 'progress',
        channel: event.channel,
        id: event.id,
        stage: event.stage,
        step: event.step,
        message: event.message,
        source: 'mcp',
        ...(consumed ? { aiDraft: true } : {}),
      })
    })
    spawned.once('exit', (code) => {
      if (store.child !== spawned) return
      store.child = null
      runtime.pid = null
      runtime.latencyMs = null
      if (store.stopping) {
        runtime.state = 'stopped'
        runtime.health = null
        return
      }
      runtime.state = 'error'
      runtime.error = code === 0 ? 'MCP 服务已停止' : `MCP 服务未能持续运行（退出码 ${code}），请查看 ${log}`
    })
    try {
      await waitUntilReady(spawned)
    } catch (error) {
      await terminateChild(spawned)
      throw error
    }
  })
  store.mutation = run.then(() => undefined, () => undefined)
  return run
}

async function waitUntilReady(child: ChildProcess): Promise<void> {
  const url = `${mcpBaseUrl(mcpPort())}/health`
  // 冷启动和较慢的 x64 机器加载构建产物可能超过 5 秒；首次健康检查留足余量，启动失败仍会限时报错。
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline && store.child === child && child.exitCode === null) {
    try {
      const probeStart = performance.now()
      const response = await fetch(url, {
        signal: AbortSignal.timeout(500),
        headers: { authorization: mcpAuthorization(mcpToken()) },
      })
      if (response.ok) {
        const health = await response.json() as { pid?: unknown }
        if (health.pid === child.pid) {
          runtime.health = health
          runtime.latencyMs = Math.max(1, Math.round(performance.now() - probeStart))
          runtime.state = 'ready'
          runtime.error = ''
          return
        }
      }
    } catch {
      /* 继续等 */
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  if (runtime.state === 'starting') {
    runtime.state = 'error'
    runtime.error = `MCP 服务未通过健康检查，请查看 ${logFile()}`
  }
  throw new Error(runtime.error)
}

function terminateChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve()
  child.kill('SIGTERM')
  return new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve()
    }, 2000)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
  })
}

export function stopMcpCompanion(): Promise<void> {
  const run = store.mutation.then(async () => {
    const current = store.child
    if (!current) {
      runtime.state = 'stopped'
      runtime.pid = null
      return
    }
    store.stopping = true
    await terminateChild(current)
    if (store.child === current) store.child = null
    runtime.pid = null
    runtime.latencyMs = null
    runtime.health = null
    runtime.state = 'stopped'
    store.stopping = false
  })
  store.mutation = run.then(() => undefined, () => undefined)
  return run
}

async function restartMcpCompanion(): Promise<void> {
  await stopMcpCompanion()
  await startMcpCompanion()
}

export async function handleMcpApi(pathname: string, method: string, url: URL): Promise<ApiResult | null> {
  if (pathname !== '/api/mcp' && !pathname.startsWith('/api/mcp/')) return null
  if (pathname === '/api/mcp' && method === 'GET') {
    await probeReadyHealth()
    return json(200, mcpCompanionState())
  }
  if (pathname === '/api/mcp/tools' && method === 'GET') {
    const tools = await readMcpToolCatalog()
    return json(200, { tools })
  }
  if (pathname === '/api/mcp/config' && method === 'GET') {
    let host: McpHostId
    try {
      host = parseHost(url.searchParams.get('host') ?? 'cursor')
    } catch (err) {
      return json(400, { error: err instanceof Error ? err.message : '宿主不正确' })
    }
    const transport = url.searchParams.get('transport') === 'stdio' ? 'stdio' : 'http'
    return json(200, { text: renderMcpConfig(host, transport) })
  }
  if (method !== 'POST') return json(405, { error: 'Method Not Allowed' })
  if (pathname === '/api/mcp/start') {
    try {
      await startMcpCompanion()
    } catch (error) {
      return json(503, { error: error instanceof Error ? error.message : 'MCP 服务启动失败' })
    }
    return json(200, mcpCompanionState())
  }
  if (pathname === '/api/mcp/stop') {
    await stopMcpCompanion()
    return json(200, mcpCompanionState())
  }
  if (pathname === '/api/mcp/restart') {
    try {
      await restartMcpCompanion()
    } catch (error) {
      return json(503, { error: error instanceof Error ? error.message : 'MCP 服务启动失败' })
    }
    return json(200, mcpCompanionState())
  }
  if (pathname === '/api/mcp/doctor') {
    const report = await runDoctor()
    return json(200, report)
  }
  return json(404, { error: 'Not Found' })
}

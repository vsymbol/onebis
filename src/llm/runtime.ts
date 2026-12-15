import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CATALOG,
  LLM_SETTINGS_FILE,
  RUNTIME_FAKE_LOG,
  RUNTIME_FAKE_PID,
  RUNTIME_FAKE_USAGE,
  RUNTIME_LOG,
  RUNTIME_PID,
  RUNTIME_USAGE,
  VENV_PYTHON,
  mlxServerArgs,
  mlxServerEnv,
  pluginChoices,
  pluginIdentity,
  requirePlugin,
  venvReady,
  weightsReadyFor,
} from '../../local-llm/paths.mjs'
import type { ChatMessage } from './prompt.ts'
import { chatSampling, listModels, probeChat, streamChat } from './client.ts'
import { explainLlmError } from './errors.ts'
import {
  activeEndpoint,
  applyEndpointPatch,
  findRemote,
  loadStored,
  newRemote,
  normalizeBaseUrl,
  normalizeModel,
  patchedRemote,
  pluginEndpoint,
  publicEndpoint,
  saveStored,
  writingLine,
  type LlmEndpointPatch,
  type LlmEndpointPublic,
  type LlmRemote,
  type LlmRemoteInput,
  type LlmRemotePatch,
  type LlmRemoteTestInput,
  type LlmStored,
  type LlmWrite,
} from './endpoint.ts'
import { memoryRemoteSecrets, systemRemoteSecrets, type RemoteSecretStore } from './remoteSecrets.ts'
import {
  LLM_IDLE_MS,
  llmPhase,
  llmPluginDetail,
  llmStatusLine,
  type LlmFacts,
  type LlmGenerateHandlers,
  type LlmPhase,
  type LlmWritingKind,
} from './status.ts'
import { appendUsage, readUsage, usageView, type LlmUsageEvent, type LlmUsageView } from './usage.ts'

export type LlmIdentity = {
  id: string
  hub: string
  pluginModel: string
  quant: string
  diskGb: number
  host: string
  port: number
}

export type LlmPluginChoice = {
  id: string
  label: string
  model: string
  quant: string
  diskGb: number
}

export type LlmView = {
  phase: LlmPhase
  line: string
  pluginLine: string
  pluginDetail: string
  error: string | null
  identity: LlmIdentity
  usage: LlmUsageView
  idleUntil: number | null
  loadingSince: number | null
  writingKind: LlmWritingKind
  endpoint: LlmEndpointPublic
  write: LlmWrite
  idleMinutes: number
  plugins: LlmPluginChoice[]
}

export type LlmTestResult = {
  ok: boolean
  message: string
}

/** 一次生成任务：消息加上该任务的建议温度（未设置或端点手动覆盖时忽略）。 */
export type GenerateJob = {
  messages: ChatMessage[]
  temperature?: number
}

/** 一次生成的结果：用量，以及每个任务是否因触到最长写出而被截断。 */
export type LlmGenerateResult = {
  usage: LlmUsageEvent
  truncated: boolean[]
}

export type LlmPluginRuntime = {
  identity: LlmIdentity
  args: string[]
  weightsReady: boolean
}

export type LlmRuntimeOptions = {
  command: string
  host: string
  port: number
  pidFile: string
  logFile: string
  usageFile: string
  endpointFile: string
  secrets: RemoteSecretStore
  idleMs: number
  readyTimeoutMs: number
  env?: NodeJS.ProcessEnv
  venvReady: () => boolean
  select: (pluginId: string) => LlmPluginRuntime
}

export type { LlmGenerateHandlers }

export type LlmRuntime = {
  start(): Promise<void>
  stop(): Promise<void>
  snapshot(): Promise<LlmView>
  generate(jobs: GenerateJob[], handlers: LlmGenerateHandlers): Promise<LlmGenerateResult>
  saveEndpoint(patch: LlmEndpointPatch): Promise<void>
  createRemote(input: LlmRemoteInput): Promise<void>
  updateRemote(id: string, patch: LlmRemotePatch): Promise<void>
  deleteRemote(id: string): Promise<void>
  testConnection(input?: LlmRemoteTestInput): Promise<LlmTestResult>
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function readPid(file: string): number | null {
  if (!existsSync(file)) return null
  const pid = Number(readFileSync(file, 'utf8').trim())
  return Number.isInteger(pid) && pid > 0 ? pid : null
}

function writePid(file: string, pid: number): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${pid}\n`, 'utf8')
}

function clearPid(file: string): void {
  if (existsSync(file)) unlinkSync(file)
}

function probe(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      resolve(ok)
    }
    const req = httpRequest({ host, port, path: '/v1/models', method: 'GET', timeout: 400 }, (res) => {
      res.resume()
      const status = res.statusCode ?? 0
      finish(status >= 200 && status < 300)
    })
    req.on('timeout', () => {
      req.destroy()
      finish(false)
    })
    req.on('error', () => finish(false))
    req.end()
  })
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const STOPPED = '已停止生成'

function rejectWhenAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work
  if (signal.aborted) return Promise.reject(new Error(STOPPED))
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new Error(STOPPED))
    signal.addEventListener('abort', onAbort, { once: true })
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (err) => {
        signal.removeEventListener('abort', onAbort)
        reject(err)
      },
    )
  })
}

export function createLlmRuntime(opts: LlmRuntimeOptions): LlmRuntime {
  const openedAt = Date.now()
  let child: ChildProcess | null = null
  let generating = false
  let writingKind: LlmWritingKind = null
  let unloading = false
  let pluginError: string | null = null
  let writeError: string | null = null
  let idleUntil: number | null = null
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  let idleMs = opts.idleMs
  let starting: Promise<void> | null = null
  let plannedStop = false
  let loadingSince: number | null = null
  const endpointFile = opts.endpointFile

  function currentStored() {
    return loadStored(endpointFile)
  }

  function persist(next: LlmStored) {
    saveStored(endpointFile, next)
  }

  function selected() {
    return opts.select(currentStored().pluginId)
  }

  function fallbackPlugin() {
    return pluginEndpoint(opts.host, opts.port, selected().identity.pluginModel)
  }

  function remoteSecret(remote: LlmRemote): string {
    if (!remote.apiKeySet) return ''
    const apiKey = opts.secrets.get(remote.id)
    if (!apiKey) throw new Error('没有读到这条连接已保存的 API 密钥，请重新填写后再使用')
    return apiKey
  }

  function currentEndpoint(stored = currentStored()) {
    const remote = stored.source === 'remote' ? findRemote(stored, stored.remoteId) : null
    return activeEndpoint(stored, fallbackPlugin(), remote ? remoteSecret(remote) : '')
  }

  function disarmIdle(): void {
    if (idleTimer) clearTimeout(idleTimer)
    idleTimer = null
    idleUntil = null
  }

  function armIdle(): void {
    disarmIdle()
    idleUntil = Date.now() + idleMs
    idleTimer = setTimeout(() => {
      void stop()
    }, idleMs)
  }

  async function facts(): Promise<LlmFacts> {
    const pid = child?.pid ?? readPid(opts.pidFile)
    const alive = pid != null && pidAlive(pid)
    const listening = alive ? await probe(opts.host, opts.port) : false
    return {
      venvReady: opts.venvReady(),
      weightsReady: selected().weightsReady,
      pidAlive: alive,
      listening,
      generating,
      unloading,
      error: pluginError,
      idleUntil,
      now: Date.now(),
    }
  }

  async function snapshot(): Promise<LlmView> {
    const factsNow = await facts()
    const phase = llmPhase(factsNow)
    const stored = currentStored()
    const plugin = selected()
    const pluginLine = llmStatusLine(phase, factsNow.idleUntil, factsNow.now)
    return {
      phase,
      line: writingLine(stored.source, pluginLine, writingKind),
      pluginLine,
      pluginDetail: llmPluginDetail(phase, factsNow.idleUntil, factsNow.now, factsNow.error),
      error: writeError ?? factsNow.error,
      identity: plugin.identity,
      usage: usageView(readUsage(opts.usageFile), factsNow.now, openedAt),
      idleUntil: factsNow.idleUntil,
      loadingSince: phase === 'loading' ? loadingSince : null,
      writingKind,
      endpoint: publicEndpoint(stored, fallbackPlugin()),
      write: stored.write,
      idleMinutes: stored.idleMinutes,
      plugins: pluginChoices(),
    }
  }

  async function saveEndpoint(patch: LlmEndpointPatch): Promise<void> {
    const initial = currentStored()
    const requested = applyEndpointPatch(initial, patch)
    if (requested.pluginId !== initial.pluginId) {
      const phase = llmPhase(await facts())
      if (phase !== 'unloaded' && phase !== 'weights-missing' && phase !== 'failed') {
        await stop()
      }
    }
    // 停止本机模型期间，页面可能新增或删除了连接；写入前重新读取最新配置。
    const current = currentStored()
    const next = applyEndpointPatch(current, patch)
    if (next.idleMinutes !== current.idleMinutes && !Number(process.env.STUDIO_LLM_IDLE_MS)) {
      idleMs = next.idleMinutes * 60_000
      if (idleUntil != null) armIdle()
    }
    persist(next)
    writeError = null
  }

  async function createRemote(input: LlmRemoteInput): Promise<void> {
    const current = currentStored()
    const id = randomUUID()
    const apiKey = input.apiKey?.trim() ?? ''
    const remote = newRemote(id, input, Boolean(apiKey))
    if (apiKey) opts.secrets.set(id, apiKey)
    try {
      persist({ ...current, source: 'remote', remoteId: id, remotes: [...current.remotes, remote] })
    } catch (error) {
      if (apiKey) {
        try { opts.secrets.delete(id) } catch { /* 保留原始保存错误 */ }
      }
      throw error
    }
    writeError = null
  }

  async function updateRemote(id: string, patch: LlmRemotePatch): Promise<void> {
    const current = currentStored()
    const existing = findRemote(current, id)
    const apiKey = patch.apiKey?.trim() ?? ''
    if (patch.clearKey && apiKey) throw new Error('不能同时清空并填写新的 API 密钥')
    const remote = patchedRemote(existing, { ...patch, apiKey })
    const clearingSecret = patch.clearKey === true && existing.apiKeySet
    const changesSecret = Boolean(apiKey) || clearingSecret
    const previousSecret = changesSecret && existing.apiKeySet ? opts.secrets.get(id) : ''
    if (apiKey) opts.secrets.set(id, apiKey)
    else if (clearingSecret) opts.secrets.delete(id)
    try {
      persist({ ...current, remotes: current.remotes.map((item) => (item.id === id ? remote : item)) })
    } catch (error) {
      if (changesSecret) {
        try {
          if (previousSecret) opts.secrets.set(id, previousSecret)
          else opts.secrets.delete(id)
        } catch { /* 保留原始保存错误 */ }
      }
      throw error
    }
    writeError = null
  }

  async function deleteRemote(id: string): Promise<void> {
    const current = currentStored()
    const existing = findRemote(current, id)
    const next: LlmStored = {
      ...current,
      source: current.source === 'remote' && current.remoteId === id ? 'plugin' : current.source,
      remoteId: current.remoteId === id ? null : current.remoteId,
      remotes: current.remotes.filter((item) => item.id !== id),
    }
    persist(next)
    try {
      if (existing.apiKeySet) opts.secrets.delete(id)
    } catch (error) {
      persist(current)
      throw error
    }
    writeError = null
  }

  async function testConnection(input: LlmRemoteTestInput = {}): Promise<LlmTestResult> {
    const stored = currentStored()
    if (input.remoteId !== undefined || input.baseUrl !== undefined || input.model !== undefined) {
      if (input.clearKey && input.apiKey?.trim()) throw new Error('不能同时清空并填写新的 API 密钥')
      const existing = input.remoteId ? findRemote(stored, input.remoteId) : null
      const baseUrl = normalizeBaseUrl(input.baseUrl ?? existing?.baseUrl ?? '')
      const model = normalizeModel(input.model ?? existing?.model ?? '')
      const apiKey = input.apiKey?.trim()
        || (!input.clearKey && existing ? remoteSecret(existing) : '')
      try {
        await probeChat({ baseUrl, apiKey, model })
        return { ok: true, message: '已连通' }
      } catch (err) {
        return { ok: false, message: explainLlmError(err) }
      }
    }
    const active = currentEndpoint(stored)
    if (stored.source === 'plugin') {
      const phase = llmPhase(await facts())
      if (phase === 'weights-missing') return { ok: false, message: '模型文件尚未准备好，准备完成后即可测试连接' }
      if (phase === 'unloaded') return { ok: false, message: '本机模型尚未加载，请先选择“加载”，再测试连接' }
      if (phase === 'failed') {
        return { ok: false, message: llmPluginDetail(phase, null, Date.now(), pluginError) }
      }
      if (phase === 'loading' || phase === 'unloading') {
        return { ok: false, message: '本机模型正在加载或释放，请稍后再测试连接' }
      }
      try {
        await listModels({ baseUrl: active.baseUrl, apiKey: active.apiKey })
        return { ok: true, message: '已连通' }
      } catch (err) {
        return { ok: false, message: explainLlmError(err) }
      }
    }
    if (!active.baseUrl.trim() || !active.model.trim()) {
      return { ok: false, message: '请先填写接口地址和模型名称' }
    }
    try {
      await probeChat({ baseUrl: active.baseUrl, apiKey: active.apiKey, model: active.model })
      return { ok: true, message: '已连通' }
    } catch (err) {
      return { ok: false, message: explainLlmError(err) }
    }
  }

  async function waitUntilDead(pid: number, timeoutMs: number): Promise<void> {
    const began = Date.now()
    while (Date.now() - began < timeoutMs) {
      if (!pidAlive(pid)) return
      await sleep(40)
    }
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      /* already gone */
    }
  }

  async function stop(): Promise<void> {
    plannedStop = true
    loadingSince = null
    disarmIdle()
    const pid = child?.pid ?? readPid(opts.pidFile)
    if (pid == null || !pidAlive(pid)) {
      child = null
      unloading = false
      clearPid(opts.pidFile)
      return
    }
    unloading = true
    try {
      process.kill(pid, 'SIGTERM')
      await waitUntilDead(pid, 3000)
    } finally {
      child = null
      unloading = false
      generating = false
      clearPid(opts.pidFile)
    }
  }

  async function start(): Promise<void> {
    if (starting) return starting
    starting = startPlugin().finally(() => {
      starting = null
    })
    return starting
  }

  async function startPlugin(): Promise<void> {
    plannedStop = false
    loadingSince = Date.now()
    try {
      if (!opts.venvReady() || !selected().weightsReady) {
        pluginError = '模型文件尚未准备好'
        throw new Error(pluginError)
      }
      const existing = readPid(opts.pidFile)
      if (existing && pidAlive(existing) && (await probe(opts.host, opts.port))) {
        pluginError = null
        armIdle()
        return
      }
      if (existing && pidAlive(existing)) {
        const began = Date.now()
        while (Date.now() - began < opts.readyTimeoutMs) {
          if (await probe(opts.host, opts.port)) {
            pluginError = null
            armIdle()
            return
          }
          await sleep(80)
        }
      }
      mkdirSync(dirname(opts.logFile), { recursive: true })
      const logFd = openSync(opts.logFile, 'a')
      try {
        child = spawn(opts.command, selected().args, {
          detached: true,
          stdio: ['ignore', logFd, logFd],
          env: { ...process.env, ...opts.env },
        })
      } finally {
        closeSync(logFd)
      }
      const pid = child.pid
      if (pid == null) {
        pluginError = '本机写作服务未能启动'
        child = null
        throw new Error(pluginError)
      }
      writePid(opts.pidFile, pid)
      child.once('exit', () => {
        if (!plannedStop) pluginError = pluginError ?? '本机写作服务已停止'
        plannedStop = false
        child = null
        generating = false
        disarmIdle()
        clearPid(opts.pidFile)
      })
      const began = Date.now()
      while (Date.now() - began < opts.readyTimeoutMs) {
        if (await probe(opts.host, opts.port)) {
          pluginError = null
          armIdle()
          return
        }
        if (child.exitCode != null) {
          pluginError = '本机写作服务在加载过程中停止'
          throw new Error(pluginError)
        }
        await sleep(80)
      }
      pluginError = '加载超时'
      await stop()
      throw new Error(pluginError)
    } finally {
      loadingSince = null
    }
  }

  async function generate(jobs: GenerateJob[], handlers: LlmGenerateHandlers): Promise<LlmGenerateResult> {
    const stored = currentStored()
    const endpoint = currentEndpoint(stored)
    const usePlugin = stored.source === 'plugin'
    const began = Date.now()
    const failedUsage = (): LlmUsageEvent => ({
      at: Date.now(),
      promptTokens: 0,
      completionTokens: 0,
      durationMs: Date.now() - began,
    })
    try {
      if (usePlugin) {
        const phaseNow = llmPhase(await facts())
        if (phaseNow !== 'ready' && phaseNow !== 'generating') {
          writingKind = 'loading'
          handlers.onStatus?.('loading')
          const loading = start()
          try {
            await rejectWhenAborted(loading, handlers.signal)
          } catch (err) {
            if (handlers.signal?.aborted) {
              void loading.catch(() => {})
              throw new Error(STOPPED)
            }
            throw err
          }
        }
        generating = true
        disarmIdle()
      }
      writingKind = 'generating'
      handlers.onStatus?.('generating')
      if (handlers.signal?.aborted) throw new Error(STOPPED)
      let promptTokens = 0
      let completionTokens = 0
      const sampling = chatSampling(stored.write)
      const rows = await Promise.all(
        jobs.map((job, index) =>
          streamChat({
            baseUrl: endpoint.baseUrl,
            apiKey: endpoint.apiKey,
            model: endpoint.model,
            messages: job.messages,
            onDelta: (delta) => handlers.onDelta(delta, index),
            onReasoning: index === 0 ? handlers.onReasoning : undefined,
            signal: handlers.signal,
            temperature: stored.write.temperature ?? job.temperature ?? sampling.temperature,
            topP: sampling.topP,
            maxTokens: sampling.maxTokens,
          }),
        ),
      )
      for (const tokens of rows) {
        promptTokens += tokens.promptTokens
        completionTokens += tokens.completionTokens
      }
      const event: LlmUsageEvent = {
        at: Date.now(),
        promptTokens,
        completionTokens,
        durationMs: Date.now() - began,
      }
      appendUsage(opts.usageFile, event)
      writeError = null
      return { usage: event, truncated: rows.map((row) => row.finishReason === 'length') }
    } catch (err) {
      if (handlers.signal?.aborted || (err instanceof Error && err.message === STOPPED)) {
        writeError = null
        throw new Error(STOPPED)
      }
      writeError = explainLlmError(err)
      appendUsage(opts.usageFile, failedUsage())
      throw new Error(writeError)
    } finally {
      writingKind = null
      generating = false
      if (usePlugin && (await probe(opts.host, opts.port))) armIdle()
    }
  }

  return { start, stop, snapshot, generate, saveEndpoint, createRemote, updateRemote, deleteRemote, testConnection }
}

let studio: LlmRuntime | null = null
let studioOverride: LlmRuntime | null = null

export function setStudioLlm(runtime: LlmRuntime | null): void {
  studioOverride = runtime
}

export function studioLlm(): LlmRuntime {
  if (studioOverride) return studioOverride
  if (!studio) {
    studio = process.env.STUDIO_LLM_FAKE === '1' ? fakeStudioRuntime() : realStudioRuntime()
  }
  return studio
}

function realStudioRuntime(): LlmRuntime {
  return createLlmRuntime({
    command: VENV_PYTHON,
    host: CATALOG.host,
    port: CATALOG.port,
    pidFile: RUNTIME_PID,
    logFile: RUNTIME_LOG,
    usageFile: RUNTIME_USAGE,
    endpointFile: LLM_SETTINGS_FILE,
    secrets: systemRemoteSecrets,
    idleMs: loadStored(LLM_SETTINGS_FILE).idleMinutes * 60_000,
    readyTimeoutMs: 120_000,
    env: mlxServerEnv(),
    venvReady,
    select: (pluginId) => {
      const model = requirePlugin(pluginId)
      return {
        identity: pluginIdentity(model),
        args: mlxServerArgs(model),
        weightsReady: weightsReadyFor(model),
      }
    },
  })
}

function fakeStudioRuntime(): LlmRuntime {
  const fake = join(dirname(fileURLToPath(import.meta.url)), '../../tests/llm/llmFakeServer.mjs')
  const port = 18801
  const idleMs = Number(process.env.STUDIO_LLM_IDLE_MS) || LLM_IDLE_MS
  const args = [fake, String(port)]
  return createLlmRuntime({
    command: process.execPath,
    host: '127.0.0.1',
    port,
    pidFile: RUNTIME_FAKE_PID,
    logFile: RUNTIME_FAKE_LOG,
    usageFile: RUNTIME_FAKE_USAGE,
    endpointFile: LLM_SETTINGS_FILE,
    secrets: process.env.STUDIO_LLM_FAKE === '1' ? memoryRemoteSecrets() : systemRemoteSecrets,
    idleMs,
    readyTimeoutMs: 8_000,
    venvReady: () => true,
    select: (pluginId) => {
      const model = requirePlugin(pluginId)
      return {
        identity: { ...pluginIdentity(model, '127.0.0.1', port), pluginModel: 'fake' },
        args,
        weightsReady: true,
      }
    },
  })
}

export { LLM_IDLE_MS }

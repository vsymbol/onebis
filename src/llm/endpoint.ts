import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { CATALOG, DEFAULT_PLUGIN_ID, requirePlugin, storedPluginId } from '../../local-llm/paths.mjs'
import { writeFileAtomic } from '../core/atomicFile.ts'
import { LLM_IDLE_MS, type LlmWritingKind } from './status.ts'

export type LlmSource = 'plugin' | 'remote'

export type LlmEndpoint = {
  baseUrl: string
  model: string
  apiKey: string
}

export type LlmRemote = {
  id: string
  name: string
  baseUrl: string
  model: string
  /** 非密钥元数据；真正的 API 密钥只在系统钥匙串中。 */
  apiKeySet: boolean
}

export type LlmWrite = {
  /** null 表示跟随各方案的建议温度；数字为手动覆盖全部方案。 */
  temperature: number | null
  maxTokens: number
}

export type LlmStored = {
  source: LlmSource
  pluginId: string
  remoteId: string | null
  remotes: LlmRemote[]
  write: LlmWrite
  idleMinutes: number
}

export type LlmEndpointPublic = {
  source: LlmSource
  pluginId: string
  remoteId: string | null
  baseUrl: string
  model: string
  apiKeySet: boolean
  remotes: LlmRemote[]
}

export type LlmEndpointPatch = {
  source: LlmSource
  pluginId?: string
  remoteId?: string
  /** null 表示清掉手动温度，恢复按方案。 */
  temperature?: number | null
  maxTokens?: number
  idleMinutes?: number
}

export type LlmRemoteInput = {
  name: string
  baseUrl: string
  model: string
  apiKey?: string
}

export type LlmRemotePatch = Partial<LlmRemoteInput> & { clearKey?: boolean }

export type LlmRemoteTestInput = {
  remoteId?: string
  baseUrl?: string
  model?: string
  apiKey?: string
  clearKey?: boolean
}

export function defaultWrite(): LlmWrite {
  return {
    temperature: null,
    maxTokens: Number(CATALOG.maxTokens),
  }
}

function defaultIdleMinutes(): number {
  return LLM_IDLE_MS / 60_000
}

export function defaultStored(): LlmStored {
  return {
    source: 'plugin',
    pluginId: DEFAULT_PLUGIN_ID,
    remoteId: null,
    remotes: [],
    write: defaultWrite(),
    idleMinutes: defaultIdleMinutes(),
  }
}

function normalizeIdleMinutes(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 60) {
    throw new Error('空闲时间请填写 1 到 60 分钟')
  }
  return value
}

function normalizeWrite(partial: { temperature: number | null; maxTokens: number }): LlmWrite {
  const { temperature, maxTokens } = partial
  if (temperature != null && (!Number.isFinite(temperature) || temperature < 0 || temperature > 2)) {
    throw new Error('温度请填写 0 到 2 之间的数值')
  }
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 8192) {
    throw new Error('最大输出 Token 请填写 1 到 8192 之间的数值')
  }
  return { temperature, maxTokens }
}

function defaultBaseUrl(host: string, port: number): string {
  return `http://${host}:${port}/v1`
}

export function pluginEndpoint(host: string, port: number, model: string): LlmEndpoint {
  return { baseUrl: defaultBaseUrl(host, port), model, apiKey: '' }
}

function normalizeRemoteName(raw: string): string {
  const name = raw.trim()
  if (!name) throw new Error('请填写连接名称')
  if (name.length > 80) throw new Error('连接名称最多 80 个字')
  return name
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error('请填写接口地址')
  let url: URL
  try {
    url = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`)
  } catch {
    throw new Error('请填写有效的 HTTP 或 HTTPS 接口地址')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('请填写有效的 HTTP 或 HTTPS 接口地址')
  let path = url.pathname.replace(/\/+$/, '')
  if (!path || path === '/') path = '/v1'
  return `${url.protocol}//${url.host}${path}`
}

export function normalizeModel(raw: string): string {
  const model = raw.trim()
  if (!model) throw new Error('请填写模型名称')
  if (model.length > 200) throw new Error('模型名称最多 200 个字')
  return model
}

function joinV1Path(baseUrl: string, leaf: string): string {
  const normalized = normalizeBaseUrl(baseUrl)
  if (normalized.endsWith(`/${leaf}`)) return normalized
  return `${normalized}/${leaf}`
}

export function chatCompletionsUrl(baseUrl: string): string {
  return joinV1Path(baseUrl, 'chat/completions')
}

export function modelsUrl(baseUrl: string): string {
  return joinV1Path(baseUrl, 'models')
}

export function findRemote(stored: LlmStored, remoteId: string | null | undefined): LlmRemote {
  const remote = stored.remotes.find((item) => item.id === remoteId)
  if (remote) return remote
  if (remoteId) throw new Error('外部接口不存在或已删除，请刷新后重试')
  throw new Error('请选择一个已保存的外部接口')
}

function activeRemote(stored: LlmStored): LlmRemote | null {
  return stored.source === 'remote' ? findRemote(stored, stored.remoteId) : null
}

export function activeEndpoint(stored: LlmStored, plugin: LlmEndpoint, apiKey = ''): LlmEndpoint {
  if (stored.source === 'plugin') return plugin
  const remote = activeRemote(stored)!
  return { baseUrl: remote.baseUrl, model: remote.model, apiKey }
}

export function writingLine(source: LlmSource, pluginLine: string, writingKind: LlmWritingKind): string {
  if (writingKind === 'loading') return '正在加载'
  if (writingKind === 'generating') return '正在生成'
  return source === 'plugin' ? pluginLine : ''
}

export function publicEndpoint(stored: LlmStored, plugin: LlmEndpoint): LlmEndpointPublic {
  const active = activeEndpoint(stored, plugin)
  const remote = activeRemote(stored)
  return {
    source: stored.source,
    pluginId: stored.pluginId,
    remoteId: stored.remoteId,
    baseUrl: active.baseUrl,
    model: active.model,
    apiKeySet: remote?.apiKeySet ?? false,
    remotes: stored.remotes.map((item) => ({ ...item })),
  }
}

function readRemote(raw: unknown): LlmRemote {
  if (!raw || typeof raw !== 'object') throw new Error('外部接口配置无效')
  const rec = raw as Record<string, unknown>
  if (typeof rec.id !== 'string' || !rec.id) throw new Error('外部接口标识无效')
  return {
    id: rec.id,
    name: normalizeRemoteName(typeof rec.name === 'string' ? rec.name : ''),
    baseUrl: normalizeBaseUrl(typeof rec.baseUrl === 'string' ? rec.baseUrl : ''),
    model: normalizeModel(typeof rec.model === 'string' ? rec.model : ''),
    apiKeySet: rec.apiKeySet === true,
  }
}

function readWrite(raw: unknown): LlmWrite {
  const fallback = defaultWrite()
  if (!raw || typeof raw !== 'object') return fallback
  const rec = raw as Record<string, unknown>
  return normalizeWrite({
    temperature: typeof rec.temperature === 'number' ? rec.temperature : null,
    maxTokens: typeof rec.maxTokens === 'number' ? rec.maxTokens : fallback.maxTokens,
  })
}

function readIdleMinutes(raw: unknown): number {
  if (typeof raw === 'number') return normalizeIdleMinutes(raw)
  return defaultIdleMinutes()
}

export function loadStored(file: string): LlmStored {
  if (!existsSync(file)) return defaultStored()
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  const source = raw.source === 'remote' ? 'remote' : 'plugin'
  const remoteId = typeof raw.remoteId === 'string' && raw.remoteId ? raw.remoteId : null
  const remotes = Array.isArray(raw.remotes) ? raw.remotes.map(readRemote) : []
  if (source === 'remote') findRemote({ ...defaultStored(), remotes }, remoteId)
  return {
    source,
    pluginId: storedPluginId(raw),
    remoteId,
    remotes,
    write: readWrite(raw.write),
    idleMinutes: readIdleMinutes(raw.idleMinutes),
  }
}

function nextWrite(current: LlmStored, patch: LlmEndpointPatch): LlmWrite {
  if (patch.temperature === undefined && patch.maxTokens === undefined) return current.write
  return normalizeWrite({
    temperature: patch.temperature !== undefined ? patch.temperature : current.write.temperature,
    maxTokens: patch.maxTokens ?? current.write.maxTokens,
  })
}

function nextIdleMinutes(current: LlmStored, patch: LlmEndpointPatch): number {
  if (patch.idleMinutes == null) return current.idleMinutes
  return normalizeIdleMinutes(patch.idleMinutes)
}

export function applyEndpointPatch(current: LlmStored, patch: LlmEndpointPatch): LlmStored {
  const pluginId = patch.pluginId == null ? current.pluginId : requirePlugin(patch.pluginId).id
  const write = nextWrite(current, patch)
  const idleMinutes = nextIdleMinutes(current, patch)
  if (patch.source === 'plugin') {
    return { ...current, source: 'plugin', pluginId, write, idleMinutes }
  }
  const remoteId = patch.remoteId ?? current.remoteId
  findRemote(current, remoteId)
  return { ...current, source: 'remote', pluginId, remoteId, write, idleMinutes }
}

export function newRemote(id: string, input: LlmRemoteInput, apiKeySet: boolean): LlmRemote {
  return {
    id,
    name: normalizeRemoteName(input.name),
    baseUrl: normalizeBaseUrl(input.baseUrl),
    model: normalizeModel(input.model),
    apiKeySet,
  }
}

export function patchedRemote(remote: LlmRemote, patch: LlmRemotePatch): LlmRemote {
  if (patch.clearKey && patch.apiKey) throw new Error('不能同时清空并填写新的 API 密钥')
  return {
    ...remote,
    ...(patch.name !== undefined ? { name: normalizeRemoteName(patch.name) } : {}),
    ...(patch.baseUrl !== undefined ? { baseUrl: normalizeBaseUrl(patch.baseUrl) } : {}),
    ...(patch.model !== undefined ? { model: normalizeModel(patch.model) } : {}),
    ...(patch.clearKey ? { apiKeySet: false } : {}),
    ...(patch.apiKey ? { apiKeySet: true } : {}),
  }
}

export function saveStored(file: string, stored: LlmStored): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileAtomic(file, `${JSON.stringify(stored, null, 2)}\n`, 0o600)
}

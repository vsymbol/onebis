import type { Block } from '../../../src/core/blocks.ts'
import type { ArticleCover } from '../../../src/core/article.ts'
import type { Stage } from '../../../src/core/status.ts'
import { explainLlmError } from '../../../src/llm/errors.ts'
import type { LlmGenerateHandlers, LlmWriteStream } from '../../../src/llm/status.ts'
import type {
  LlmEndpointPatch,
  LlmRemoteInput,
  LlmRemotePatch,
  LlmRemoteTestInput,
} from '../../../src/llm/endpoint.ts'
import type { LlmView } from '../../../src/llm/runtime.ts'
import type { LlmUsageEvent } from '../../../src/llm/usage.ts'
import type { Ship, ShipEntry, ShipOutlet, ShipPatch, StudioLine } from '../../../src/core/ship.ts'
import type {
  SkillAgentId,
  SkillsOverviewPayload,
} from '../../../src/core/skills.ts'
import type { BrowseEntry, SettingsPayload } from '../../../src/config.ts'
import type { PlatformRail } from '../../../src/core/manuscript.ts'
import { apiText, type ApiMessageKey } from '../../../src/locale/apiCopy.ts'
import { getLocale } from './locale.tsx'

function studioFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers)
  headers.set('accept-language', getLocale())
  return fetch(input, { ...init, headers })
}

function failText(key: ApiMessageKey): string {
  return apiText(getLocale(), key)
}

export async function getJson<T>(path: string): Promise<T> {
  const r = await studioFetch(path)
  if (!r.ok) throw await errorFrom(r, failText('checkFailed'))
  return r.json() as Promise<T>
}

export class ApiError extends Error {
  readonly status: number
  readonly revision?: string
  constructor(message: string, status: number, revision?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.revision = revision
  }
}

export const deskClientId = crypto.randomUUID()

async function errorFrom(response: Response, fallback: string): Promise<ApiError> {
  let message = fallback
  let revision: string | undefined
  try {
    const payload = (await response.json()) as { error?: unknown; revision?: unknown }
    if (typeof payload.error === 'string' && payload.error) message = payload.error
    if (typeof payload.revision === 'string') revision = payload.revision
  } catch {
    /* 保留默认说明 */
  }
  return new ApiError(message, response.status, revision)
}

async function sendJson<T>(method: 'POST' | 'PATCH' | 'PUT', url: string, body: unknown, fallback: ApiMessageKey): Promise<T> {
  const r = await studioFetch(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!r.ok) throw await errorFrom(r, failText(fallback))
  return r.json() as Promise<T>
}

export const postJson = <T>(url: string, body: unknown) => sendJson<T>('POST', url, body, 'saveFailed')

export const patchJson = <T>(url: string, patch: unknown) => sendJson<T>('PATCH', url, patch, 'saveFailed')

const putJson = <T>(url: string, body: unknown) => sendJson<T>('PUT', url, body, 'saveFailed')

export async function deleteJson<T>(url: string): Promise<T> {
  const r = await studioFetch(url, { method: 'DELETE' })
  if (!r.ok) throw await errorFrom(r, failText('deleteFailed'))
  return r.json() as Promise<T>
}

export type UploadedMedia = { file: string; path: string; size: number }

export async function uploadMedia(line: string, id: string, file: File, kind: 'video' | 'image'): Promise<UploadedMedia> {
  const fallbackType = kind === 'video' ? 'video/mp4' : 'image/png'
  const response = await studioFetch(`/api/media/${encodeURIComponent(line)}/${encodeURIComponent(id)}/${kind}`, {
    method: 'POST',
    headers: { 'content-type': file.type || fallbackType, 'x-file-name': encodeURIComponent(file.name) },
    body: file,
  })
  if (!response.ok) throw await errorFrom(response, kind === 'video' ? 'Video upload failed' : 'Image upload failed')
  return response.json() as Promise<UploadedMedia>
}

export function mediaAssetUrl(line: string, id: string, file: string): string {
  return `/media/${encodeURIComponent(line)}/${encodeURIComponent(id)}/assets/${encodeURIComponent(file)}`
}

/** 在系统文件管理器中打开配图所在位置并选中文件。 */
export async function revealMedia(line: string, id: string, file: string): Promise<void> {
  await postJson('/api/reveal-file', { channel: line, id, file })
}

export async function deletePiece(api: string, id: string): Promise<void> {
  const r = await studioFetch(`${api}/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!r.ok) throw await errorFrom(r, failText('deleteFailed'))
}

export function loadSspaiLogin() {
  return getJson<{ connected: boolean }>('/api/platform-logins/sspai')
}

export function connectSspai(token: string) {
  return putJson<{ connected: boolean }>('/api/platform-logins/sspai', { token })
}

export function disconnectSspai() {
  return deleteJson<{ connected: boolean }>('/api/platform-logins/sspai')
}

export function uploadSspaiImage(input: { filename: string; contentType: string; dataBase64: string }) {
  return postJson<{ url: string }>('/api/platform-logins/sspai/images', input)
}

export type { StudioLine }

/** 发布记录：各产线稿件共有。 */
export type ShipMeta = {
  ship: Ship
  publishedAt: string | null
}

export type ShipMetaPatch = {
  ship?: ShipPatch
}

import type { Readiness } from '../../../src/core/exportGate.ts'

export type { Readiness }

export type ArtifactInfo = { kind: 'note' | 'review'; name: string; size: number; updatedAt: string }

export type ManuscriptListPayload<T> = { items: T[]; readErrors: string[] }

export type ArticleRow = ShipMeta & {
  id: string
  title: string
  stage: Stage
  contentType: string
  revision: string
  publishedBehind: boolean
  updatedAt: string
}

export const loadArticles = () => getJson<ManuscriptListPayload<ArticleRow>>('/api/articles')

type ArticleFigure = { file: string; caption: string; width?: number; height?: number }



export type ArticleDetail = ArticleRow & {
  kind: 'article'
  publishedRevision: string | null
  file: string
  html: string
  pasteHtml: string
  figures: ArticleFigure[]
  cover: (ArticleCover & { width?: number; height?: number }) | null
  coverNote: string
  digest: string
  sourceUrl: string
  blocks: Block[]
  watermark: boolean
  readiness: Readiness
  artifacts: ArtifactInfo[]
  generated: string[]
}

export type ArticleDoc = ArticleDetail

export const loadArticle = (id: string) => getJson<ArticleDoc>(`/api/articles/${encodeURIComponent(id)}`)

export type ArticlePatch = ShipMetaPatch & {
  expectedRevision: string
  clientId?: string
  title?: string
  digest?: string
  sourceUrl?: string
  blocks?: Block[]
  blockEdit?: { index: number; block: Block }
  cover?: ArticleCover | null
  coverNote?: string
  generatedText?: string
}

export async function patchArticle(id: string, patch: ArticlePatch): Promise<ArticleDoc> {
  return patchJson<ArticleDoc>(`/api/articles/${encodeURIComponent(id)}`, { ...patch, clientId: patch.clientId ?? deskClientId })
}

export async function setArticleStage(id: string, stage: Stage, expectedRevision: string): Promise<ArticleDoc> {
  return postJson<ArticleDoc>(`/api/articles/${encodeURIComponent(id)}/stage`, {
    stage,
    expectedRevision,
    clientId: deskClientId,
  })
}

type QueueNextAction = 'copy' | 'write' | 'stats' | 'none'

export type QueueItem = {
  collection: string
  id: string
  title: string
  stage: Stage
  contentType: string
  publishedBehind: boolean
  href: string
  publishedAt: string | null
  updatedAt: string
  nextAction: QueueNextAction
}

type ShippedItem = QueueItem & {
  outlets: (ShipEntry & { outlet: ShipOutlet })[]
  statsDue: ShipOutlet[]
}

export type QueuePayload = {
  draft: QueueItem[]
  review: QueueItem[]
  published: ShippedItem[]
  readErrors: string[]
}

export const loadQueue = () => getJson<QueuePayload>('/api/queue')

export type { BrowseEntry, SettingsPayload }

export const loadSettings = () => getJson<SettingsPayload>('/api/settings')

export const saveSettings = (patch: { contentRoot?: string; platformRail?: PlatformRail }) =>
  patchJson<SettingsPayload>('/api/settings', patch)

export const browseDirectory = (dir: string) =>
  getJson<{ entries: BrowseEntry[] }>(`/api/browse?path=${encodeURIComponent(dir)}`)

type SearchHit = { field: 'title' | 'digest' | 'body'; snippet: string }

export type SearchItem = {
  collection: string
  id: string
  title: string
  href: string
  hits: SearchHit[]
}

export type SearchPayload = { query: string; total: number; items: SearchItem[] }

export const loadSearch = (query: string) => getJson<SearchPayload>(`/api/search?q=${encodeURIComponent(query)}`)

export type { SkillAgentId }

export type SkillsPayload = SkillsOverviewPayload

export const loadSkills = () => getJson<SkillsPayload>('/api/skills')

export type SkillFilePayload = { path: string; text: string; truncated: boolean }

export const loadSkillFile = (dir: string, relPath: string) =>
  getJson<SkillFilePayload>(`/api/skills/file?dir=${encodeURIComponent(dir)}&path=${encodeURIComponent(relPath)}`)

export const toggleSkill = (dir: string, enabled: boolean) =>
  postJson<SkillsPayload>('/api/skills/toggle', { dir, enabled })

export const linkSkillAgent = (dir: string, agent: SkillAgentId, linked: boolean) =>
  postJson<SkillsPayload>('/api/skills/link', { dir, agent, linked })

export type Account = {
  line?: string
  name: string
  avatarUrl: string
  promise: string
  handle?: string
  title?: string
  location?: string
  pyramid: {
    idea: string
    aims: string[]
    layers: { name: string; job: string; href?: string; open?: string }[]
  }
}

export const loadAccount = (line: string = 'wechat') => getJson<Account>(`/api/account/${line}`)

export type LlmPayload = LlmView

async function readError(r: Response, fallback: string): Promise<string> {
  try {
    const payload = (await r.json()) as { error?: unknown }
    if (typeof payload.error === 'string' && payload.error) return payload.error
  } catch {
    /* keep default */
  }
  return fallback
}

function emitLlmChanged() {
  window.dispatchEvent(new Event('studio-llm'))
}

export type McpToolCatalogEntry = {
  name: string
  title?: string
  description?: string
  inputSchema?: {
    properties?: Record<string, unknown>
    required?: string[]
  }
  annotations?: {
    readOnlyHint?: boolean
    destructiveHint?: boolean
    idempotentHint?: boolean
  }
}

export const loadMcpToolCatalog = () =>
  getJson<{ tools: McpToolCatalogEntry[] }>('/api/mcp/tools')

export const loadLlm = () => getJson<LlmPayload>('/api/llm')

export async function saveLlmEndpoint(patch: LlmEndpointPatch): Promise<LlmPayload> {
  const r = await studioFetch('/api/llm/endpoint', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  })
  emitLlmChanged()
  if (!r.ok) throw new Error(await readError(r, failText('saveFailed')))
  return r.json() as Promise<LlmPayload>
}

export type { LlmRemoteInput, LlmRemotePatch }

async function llmMutation(path: string, method: string, body?: unknown): Promise<LlmPayload> {
  const r = await studioFetch(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  emitLlmChanged()
  if (!r.ok) throw new Error(await readError(r, failText('saveFailed')))
  return r.json() as Promise<LlmPayload>
}

export const createLlmRemote = (input: LlmRemoteInput) => llmMutation('/api/llm/remotes', 'POST', input)

export const updateLlmRemote = (id: string, patch: LlmRemotePatch) =>
  llmMutation(`/api/llm/remotes/${encodeURIComponent(id)}`, 'PATCH', patch)

export const deleteLlmRemote = (id: string) =>
  llmMutation(`/api/llm/remotes/${encodeURIComponent(id)}`, 'DELETE')

export async function testLlm(input?: LlmRemoteTestInput): Promise<LlmPayload & { ok: boolean; message: string }> {
  const r = await studioFetch('/api/llm/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input ?? {}),
  })
  emitLlmChanged()
  if (!r.ok) throw new Error(await readError(r, failText('testFailed')))
  return r.json() as Promise<LlmPayload & { ok: boolean; message: string }>
}

export async function startLlm(): Promise<LlmPayload> {
  const r = await studioFetch('/api/llm/start', { method: 'POST', headers: { 'content-type': 'application/json' } })
  emitLlmChanged()
  if (!r.ok) throw new Error(await readError(r, failText('modelLoadFailed')))
  return r.json() as Promise<LlmPayload>
}

export async function stopLlm(): Promise<LlmPayload> {
  const r = await studioFetch('/api/llm/stop', { method: 'POST', headers: { 'content-type': 'application/json' } })
  emitLlmChanged()
  if (!r.ok) throw new Error(await readError(r, failText('modelReleaseFailed')))
  return r.json() as Promise<LlmPayload>
}

/** 生成结果：用量，加上因触到最长写出被截断的方案下标。 */
export type LlmGenerateOutcome = LlmUsageEvent & { truncated: number[] }

export async function generateLlm(
  payload: Record<string, unknown>,
  handlers: LlmGenerateHandlers,
): Promise<LlmGenerateOutcome> {
  const began = Date.now()
  let r: Response
  try {
    r = await studioFetch('/api/llm/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: handlers.signal,
    })
  } catch (err) {
    if (handlers.signal?.aborted) throw new Error(failText('stopped'))
    throw new Error(explainLlmError(err, getLocale()))
  }
  if (!r.ok) throw new Error(await readError(r, failText('generateFailed')))
  if (!r.body) throw new Error(failText('generateFailed'))
  let announced = false
  function announce() {
    if (announced) return
    announced = true
    emitLlmChanged()
  }
  type LineEvent = {
    error?: string
    status?: LlmWriteStream
    reasoning?: string
    delta?: string
    deltaAt?: number
    usage?: LlmUsageEvent
    truncated?: number[]
  }
  // 纯解析：事件字段在循环作用域里应用，避免闭包赋值让 TypeScript 放弃流收窄。
  function parseLine(raw: string): LineEvent | null {
    const trimmed = raw.replace(/\r$/, '').trim()
    if (!trimmed.startsWith('data:')) return null
    const data = trimmed.replace(/^data:\s*/, '').trim()
    if (!data) return null
    let json: {
      delta?: string
      index?: number
      reasoning?: string
      status?: string
      done?: boolean
      usage?: LlmUsageEvent
      truncated?: number[]
      error?: string
    }
    try {
      json = JSON.parse(data) as typeof json
    } catch {
      return null
    }
    return {
      error: typeof json.error === 'string' && json.error ? json.error : undefined,
      status: json.status === 'loading' || json.status === 'generating' ? json.status : undefined,
      reasoning: typeof json.reasoning === 'string' && json.reasoning ? json.reasoning : undefined,
      delta: typeof json.delta === 'string' && json.delta ? json.delta : undefined,
      deltaAt: typeof json.index === 'number' ? json.index : undefined,
      usage: json.done && json.usage ? json.usage : undefined,
      truncated: json.done && Array.isArray(json.truncated) ? json.truncated : undefined,
    }
  }
  function applyEvent(event: LineEvent): void {
    if (event.error) throw new Error(event.error)
    if (event.status) {
      announce()
      handlers.onStatus?.(event.status)
    }
    if (event.reasoning) {
      gotText = true
      handlers.onReasoning?.(event.reasoning)
    }
    if (event.delta) {
      gotText = true
      announce()
      handlers.onDelta(event.delta, event.deltaAt ?? 0)
    }
  }
  let gotText = false
  try {
    const reader = r.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    let usage: LlmUsageEvent | null = null
    let truncated: number[] = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const line of lines) {
        const event = parseLine(line)
        if (event) {
          applyEvent(event)
          if (event.usage) usage = event.usage
          if (event.truncated) truncated = event.truncated
        }
      }
    }
    buf += decoder.decode()
    if (buf.trim()) {
      const event = parseLine(buf)
      if (event) {
        applyEvent(event)
        if (event.usage) usage = event.usage
        if (event.truncated) truncated = event.truncated
      }
    }
    if (usage) return { ...usage, truncated }
    if (gotText) {
      return { at: Date.now(), promptTokens: 0, completionTokens: 0, durationMs: Date.now() - began, truncated }
    }
    throw new Error(failText('nothingWritten'))
  } catch (err) {
    if (handlers.signal?.aborted) throw new Error(failText('stopped'))
    throw err
  } finally {
    emitLlmChanged()
  }
}



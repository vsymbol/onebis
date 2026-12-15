import { readFileSync } from 'node:fs'
import { json, requestPath, type ApiRequest, type ApiResult } from '../http.ts'
import { apiText, presentError } from '../locale/apiCopy.ts'
import { collectMaterials, manuscriptRel, WRITER_PROMPT_FILE, writerPrompt } from './context.ts'
import type { LlmEndpointPatch, LlmRemoteInput, LlmRemotePatch, LlmRemoteTestInput } from './endpoint.ts'
import { fieldMessages, trialMessages, type ChatMessage, type FieldNeighbors } from './prompt.ts'
import { studioLlm, type GenerateJob, type LlmRuntime } from './runtime.ts'
import { defaultWriteSchemeIds, runnableWriteSchemes } from './schemes.ts'

function readInstruction(rec: Record<string, unknown>): string {
  return typeof rec.instruction === 'string' ? rec.instruction : ''
}

function readNeighbors(rec: Record<string, unknown>): FieldNeighbors | undefined {
  if (!rec.neighbors || typeof rec.neighbors !== 'object') return undefined
  const row = rec.neighbors as Record<string, unknown>
  const before = typeof row.before === 'string' ? row.before : ''
  const after = typeof row.after === 'string' ? row.after : ''
  if (!before.trim() && !after.trim()) return undefined
  return {
    ...(before.trim() ? { before } : {}),
    ...(after.trim() ? { after } : {}),
  }
}

function parseGenerateBody(raw: string): Record<string, unknown> {
  let data: unknown
  try {
    data = JSON.parse(raw || '{}')
  } catch {
    throw new Error('请检查修改数据的格式')
  }
  if (!data || typeof data !== 'object') throw new Error('请检查修改数据的格式')
  return data as Record<string, unknown>
}

function postedMaterials(rec: Record<string, unknown>): { title: string; text: string; use?: string }[] {
  if (!Array.isArray(rec.materials)) return []
  return rec.materials.flatMap((row) => {
    if (!row || typeof row !== 'object') return []
    const item = row as Record<string, unknown>
    if (typeof item.title !== 'string' || typeof item.text !== 'string') return []
    return [
      {
        title: item.title,
        text: item.text,
        ...(typeof item.use === 'string' && item.use.trim() ? { use: item.use } : {}),
      },
    ]
  })
}

function readSchemeIds(rec: Record<string, unknown>): string[] {
  if (!Array.isArray(rec.schemes)) return defaultWriteSchemeIds()
  return rec.schemes.filter((id): id is string => typeof id === 'string' && id.trim() !== '')
}

function jobsFromRecord(rec: Record<string, unknown>, writer: string): GenerateJob[] {
  if (typeof rec.prompt === 'string' && rec.prompt.trim()) {
    return [{ messages: trialMessages(writer, rec.prompt.trim()) }]
  }
  if (typeof rec.stage !== 'string' || !rec.stage || typeof rec.field !== 'string' || !rec.field) {
    throw new Error('请检查修改数据的格式')
  }
  const articleId = typeof rec.articleId === 'string' ? rec.articleId : ''
  const materials = articleId ? collectMaterials(articleId) : postedMaterials(rec)
  const currentText = typeof rec.currentText === 'string' ? rec.currentText : ''
  const schemes = runnableWriteSchemes(readSchemeIds(rec), currentText)
  if (!schemes.length) throw new Error('请选择适用于当前栏位的写作方式')
  const shared = {
    writer,
    stage: rec.stage,
    field: rec.field,
    currentText,
    instruction: readInstruction(rec),
    neighbors: readNeighbors(rec),
    materials,
  }
  return schemes.map((scheme) => ({
    messages: fieldMessages({ ...shared, scheme }),
    temperature: scheme.temperature,
  }))
}

export function messageJobsForGenerate(raw: string, writer: string): GenerateJob[] {
  return jobsFromRecord(parseGenerateBody(raw), writer)
}

export function messagesForGenerate(raw: string, writer: string): ChatMessage[] {
  const first = messageJobsForGenerate(raw, writer)[0]
  if (!first) throw new Error('请选择适用于当前栏位的写作方式')
  return first.messages
}

function endpointPatchFrom(raw: string): LlmEndpointPatch {
  let data: unknown
  try {
    data = JSON.parse(raw || '{}')
  } catch {
    throw new Error('请检查修改数据的格式')
  }
  if (!data || typeof data !== 'object') throw new Error('请检查修改数据的格式')
  const rec = data as Record<string, unknown>
  if (rec.source !== 'plugin' && rec.source !== 'remote') throw new Error('请选择连接方式')
  return {
    source: rec.source,
    pluginId: typeof rec.pluginId === 'string' ? rec.pluginId : undefined,
    remoteId: typeof rec.remoteId === 'string' ? rec.remoteId : undefined,
    temperature:
      rec.temperature === null
        ? null
        : typeof rec.temperature === 'number'
          ? rec.temperature
          : undefined,
    maxTokens: typeof rec.maxTokens === 'number' ? rec.maxTokens : undefined,
    idleMinutes: typeof rec.idleMinutes === 'number' ? rec.idleMinutes : undefined,
  }
}

function remoteInputFrom(raw: string, partial: false): LlmRemoteInput
function remoteInputFrom(raw: string, partial: true): LlmRemotePatch & { remoteId?: string }
function remoteInputFrom(raw: string, partial: boolean): LlmRemoteInput | (LlmRemotePatch & { remoteId?: string }) {
  let data: unknown
  try {
    data = JSON.parse(raw || '{}')
  } catch {
    throw new Error('请检查修改数据的格式')
  }
  if (!data || typeof data !== 'object') throw new Error('请检查修改数据的格式')
  const rec = data as Record<string, unknown>
  const read = (key: string) => (typeof rec[key] === 'string' ? rec[key] : undefined)
  const name = read('name')
  const baseUrl = read('baseUrl')
  const model = read('model')
  const apiKey = read('apiKey')
  if (!partial && (name === undefined || baseUrl === undefined || model === undefined)) {
    throw new Error('请填写连接名称、接口地址和模型名称')
  }
  return {
    ...(typeof rec.remoteId === 'string' ? { remoteId: rec.remoteId } : {}),
    ...(name !== undefined ? { name } : {}),
    ...(baseUrl !== undefined ? { baseUrl } : {}),
    ...(model !== undefined ? { model } : {}),
    ...(apiKey !== undefined ? { apiKey } : {}),
    ...(partial && rec.clearKey === true ? { clearKey: true } : {}),
  }
}

function remoteTestFrom(raw: string): LlmRemoteTestInput {
  const patch = remoteInputFrom(raw, true)
  return {
    remoteId: patch.remoteId,
    baseUrl: patch.baseUrl,
    model: patch.model,
    apiKey: patch.apiKey,
    clearKey: patch.clearKey,
  }
}

export async function handleLlmApi(
  u: URL,
  req: ApiRequest = {},
  runtime: LlmRuntime = studioLlm(),
): Promise<ApiResult | null> {
  const p = requestPath(u)
  if (!p.startsWith('/api/llm')) return null
  const method = (req.method ?? 'GET').toUpperCase()
  const locale = req.locale ?? 'zh'
  if (p === '/api/llm' && method === 'GET') return json(200, await runtime.snapshot())
  if (p === '/api/llm/start' && method === 'POST') {
    try {
      await runtime.start()
      return json(200, await runtime.snapshot())
    } catch (err) {
      const view = await runtime.snapshot()
      return json(409, { ...view, error: err instanceof Error ? presentError(err.message, locale) : apiText(locale, 'loadFailed') })
    }
  }
  if (p === '/api/llm/stop' && method === 'POST') {
    await runtime.stop()
    return json(200, await runtime.snapshot())
  }
  if (p === '/api/llm/endpoint' && method === 'POST') {
    try {
      await runtime.saveEndpoint(endpointPatchFrom(req.body ?? ''))
      return json(200, await runtime.snapshot())
    } catch (err) {
      const view = await runtime.snapshot()
      return json(400, { ...view, error: err instanceof Error ? presentError(err.message, locale) : apiText(locale, 'saveFailed') })
    }
  }
  if (p === '/api/llm/remotes' && method === 'POST') {
    try {
      await runtime.createRemote(remoteInputFrom(req.body ?? '', false))
      return json(200, await runtime.snapshot())
    } catch (err) {
      const view = await runtime.snapshot()
      return json(400, { ...view, error: err instanceof Error ? presentError(err.message, locale) : apiText(locale, 'saveFailed') })
    }
  }
  const remoteMatch = /^\/api\/llm\/remotes\/([A-Za-z0-9_-]+)$/.exec(p)
  if (remoteMatch && (method === 'PATCH' || method === 'DELETE')) {
    const id = decodeURIComponent(remoteMatch[1]!)
    try {
      if (method === 'PATCH') await runtime.updateRemote(id, remoteInputFrom(req.body ?? '', true))
      else await runtime.deleteRemote(id)
      return json(200, await runtime.snapshot())
    } catch (err) {
      const view = await runtime.snapshot()
      const fallback = method === 'PATCH' ? 'saveFailed' : 'deleteFailed'
      return json(400, { ...view, error: err instanceof Error ? presentError(err.message, locale) : apiText(locale, fallback) })
    }
  }
  if (p === '/api/llm/test' && method === 'POST') {
    try {
      const result = await runtime.testConnection(remoteTestFrom(req.body ?? ''))
      const view = await runtime.snapshot()
      return json(200, { ...view, ok: result.ok, message: result.message })
    } catch (err) {
      const view = await runtime.snapshot()
      return json(400, { ...view, error: err instanceof Error ? presentError(err.message, locale) : apiText(locale, 'testFailed') })
    }
  }
  if (p === '/api/llm/generate') {
    if (method !== 'POST') return json(405, { error: 'Method Not Allowed' })
    return json(404, { error: 'Not Found' })
  }
  return json(404, { error: 'Not Found' })
}

export function generateMessagesOrThrow(raw: string): GenerateJob[] {
  const rec = parseGenerateBody(raw)
  const articleId = typeof rec.articleId === 'string' ? rec.articleId : ''
  return messageJobsForGenerate(raw, writerPrompt(readFileSync(WRITER_PROMPT_FILE, 'utf8'), manuscriptRel(articleId)))
}

export async function generateLlmSse(
  raw: string,
  runtime: LlmRuntime,
  write: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const jobs = generateMessagesOrThrow(raw)
  const result = await runtime.generate(jobs, {
    onDelta: (delta, index = 0) => {
      write(`data: ${JSON.stringify({ delta, index })}\n\n`)
    },
    onReasoning: (text) => {
      write(`data: ${JSON.stringify({ reasoning: text })}\n\n`)
    },
    onStatus: (status) => {
      write(`data: ${JSON.stringify({ status })}\n\n`)
    },
    signal,
  })
  const truncated = result.truncated.flatMap((hit, index) => (hit ? [index] : []))
  write(`data: ${JSON.stringify({ done: true, usage: result.usage, truncated })}\n\n`)
}

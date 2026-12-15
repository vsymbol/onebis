import type { ChatMessage } from './prompt.ts'
import { CATALOG } from '../../local-llm/paths.mjs'
import { chatCompletionsUrl, defaultWrite, modelsUrl, type LlmWrite } from './endpoint.ts'
import { explainHttpError, explainLlmError } from './errors.ts'
import { chatDeltaParts, createThinkSplitter } from './stream.ts'

export type ChatSampling = {
  temperature: number
  topP: number
  maxTokens: number
}

export function chatSampling(write: LlmWrite = defaultWrite()): ChatSampling {
  return {
    // 温度为 null（按方案）时，请求体仍带目录默认温度兜底；带方案温度的请求在 runtime 逐份覆盖。
    temperature: write.temperature ?? Number(CATALOG.temperature),
    topP: Number(CATALOG.topP),
    maxTokens: write.maxTokens,
  }
}

async function errorDetail(res: Response): Promise<string> {
  return (await res.text().catch(() => '')).trim()
}

function authHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (apiKey) headers.authorization = `Bearer ${apiKey}`
  return headers
}

function throwIfAuthRejected(res: Response): void {
  if (res.status === 401 || res.status === 403) throw new Error('密钥不被接受。')
}

function readSseJson(line: string): Record<string, unknown> | null {
  const trimmed = line.replace(/\r$/, '').trim()
  if (!trimmed.startsWith('data:')) return null
  const data = trimmed.replace(/^data:\s*/, '').trim()
  if (!data || data === '[DONE]') return null
  try {
    const json = JSON.parse(data) as unknown
    return json && typeof json === 'object' ? (json as Record<string, unknown>) : null
  } catch {
    return null
  }
}

async function openChat(opts: {
  baseUrl: string
  apiKey: string
  model: string
  messages: ChatMessage[]
  includeUsage?: boolean
  signal?: AbortSignal
  temperature: number
  topP: number
  maxTokens: number
}): Promise<Response> {
  const body: Record<string, unknown> = {
    messages: opts.messages,
    stream: true,
    temperature: opts.temperature,
    top_p: opts.topP,
    max_tokens: opts.maxTokens,
    chat_template_kwargs: { enable_thinking: CATALOG.enableThinking },
  }
  if (opts.includeUsage) body.stream_options = { include_usage: true }
  if (opts.model) body.model = opts.model
  let res: Response
  try {
    res = await fetch(chatCompletionsUrl(opts.baseUrl), {
      method: 'POST',
      headers: authHeaders(opts.apiKey),
      body: JSON.stringify(body),
      signal: opts.signal,
    })
  } catch (err) {
    throw new Error(explainLlmError(err))
  }
  throwIfAuthRejected(res)
  if (!res.ok) throw new Error(explainHttpError(await errorDetail(res), '生成失败'))
  return res
}

export async function listModels(opts: { baseUrl: string; apiKey: string }): Promise<string[]> {
  let res: Response
  try {
    res = await fetch(modelsUrl(opts.baseUrl), {
      headers: authHeaders(opts.apiKey),
      signal: AbortSignal.timeout(8_000),
    })
  } catch (err) {
    throw new Error(explainLlmError(err))
  }
  throwIfAuthRejected(res)
  if (!res.ok) throw new Error(explainHttpError(await errorDetail(res), '无法连接该地址。'))
  const json = (await res.json()) as { data?: unknown }
  if (!Array.isArray(json.data)) return []
  return json.data.flatMap((row) => {
    if (!row || typeof row !== 'object') return []
    const id = (row as { id?: unknown }).id
    return typeof id === 'string' && id ? [id] : []
  })
}

export async function probeChat(opts: { baseUrl: string; apiKey: string; model: string }): Promise<void> {
  const sampling = chatSampling()
  const res = await openChat({
    baseUrl: opts.baseUrl,
    apiKey: opts.apiKey,
    model: opts.model,
    messages: [{ role: 'user', content: '测' }],
    signal: AbortSignal.timeout(8_000),
    temperature: sampling.temperature,
    topP: sampling.topP,
    maxTokens: sampling.maxTokens,
  })
  await res.body?.cancel().catch(() => {})
}

export async function streamChat(opts: {
  baseUrl: string
  apiKey: string
  model: string
  messages: ChatMessage[]
  onDelta: (text: string) => void
  onReasoning?: (text: string) => void
  signal?: AbortSignal
  temperature?: number
  topP?: number
  maxTokens?: number
}): Promise<{ promptTokens: number; completionTokens: number; finishReason: string | null }> {
  const sampling = chatSampling()
  const res = await openChat({
    baseUrl: opts.baseUrl,
    apiKey: opts.apiKey,
    model: opts.model,
    messages: opts.messages,
    includeUsage: true,
    signal: opts.signal,
    temperature: opts.temperature ?? sampling.temperature,
    topP: opts.topP ?? sampling.topP,
    maxTokens: opts.maxTokens ?? sampling.maxTokens,
  })
  if (!res.body) throw new Error('生成失败')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  const splitter = createThinkSplitter()
  let buf = ''
  let promptTokens = 0
  let completionTokens = 0
  let finishReason: string | null = null

  function emitContent(raw: string) {
    const split = splitter.push(raw)
    if (split.reasoning) opts.onReasoning?.(split.reasoning)
    if (split.content) opts.onDelta(split.content)
  }

  function takeLine(line: string) {
    const json = readSseJson(line)
    if (!json) return
    if (json.error != null) {
      const raw = typeof json.error === 'string' ? json.error : JSON.stringify(json.error)
      throw new Error(explainHttpError(raw, '生成失败'))
    }
    const choices = json.choices
    const choice = Array.isArray(choices) ? (choices[0] as { delta?: unknown; finish_reason?: unknown } | undefined) : undefined
    const delta = choice?.delta
    if (typeof choice?.finish_reason === 'string' && choice.finish_reason) finishReason = choice.finish_reason
    const parts = chatDeltaParts(delta)
    if (parts.reasoning) opts.onReasoning?.(parts.reasoning)
    if (parts.content) emitContent(parts.content)
    const usage = json.usage
    if (usage && typeof usage === 'object') {
      const rec = usage as { prompt_tokens?: number; completion_tokens?: number }
      promptTokens = rec.prompt_tokens ?? promptTokens
      completionTokens = rec.completion_tokens ?? completionTokens
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const line of lines) takeLine(line)
    }
    buf += decoder.decode()
    if (buf.trim()) takeLine(buf)
  } finally {
    const tail = splitter.flush()
    if (tail.reasoning) opts.onReasoning?.(tail.reasoning)
    if (tail.content) opts.onDelta(tail.content)
  }
  return { promptTokens, completionTokens, finishReason }
}

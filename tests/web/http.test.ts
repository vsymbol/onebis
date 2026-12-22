// @vitest-environment happy-dom
import { afterEach, describe, expect, test } from 'vitest'
import { ApiError, generateLlm, getJson, postJson } from '../../web/src/lib/http.ts'
import { getLocale } from '../../web/src/lib/locale.tsx'
import { apiText } from '../../src/locale/apiCopy.ts'

const encoder = new TextEncoder()
const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

function sse(chunks: string[], init?: ResponseInit): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        controller.close()
      },
    }),
    { headers: { 'content-type': 'text/event-stream' }, ...init },
  )
}

describe('generateLlm 流解析', () => {
  test('跨分片的事件行拼回后按序回调，并返回用量与截断方案', async () => {
    const text = [
      'data: {"status":"loading"}\n\n',
      'data: {"reasoning":"先想一步"}\n\n',
      'data: {"status":"generating"}\n\n',
      'data: {"delta":"你","index":1}\n\n',
      'data: {"delta":"好","index":2}\n\n',
      'data: {"done":true,"usage":{"at":1700,"promptTokens":12,"completionTokens":3,"durationMs":420},"truncated":[1]}\n\n',
    ].join('')
    globalThis.fetch = async () => sse([text.slice(0, 9), text.slice(9, 40), text.slice(40, 61), text.slice(61)])
    const seen: string[] = []
    let changed = 0
    const onChange = () => {
      changed += 1
    }
    window.addEventListener('studio-llm', onChange)
    try {
      const result = await generateLlm({ prompt: '写一句' }, {
        onStatus: (status) => seen.push(`status:${status}`),
        onReasoning: (reasoning) => seen.push(`reasoning:${reasoning}`),
        onDelta: (delta, index) => seen.push(`delta:${index}:${delta}`),
      })
      expect(seen).toEqual(['status:loading', 'reasoning:先想一步', 'status:generating', 'delta:1:你', 'delta:2:好'])
      expect(result).toEqual({ at: 1700, promptTokens: 12, completionTokens: 3, durationMs: 420, truncated: [1] })
      expect(changed).toBeGreaterThan(0)
    } finally {
      window.removeEventListener('studio-llm', onChange)
    }
  })

  test('只有正文没有结术语时按零用量返回，不当作失败', async () => {
    globalThis.fetch = async () => sse(['data: {"delta":"半句正文"}\n\n'])
    const result = await generateLlm({}, { onDelta: () => {} })
    expect(result).toMatchObject({ promptTokens: 0, completionTokens: 0, truncated: [] })
    expect(typeof result.at).toBe('number')
  })

  test('空流、注释行和坏 JSON 都不产生内容时提示没有可用内容', async () => {
    globalThis.fetch = async () => sse([': keep-alive\n\n', 'data: not-json\n\n', '\n'])
    await expect(generateLlm({}, { onDelta: () => {} })).rejects.toThrow(apiText(getLocale(), 'nothingWritten'))
  })

  test('流里的 error 事件直接抛出服务端说明', async () => {
    globalThis.fetch = async () => sse(['data: {"error":"模型没有加载"}\n\n'])
    await expect(generateLlm({}, { onDelta: () => {} })).rejects.toThrow('模型没有加载')
  })

  test('已停止的信号按停止文案报错，不显示成生成失败', async () => {
    const controller = new AbortController()
    controller.abort()
    globalThis.fetch = async () => {
      throw new DOMException('The operation was aborted.', 'AbortError')
    }
    await expect(generateLlm({}, { onDelta: () => {}, signal: controller.signal })).rejects.toThrow(
      apiText(getLocale(), 'stopped'),
    )
  })

  test('接口返回非 2xx 时优先用响应里的说明', async () => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: '显存不足' }), { status: 500, headers: { 'content-type': 'application/json' } })
    await expect(generateLlm({}, { onDelta: () => {} })).rejects.toThrow('显存不足')
  })
})

describe('接口错误与请求头', () => {
  test('失败响应保留状态码和最新修订号，供冲突处理使用', async () => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: '稿件已被修改', revision: 'r2' }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      })
    const error: unknown = await getJson('/api/articles/1').catch((err: unknown) => err)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ message: '稿件已被修改', status: 409, revision: 'r2' })
  })

  test('写请求带上接口语言和 JSON 类型', async () => {
    const seen: Headers[] = []
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      seen.push(new Headers(init?.headers))
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    await postJson('/api/test', { a: 1 })
    expect(seen[0]?.get('accept-language')).toBe(getLocale())
    expect(seen[0]?.get('content-type')).toBe('application/json')
  })
})
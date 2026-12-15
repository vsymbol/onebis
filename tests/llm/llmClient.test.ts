import { readFileSync } from 'node:fs'
import { createServer as createNetServer } from 'node:net'
import { createServer } from 'node:http'
import { test, expect } from 'vitest';
import { explainHttpError, explainLlmError } from '../../src/llm/errors.ts'
import { chatSampling, listModels, streamChat } from '../../src/llm/client.ts'
import { defaultWriteSchemeIds, runnableWriteSchemes } from '../../src/llm/schemes.ts'

function freePort(): Promise<number> {
  const server = createNetServer()
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      server.close((err) => (err ? reject(err) : resolve(port)))
    })
    server.on('error', reject)
  })
}

test('连不上入口时改写成中文原因', () => {
  const failed = new TypeError('fetch failed')
  failed.cause = new Error('connect ECONNREFUSED 127.0.0.1:18801')
  expect(explainLlmError(failed)).toBe('无法连接模型服务，请确认接口地址和服务状态，或改用本机插件')
  expect(explainLlmError(new Error('Failed to fetch'))).toBe('无法连接模型服务，请确认接口地址和服务状态，或改用本机插件')
  expect(explainLlmError(new Error('密钥不被接受。'))).toBe('密钥不被接受。')
  expect(explainLlmError(new Error('weird'))).toBe('生成失败，请重试')
  expect(
    explainLlmError(new DOMException('The operation was aborted.', 'TimeoutError'))
  ).toBe('请求超时，请重试')
  expect(
    explainLlmError(new DOMException('The operation was aborted.', 'AbortError'))
  ).toBe('生成失败，请重试')
  expect(explainHttpError('{"error":{"message":"模型不存在。"}}', '生成失败')).toBe('模型不存在。')
  expect(
    explainHttpError('{"error":{"message":"missing required parameter: model"}}', '生成失败')
  ).toBe('模型服务拒绝了请求：missing required parameter: model')
  expect(explainHttpError('{"error":{"code":400}}', '生成失败')).toBe('生成失败')
})

test('请求死地址时 streamChat 抛出中文原因', async () => {
  const port = await freePort()
  await expect(() =>
    streamChat({
      baseUrl: `http://127.0.0.1:${port}/v1`,
      apiKey: '',
      model: 'demo',
      messages: [{ role: 'user', content: '试写' }],
      onDelta: () => {},
    })).rejects.toThrow(/无法连接模型服务/)
})

test('listModels 读取 OpenAI 兼容的模型列表，密钥错误时说明不被接受', async () => {
  const server = createServer((req, res) => {
    const auth = req.headers.authorization
    if (auth !== 'Bearer good-key') {
      res.writeHead(401)
      res.end(JSON.stringify({ error: 'unauthorized' }))
      return
    }
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'demo' }, { id: 'other' }] }))
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  try {
    const ids = await listModels({ baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'good-key' })
    expect(ids).toEqual(['demo', 'other'])
    await expect(
      () => listModels({ baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'bad' })
    ).rejects.toThrow(/密钥不被接受/)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
})

test('streamChat 把思考和正文分开，也能拆 think 标签', async () => {
  const server = createServer((req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: '先想。' } }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '<think>再想</think>正文' } }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [{ delta: {} }], usage: { prompt_tokens: 2, completion_tokens: 2 } })}\n\n`)
    res.write('data: [DONE]\n\n')
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  try {
    const content: string[] = []
    const reasoning: string[] = []
    const usage = await streamChat({
      baseUrl: `http://127.0.0.1:${port}/v1`,
      apiKey: '',
      model: 'demo',
      messages: [{ role: 'user', content: '试写' }],
      onDelta: (text) => content.push(text),
      onReasoning: (text) => reasoning.push(text),
    })
    expect(content.join('')).toBe('正文')
    expect(reasoning.join('')).toBe('先想。再想')
    expect(usage.completionTokens).toBe(2)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
})

test('没有用量时 streamChat 仍返回已写出的正文', async () => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '一句。' } }] })}\n`)
    res.write('data: [DONE]\n')
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  try {
    const pieces: string[] = []
    const usage = await streamChat({
      baseUrl: `http://127.0.0.1:${port}/v1`,
      apiKey: '',
      model: 'demo',
      messages: [{ role: 'user', content: '试写' }],
      onDelta: (text) => pieces.push(text),
    })
    expect(pieces.join('')).toBe('一句。')
    expect(usage.promptTokens).toBe(0)
    expect(usage.completionTokens).toBe(0)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
})

test('HTTP 错误体里的 error.message 会原样说明', async () => {
  const server = createServer((_req, res) => {
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: '模型不存在。', code: 400 } }))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  try {
    await expect(() => listModels({ baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'k' })).rejects.toThrow(/^模型不存在。$/)
    await expect(() =>
      streamChat({
        baseUrl: `http://127.0.0.1:${port}/v1`,
        apiKey: 'k',
        model: 'demo',
        messages: [{ role: 'user', content: '试写' }],
        onDelta: () => {},
      })).rejects.toThrow(/^模型不存在。$/)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
})

test('英文错误体改写成中文说明，并带上原文', async () => {
  const server = createServer((_req, res) => {
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'missing required parameter: model', code: 400 } }))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  try {
    await expect(() => listModels({ baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'k' })).rejects.toThrow(/^模型服务拒绝了请求：missing required parameter: model$/)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
})

test('流里带 error 时按失败处理，不当成写完', async () => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
    res.write(`data: ${JSON.stringify({ error: { message: '额度已用完。' } })}\n\n`)
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  try {
    await expect(() =>
      streamChat({
        baseUrl: `http://127.0.0.1:${port}/v1`,
        apiKey: '',
        model: 'demo',
        messages: [{ role: 'user', content: '试写' }],
        onDelta: () => {},
      })).rejects.toThrow(/^额度已用完。$/)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
})

test('采样按已保存写稿参数，标题不再另卡更短上限', () => {
  const body = chatSampling()
  expect(body.temperature).toBe(0.7)
  expect(body.topP).toBe(0.8)
  expect(body.maxTokens).toBe(2048)
  const tuned = { temperature: 0.2, maxTokens: 512 }
  expect(chatSampling(tuned).temperature).toBe(0.2)
  expect(chatSampling(tuned).maxTokens).toBe(512)
  expect(chatSampling({ temperature: 0.2, maxTokens: 64 }).maxTokens).toBe(64)
  const src = readFileSync(new URL('../../src/llm/client.ts', import.meta.url), 'utf8')
  expect(src.includes('FIELD_MAX')).toBe(false)
  expect(src.includes('标题: 128')).toBe(false)
})

test('改稿栏默认只写理清一份，试写只写一份', () => {
  expect(defaultWriteSchemeIds()).toEqual(['clarify'])
  expect(runnableWriteSchemes(defaultWriteSchemeIds(), '').length).toBe(1)
  expect(runnableWriteSchemes(['copyedit'], '').length).toBe(0)
})

test('打开聊天请求时不再套一层默认采样', () => {
  const src = readFileSync(new URL('../../src/llm/client.ts', import.meta.url), 'utf8')
  const open = src.slice(src.indexOf('async function openChat'), src.indexOf('export async function listModels'))
  expect(open.includes('chatSampling')).toBe(false)
})

test('streamChat 把温度和长度写进请求', async () => {
  let posted = ''
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(chunk as Buffer))
    req.on('end', () => {
      posted = Buffer.concat(chunks).toString('utf8')
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '一句。' } }] })}\n\n`)
      res.write('data: [DONE]\n\n')
      res.end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  try {
    await streamChat({
      baseUrl: `http://127.0.0.1:${port}/v1`,
      apiKey: '',
      model: 'demo',
      messages: [{ role: 'user', content: '试写' }],
      ...chatSampling(),
      onDelta: () => {},
    })
    const body = JSON.parse(posted) as {
      temperature: number
      top_p: number
      max_tokens: number
      chat_template_kwargs?: { enable_thinking?: boolean }
    }
    expect(body.temperature).toBe(0.7)
    expect(body.top_p).toBe(0.8)
    expect(body.max_tokens).toBe(2048)
    expect(body.chat_template_kwargs?.enable_thinking).toBe(false)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
})

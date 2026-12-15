#!/usr/bin/env node
import { createServer } from 'node:http'

const port = Number(process.argv[2] ?? 0)
const listenDelayMs = Number(process.argv[3] ?? process.env.STUDIO_LLM_LOAD_MS ?? 0)
const streamMs = Number(process.env.STUDIO_LLM_STREAM_MS ?? 0)
const DEFAULT_TEXT = '本机模型默认不常驻内存。'
const FIELD_TEXTS = ['本机模型默认不常驻内存。', '写完就从内存卸掉。', '空闲后释放权重。']
const reasoning = '先看这一处要写什么。'
let fieldSeq = 0

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function replyText(raw) {
  try {
    const body = JSON.parse(raw || '{}')
    const messages = Array.isArray(body.messages) ? body.messages : []
    const last = messages[messages.length - 1]
    const user = last && typeof last.content === 'string' ? last.content : ''
    if (user.includes('<current')) return FIELD_TEXTS[fieldSeq++ % FIELD_TEXTS.length]
  } catch {
    /* keep default */
  }
  return DEFAULT_TEXT
}

async function sendChat(res, stream, text) {
  const usage = {
    prompt_tokens: 8,
    completion_tokens: [...text].length,
    total_tokens: 8 + [...text].length,
  }
  if (!stream) {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    res.end(
      JSON.stringify({
        choices: [{ message: { role: 'assistant', content: text } }],
        usage,
      }),
    )
    return
  }
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' })
  res.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: reasoning } }] })}\n\n`)
  if (streamMs) await sleep(streamMs)
  for (const ch of text) {
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: ch } }] })}\n\n`)
    if (streamMs) await sleep(streamMs)
  }
  res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage })}\n\n`)
  res.write('data: [DONE]\n\n')
  res.end()
}

const server = createServer((req, res) => {
  const url = req.url ?? '/'
  if (req.method === 'GET' && url === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ data: [{ id: 'fake' }] }))
    return
  }
  if (req.method === 'POST' && url === '/v1/chat/completions') {
    void readBody(req).then((raw) => {
      let stream = false
      try {
        stream = Boolean(JSON.parse(raw || '{}').stream)
      } catch {
        stream = false
      }
      return sendChat(res, stream, replyText(raw))
    })
    return
  }
  res.writeHead(404)
  res.end()
})

function listen() {
  server.listen(port, '127.0.0.1', () => {
    const addr = server.address()
    const bound = typeof addr === 'object' && addr ? addr.port : port
    process.stdout.write(`listening ${bound}\n`)
  })
}

process.on('SIGTERM', () => {
  server.close(() => process.exit(0))
})

if (listenDelayMs > 0) setTimeout(listen, listenDelayMs)
else listen()

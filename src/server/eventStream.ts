/**
 * 稿件台事件流。序号在 id: 行，正文里的 id 仍是稿件编号。
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { eventsSince, subscribeStudioEvents } from '../core/events.ts'

const openStreams = new Set<ServerResponse>()

export function closeAllEventStreams(): void {
  for (const res of openStreams) res.end()
  openStreams.clear()
}

export function openEventStream(req: IncomingMessage, res: ServerResponse): void {
  res.statusCode = 200
  res.setHeader('content-type', 'text/event-stream; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('connection', 'keep-alive')
  res.flushHeaders()
  openStreams.add(res)
  let closed = false
  let stop = () => {}
  const beat = setInterval(() => {
    write(': ping\n\n')
  }, 15000)
  function close() {
    if (closed) return
    closed = true
    clearInterval(beat)
    openStreams.delete(res)
    stop()
  }
  function write(chunk: string) {
    if (closed || res.writableEnded || res.destroyed) {
      close()
      return
    }
    try {
      res.write(chunk)
    } catch {
      close()
    }
  }
  const lastHeader = req.headers['last-event-id']
  const last = Number(Array.isArray(lastHeader) ? lastHeader[0] : lastHeader ?? '')
  // 首次连接没有 Last-Event-ID，只接收之后的新事件；重连时才按序号补发。
  if (lastHeader !== undefined && Number.isFinite(last) && last >= 0) {
    for (const event of eventsSince(last)) {
      write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`)
    }
  }
  if (closed) return
  stop = subscribeStudioEvents((event) => {
    write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`)
  })
  req.on('close', close)
  req.on('error', close)
  req.socket?.on('error', close)
  res.on('close', close)
  res.on('error', close)
}

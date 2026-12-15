import { createServer } from 'node:http'
import { test, expect } from 'vitest'
import { emitStudioEvent, eventsSince, revisionJustEmitted, type StudioEvent } from '../../src/core/events.ts'
import { openEventStream } from '../../src/server/eventStream.ts'

test('事件保留序号和稿件 id，同一 revision 在一秒内去重', () => {
  const stored = emitStudioEvent({ type: 'item.updated', channel: 'x', id: '01', revision: 'abc', source: 'mcp' })
  expect(stored.seq).toBeGreaterThan(0)
  expect(stored.id).toBe('01')
  expect(eventsSince(stored.seq - 1).some((event) => event.seq === stored.seq && event.id === '01')).toBe(true)
  expect(revisionJustEmitted('x', '01', 'abc')).toBe(true)
})

test('SSE 首次连接不回放历史，断线重连按 Last-Event-ID 补发', async () => {
  const event: StudioEvent = {
    type: 'stage.changed',
    channel: 'x',
    id: 'sse-item',
    from: 'draft',
    to: 'review',
    source: 'mcp',
  }
  const stored = emitStudioEvent(event)
  const server = createServer((req, res) => openEventStream(req, res))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  const controller = new AbortController()
  try {
    const first = await fetch(`http://127.0.0.1:${port}/api/events`, { signal: controller.signal })
    const firstReader = first.body?.getReader()
    expect(firstReader).toBeTruthy()
    emitStudioEvent({ ...event, id: 'sse-live' })
    const before = await firstReader!.read()
    expect(before.done).toBe(false)
    const liveText = new TextDecoder().decode(before.value)
    expect(liveText).toContain('sse-live')
    expect(liveText).not.toContain('sse-item')

    const replay = await fetch(`http://127.0.0.1:${port}/api/events`, {
      signal: controller.signal,
      headers: { 'last-event-id': String(stored.seq - 1) },
    })
    const reader = replay.body?.getReader()
    expect(reader).toBeTruthy()
    const part = await reader!.read()
    expect(new TextDecoder().decode(part.value)).toContain('"id":"sse-item"')
  } finally {
    controller.abort()
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
})

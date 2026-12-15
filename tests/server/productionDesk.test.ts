import { expect, test } from 'vitest'
import { listenProductionDesk } from '../../src/server/productionDesk.ts'

test('关闭生产服务时会结束事件流，不等待长连接自行断开', async () => {
  const desk = await listenProductionDesk(0)
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  try {
    const response = await fetch(`http://127.0.0.1:${desk.port}/api/events`)
    expect(response.status).toBe(200)
    reader = response.body?.getReader()
    expect(reader).toBeTruthy()

    let closed = false
    const closing = desk.close().then(() => { closed = true })
    const timeout = new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 3000))
    expect(await Promise.race([closing.then(() => 'closed' as const), timeout])).toBe('closed')
    expect(closed).toBe(true)
  } finally {
    await reader?.cancel().catch(() => undefined)
    await desk.close().catch(() => undefined)
  }
}, 10_000)

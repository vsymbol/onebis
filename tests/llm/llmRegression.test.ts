import { test, expect } from 'vitest'
import { collectRegressionCases, runRegression } from '../../src/llm/regression.ts'


function sseResponse(frames: unknown[]): Response {
  const body = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

test('生成失败或空输出时该例标记未通过，不中断整体', async () => {
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { field: string }
    if (body.field === '段落') return new Response('boom', { status: 500 })
    return sseResponse([
      { delta: '   ', index: 0 },
      { done: true, usage: { promptTokens: 1, completionTokens: 0 } },
    ])
  }) as typeof fetch
  const report = await runRegression(collectRegressionCases(), fetchImpl)
  const bad = report.rows.filter((row) => !row.ok)
  expect(bad.length).toBeGreaterThan(0)
  expect(bad.every((row) => row.error !== undefined || row.chars === 0)).toBe(true)
})

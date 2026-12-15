import { test, expect } from 'vitest';
import { patchJson } from '../../web/src/lib/http.ts'

test('patchJson 成功时返回 JSON', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
  expect(await patchJson<{ ok: boolean }>('/api/test', { x: 1 })).toEqual({ ok: true })
  globalThis.fetch = original
})

test('patchJson 失败时抛出接口说明', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: '不能改状态' }), { status: 400, headers: { 'content-type': 'application/json' } })
  await expect(() => patchJson('/api/test', {})).rejects.toThrow(/^不能改状态$/)
  globalThis.fetch = original
})

import { test, expect } from 'vitest';
import { readJsonOk } from '../../web/src/components/saveStatus.tsx'

test('readJsonOk 成功时返回 JSON', async () => {
  const r = new Response(JSON.stringify({ id: '01' }), { status: 200, headers: { 'content-type': 'application/json' } })
  expect(await readJsonOk<{ id: string }>(r)).toEqual({ id: '01' })
})

test('readJsonOk 失败时抛出接口说明', async () => {
  const r = new Response(JSON.stringify({ error: '夹具不能写回' }), { status: 400 })
  await expect(() => readJsonOk(r)).rejects.toThrow(/^夹具不能写回$/)
})

test('readJsonOk 失败且无说明时用默认句', async () => {
  const r = new Response('nope', { status: 500 })
  await expect(() => readJsonOk(r)).rejects.toThrow(/^保存失败，请重试$/)
})

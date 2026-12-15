import { expect, test } from 'vitest'
import { loadPlatformKit } from '../../src/core/platformKit.ts'
import { LINE_OUTLETS, type StudioLine } from '../../src/core/ship.ts'
import { handleApi } from '../../src/server/api.ts'

const lines = Object.keys(LINE_OUTLETS) as StudioLine[]

test('每条产线都装成同一形状的平台资料', () => {
  // examples 不再预置 profile.json / positioning.md / 成稿标准.md / 模板.json。
  // 各平台 profile 回落到默认空值，standards 为空数组。
  // 但 examples/wechat/模板.json 还在（用户稿件目录下放模板），所以 wechat 模板不为空。
  for (const line of lines) {
    const doc = loadPlatformKit(line)
    expect(typeof doc.positioning.base).toBe('object')
    expect(Array.isArray(doc.positioning.aims)).toBe(true)
    expect(Array.isArray(doc.positioning.layers)).toBe(true)
    expect(typeof doc.positioning.text).toBe('string')
    expect(Array.isArray(doc.templates)).toBe(true)
    expect(Array.isArray(doc.standards)).toBe(true)
    expect(Array.isArray(doc.standardSkills)).toBe(true)
  }

  const wechat = loadPlatformKit('wechat')
  const zhihu = loadPlatformKit('zhihu')
  expect(Array.isArray(wechat.positioning.layers)).toBe(true)
  expect(wechat.positioning.text).toBe('')
  // examples/wechat/成稿标准.md 还在
  expect(wechat.standards.map((f) => f.name)).toEqual(['成稿标准.md'])
  expect(zhihu.positioning.layers).toEqual([])
  expect(zhihu.positioning.text).toBe('')
  expect(zhihu.standards).toEqual([])

  // douyin / wechat-channels 原来的模板在运营设定目录，现在删了，返回空。
  const douyin = loadPlatformKit('douyin')
  expect(douyin.positioning.text).toBe('')
  expect(douyin.templates).toEqual([])
})

test('平台资料接口对每条产线返回同一形状', () => {
  const ok = handleApi(new URL('http://127.0.0.1/api/platform-kit/zhihu'))
  expect(ok?.status).toBe(200)
  const body = JSON.parse(ok?.body ?? '{}') as ReturnType<typeof loadPlatformKit>
  expect(body.positioning).toBeDefined()
  expect(handleApi(new URL('http://127.0.0.1/api/platform-kit/nope'))?.status).toBe(404)
})

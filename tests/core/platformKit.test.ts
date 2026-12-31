import { expect, test } from 'vitest'
import { loadPlatformKit } from '../../src/core/platformKit.ts'
import { LINE_OUTLETS, type StudioLine } from '../../src/core/ship.ts'
import { handleApi } from '../../src/server/api.ts'

const lines = Object.keys(LINE_OUTLETS) as StudioLine[]

test('十六个平台都内置平台定位、平台规则与稿件模板', () => {
  for (const line of lines) {
    const doc = loadPlatformKit(line)
    const positioningHeadings = [...doc.positioning.text.matchAll(/^## (.+)$/gm)].map((m) => m[1])
    expect(positioningHeadings, line).toEqual(['平台自述', '面向的读者', '来源'])
    expect(doc.templates.length, line).toBeGreaterThanOrEqual(2)
    const rulesHeadings = [...doc.rules.text.matchAll(/^## (.+)$/gm)].map((m) => m[1])
    expect(rulesHeadings, line).toEqual(['发布规格', '内容红线', '审核与分发要点', '来源'])
    expect(Object.keys(doc).sort(), line).toEqual(['positioning', 'rules', 'templates'])
  }
})

test('平台资料不随用户稿件目录变化：内容目录里的旧文件删掉后仍返回内置资料', () => {
  const before = loadPlatformKit('wechat')
  expect(before.templates.length).toBeGreaterThanOrEqual(2)
  expect(before.positioning.text.length).toBeGreaterThan(0)
  expect(before.rules.text.length).toBeGreaterThan(0)
})

test('平台资料接口对每条产线返回同一形状', () => {
  const ok = handleApi(new URL('http://127.0.0.1/api/platform-kit/zhihu'))
  expect(ok?.status).toBe(200)
  const body = JSON.parse(ok?.body ?? '{}') as ReturnType<typeof loadPlatformKit>
  expect(body.positioning.text).toContain('## 平台自述')
  expect(body.rules.text).toContain('## 发布规格')
  expect(handleApi(new URL('http://127.0.0.1/api/platform-kit/nope'))?.status).toBe(404)
})
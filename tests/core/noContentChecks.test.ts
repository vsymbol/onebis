import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import { readinessFor } from '../../src/core/exportGate.ts'

const service = readFileSync(new URL('../../src/channels/service.ts', import.meta.url), 'utf8')
const gate = readFileSync(new URL('../../src/core/exportGate.ts', import.meta.url), 'utf8')
const wechat = readFileSync(new URL('../../src/core/wechatArticle.ts', import.meta.url), 'utf8')
const outbox = readFileSync(new URL('../../src/core/outbox.ts', import.meta.url), 'utf8')
const film = readFileSync(new URL('../../src/lines/film.ts', import.meta.url), 'utf8')
const write = readFileSync(new URL('../../web/src/components/LlmFieldWrite.tsx', import.meta.url), 'utf8')

test('服务、导出条件、保存和写稿浮层不调用内容检查', () => {
  for (const source of [service, gate, wechat, outbox, film, write]) {
    expect(source.includes('checkArticle')).toBe(false)
    expect(source.includes('lintBannedTerms')).toBe(false)
    expect(source.includes('lintFacts')).toBe(false)
  }
})

test('导出条件只报告平台必填栏目与素材', () => {
  const readiness = readinessFor({
    channel: 'x',
    stage: 'draft',
    parsed: true,
    content: { title: '标题', body: '' },
  })
  expect(readiness.items.map((item) => item.id)).toEqual(['body'])
  expect(readiness.items.filter((item) => !item.done).map((item) => item.id)).toEqual(['body'])
  expect(readiness.exportReady).toBe(false)
})

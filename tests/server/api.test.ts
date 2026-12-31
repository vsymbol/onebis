import { statSync } from 'node:fs'
import path from 'node:path'
import { test, expect } from 'vitest';
import { handleApi } from '../../src/server/api.ts'
import { OUTBOX_LINES } from '../../src/core/outbox.ts'
import { VIDEO_LINES } from '../../src/core/kindBase.ts'
import { ARTICLES_DIR, channelItemsDir } from '../../src/paths.ts'
import { createStagedArticle, fillArticleNotes } from '../stagedArticle.ts'
import { assertStudioListOrder } from '../studioListOrder.ts'

function api(path: string, req?: { method?: string; body?: string }) {
  return handleApi(new URL(path, 'http://127.0.0.1'), req)
}

function articleRows<T extends { id: string }>(): T[] {
  const payload = JSON.parse(api('/api/articles')?.body ?? '{}') as { items: T[]; readErrors: string[] }
  expect(payload.readErrors).toEqual([])
  return payload.items
}

test('列表有真源没有夹具', () => {
  const r = api('/api/articles')
  expect(r?.status).toBe(200)
  const payload = JSON.parse(r?.body ?? '{}') as { items: Record<string, unknown>[]; readErrors: string[] }
  const list = payload.items
  expect(payload.readErrors).toEqual([])
  expect(list.some((a) => a.id === '01')).toBeTruthy()
  expect(list.some((a) => a.id === 'pin')).toBe(false)
  expect(list.some((a) => a.id === 'fixture')).toBe(false)
  expect(list.every((a) => a.stage !== 'published' || Boolean(a.publishedAt))).toBeTruthy()
  expect(list.every((a) => !('kind' in a) && !('length' in a))).toBeTruthy()
})

test('各渠道稿单的最近修改时间来自内容文件', () => {
  const routes: [string, string][] = [
    ['/api/articles', ARTICLES_DIR],
    ...OUTBOX_LINES.map((line) => [`/api/${line}`, channelItemsDir(line)] as [string, string]),
    ...VIDEO_LINES.map((line) => [`/api/${line}`, channelItemsDir(line)] as [string, string]),
  ]
  let checked = 0
  for (const [route, dir] of routes) {
    const response = api(route)
    expect(response?.status, route).toBe(200)
    const payload = JSON.parse(response?.body ?? '{}') as { items: { id: string; updatedAt: string }[]; readErrors: string[] }
    expect(payload.readErrors, route).toEqual([])
    const rows = payload.items
    for (const row of rows) {
      checked += 1
      const updatedAt = statSync(path.join(dir, row.id, 'content.json')).mtime.toISOString()
      expect(row.updatedAt, `${route} ${row.id}`).toBe(updatedAt)
    }
    const first = rows[0]
    if (!first) continue
    const detail = JSON.parse(api(`${route}/${encodeURIComponent(first.id)}`)?.body ?? '{}') as { updatedAt: string }
    expect(detail.updatedAt, `${route}/${first.id}`).toBe(first.updatedAt)
  }
  expect(checked).toBeGreaterThan(0)
})

test('公众号稿件列表按 onebis 统一顺序', () => {
  const list = articleRows<{ id: string; stage: string }>()
  assertStudioListOrder(list)
  const draft = list.find((row) => row.stage === 'draft')
  if (draft?.id === '06') expect(list[0]?.id).toBe('06')
})

test('夹具详情带水印，真实文章详情可安全使用', () => {
  const fx = JSON.parse(api('/api/articles/fixture')?.body ?? '{}') as { watermark: boolean; html: string }
  expect(fx.watermark).toBe(true)
  expect(fx.html).toMatch(/style=/)

  const list = articleRows()
  const ids = list.filter((row) => /^\d+$/.test(row.id)).map((row) => row.id)
  // 挑一篇带配图的稿件验证复制载荷的图片规则；不带图的稿件不含图片地址也是正确行为。
  type ArticleDocView = {
    watermark: boolean
    readiness: { exportReady: boolean; issues: { code: string }[] }
    pasteHtml: string
    html: string
    file: string
    digest: string
    blocks: unknown[]
  }
  let id = ''
  let one: ArticleDocView | null = null
  for (const row of ids) {
    const doc = JSON.parse(api(`/api/articles/${row}`)?.body ?? '{}') as ArticleDocView
    if (doc.html.includes('/wechat-article-images/')) {
      id = row
      one = doc
      break
    }
  }
  expect(one, '测试内容里应有一篇带配图的稿件').toBeTruthy()
  expect(one?.watermark).toBe(false)
  expect(typeof one?.readiness.exportReady).toBe('boolean')
  expect(one?.digest.length ?? 0).toBeGreaterThan(0)
  expect(one?.file).toMatch(new RegExp(`^wechat/items/${id}/`))
  expect(one?.html).toMatch(new RegExp(`/wechat-article-images/${id}/`))
  expect(one?.pasteHtml.includes('/wechat-article-images/')).toBe(false)
  expect(Array.isArray(one?.blocks)).toBeTruthy()
})

test('初稿只提供预览，不提供正式复制载荷', () => {
  const fixture = createStagedArticle('_studio-api-preview')
  try {
    const draft = JSON.parse(api(`/api/articles/${fixture.id}`)?.body ?? '{}') as {
      stage: string
      pasteHtml: string
      readiness: { exportReady: boolean; items: { id: string; done: boolean }[] }
    }
    expect(draft.stage).toBe('draft')
    expect(draft.readiness.exportReady).toBe(false)
    expect(draft.readiness.items.some((item) => item.id === 'stage')).toBe(false)
    expect(draft.pasteHtml).toBe('')
  } finally {
    fixture.cleanup()
  }
})

test('文章详情带导出条件和工件，不再单列审校缺失', () => {
  const list = articleRows()
  for (const row of list.filter((item) => /^\d+$/.test(item.id))) {
    const detail = JSON.parse(api(`/api/articles/${row.id}`)?.body ?? '{}') as {
      stage: string
      readiness: { exportReady: boolean }
      artifacts: unknown[]
      reviewMissing?: boolean
    }
    expect(detail.reviewMissing).toBeUndefined()
    expect(typeof detail.readiness.exportReady).toBe('boolean')
    expect(Array.isArray(detail.artifacts)).toBe(true)
  }
  const fixture = JSON.parse(api('/api/articles/fixture')?.body ?? '{}') as { artifacts: unknown[] }
  expect(fixture.artifacts).toEqual([])
})

test('检查与标准', () => {
  const list = articleRows()
  for (const article of list.filter((item) => /^\d+$/.test(item.id))) {
    const response = api(`/api/articles/${article.id}/readiness`)
    expect(response?.status).toBe(200)
    const check = JSON.parse(response?.body ?? '{}') as Record<string, unknown>
    expect(typeof check.exportReady).toBe('boolean')
    expect(Array.isArray(check.items)).toBeTruthy()
    for (const item of check.items as Record<string, unknown>[]) {
      expect(typeof item.id).toBe('string')
      expect(typeof item.done).toBe('boolean')
    }
  }
  const kit = JSON.parse(api('/api/platform-kit/wechat')?.body ?? '{}') as {
    positioning: { text: string }
    templates: unknown[]
    rules: { text: string }
  }
  expect(Object.keys(kit).sort()).toEqual(['positioning', 'rules', 'templates'])
  expect(kit.positioning.text).toContain('## 平台自述')
  expect(kit.templates.length).toBeGreaterThanOrEqual(2)
  expect(kit.rules.text).toContain('## 发布规格')
})

test('队列按起草、审校、发布分列', () => {
  const o = JSON.parse(api('/api/queue')?.body ?? '{}') as {
    draft: { collection: string; stage: string; updatedAt: string; nextAction: string }[]
    review: { collection: string; stage: string; updatedAt: string; nextAction: string }[]
    published: { id: string; collection: string; publishedAt: string | null }[]
  }
  const one = JSON.parse(api('/api/articles/01')?.body ?? '{}') as { stage: string }
  expect(o.draft.every((row) => row.stage === 'draft' && row.nextAction === 'write' && row.updatedAt.includes('T'))).toBeTruthy()
  expect(o.review.every((row) => row.stage === 'review' && row.nextAction === 'copy' && row.updatedAt.includes('T'))).toBeTruthy()
  expect(o.published.some((row) => row.id === '01' && row.collection === 'wechat.articles')).toBe(one.stage === 'published')
  const days = o.published.map((row) => row.publishedAt ?? '')
  expect(days).toEqual([...days].sort().reverse())
})

test('onebis 不再提供字封面接口', () => {
  expect(api('/api/cover?title=测试标题')?.status).toBe(404)
})

test('onebis 不再提供观察接口', () => {
  expect(api('/api/watch')?.status).toBe(404)
  expect(api('/api/watch/week.md')?.status).toBe(404)
})

test('定位含名称字段', () => {
  const a = JSON.parse(api('/api/account/wechat')?.body ?? '{}') as {
    line?: string
    name: string
    avatarUrl: string
    promise: string
    pyramid: {
      idea: string
      aims: string[]
      layers: { name: string; job?: string; href?: string; open?: string }[]
    }
  }
  expect(a.line).toBe('wechat')
  expect(typeof a.name).toBe('string')
  expect(typeof a.avatarUrl).toBe('string')
  expect(typeof a.promise).toBe('string')
  expect('levers' in a).toBe(false)
  expect('voices' in a).toBe(false)
  expect('registers' in a).toBe(false)
  expect('rules' in a).toBe(false)
  expect('bans' in a).toBe(false)
  expect('experiment' in a).toBe(false)
  expect(Array.isArray(a.pyramid.aims)).toBe(true)
  expect(Array.isArray(a.pyramid.layers)).toBe(true)
})

test('夹具不能写回', () => {
  const r = api('/api/articles/fixture', { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) })
  expect(r?.status).toBe(403)
})

test('文章详情给出阶段、正文和工件', () => {
  const fixture = createStagedArticle('_studio-api-versions', { coverExists: false })
  try {
    fillArticleNotes(fixture.id, fixture.sourcePath)
    const latest = JSON.parse(api(`/api/articles/${fixture.id}`)?.body ?? '{}') as {
      kind: string
      stage: string
      title: string
      file: string
      readiness: { exportReady: boolean }
      artifacts: { kind: string; name: string }[]
    }
    expect(latest.kind).toBe('article')
    expect(latest.stage).toBe('draft')
    expect(latest.file).toMatch(/content\.json$/)
    expect(latest.readiness.exportReady).toBe(false)
    expect(latest.artifacts.some((row) => row.kind === 'note' && row.name === 'brief.md')).toBe(true)
    expect(latest.artifacts.some((row) => row.kind === 'review' && row.name === 'review.md')).toBe(true)

    const readiness = JSON.parse(api(`/api/articles/${fixture.id}/readiness`)?.body ?? '{}') as {
      exportReady: boolean
      items: { id: string; done: boolean }[]
    }
    expect(readiness.exportReady).toBe(false)
    expect(readiness.items.some((item) => (item.id === 'cover' || item.id === 'blocks') && !item.done)).toBe(true)
    expect(api(`/api/articles/${fixture.id}?stage=01`)?.body ?? '').not.toMatch(/"kind":"notes"/)
  } finally {
    fixture.cleanup()
  }
})

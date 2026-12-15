import { test, expect } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { handleApi } from '../../src/server/api.ts'
import { writeItemMeta } from '../../src/core/itemStore.ts'
import { JIKE_POSTS_DIR, SSPAI_ARTICLES_DIR, XIAOHONGSHU_NOTES_DIR, X_POSTS_DIR, ZHIHU_ARTICLES_DIR } from '../../src/paths.ts'
import { nowDay } from '../../src/core/topic.ts'
import { assertStudioListOrder } from '../studioListOrder.ts'

function stageFile(dir: string, id: string): string {
  const file = path.join(dir, id, 'content.json')
  mkdirSync(path.dirname(file), { recursive: true })
  return file
}

function clearStaged(file: string): void {
  if (path.basename(file) === 'content.json') rmSync(path.dirname(file), { recursive: true, force: true })
  else if (existsSync(file)) rmSync(file, { force: true })
}

function api(pathname: string, req?: { method?: string; body?: string }) {
  return handleApi(new URL(pathname, 'http://127.0.0.1'), req)
}

function listRows<T>(pathname: string): T[] {
  const payload = JSON.parse(api(pathname)?.body ?? '{"items":[]}') as { items: T[]; readErrors: string[] }
  expect(payload.readErrors).toEqual([])
  return payload.items
}

function seed(
  channel: string,
  dir: string,
  id: string,
  content: Record<string, unknown>,
  contentType: string,
  contentKind: 'text' | 'image' | 'video',
) {
  const file = stageFile(dir, id)
  writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`)
  const meta = writeItemMeta(channel, id, {
    title: String(content.title ?? ''),
    contentKind,
    contentType,
    stage: 'draft',
    publishedRevision: null,
    publishedAt: null,
    ship: {},
  }, file)
  return { file, revision: meta.revision }
}

test('X 列表带手记来源，详情无仓库路径', () => {
  const rows = listRows<{ id: string; sourceArticle: string | null; stage: string }>('/api/x')
  expect(rows.some((row) => row.id === '01' && row.sourceArticle === '01')).toBeTruthy()
  assertStudioListOrder(rows)
  const one = JSON.parse(api('/api/x/01')?.body ?? '{}') as { sourcePath?: string; body: string }
  expect(one.sourcePath).toBe(undefined)
  expect(one.body.length > 0).toBeTruthy()
  const check = JSON.parse(api('/api/x/01/readiness')?.body ?? '{}') as { exportReady: boolean; items: { id: string; done: boolean }[] }
  expect(check.items.map((item) => item.id)).toEqual(['body'])
  const std = JSON.parse(api('/api/x/standards')?.body ?? '{}') as { files: unknown[] }
  // standards 只从 <content>/<line>/成稿标准.md 读，examples 里没有，所以返回空。
  expect(Array.isArray(std.files)).toBe(true)
})

test('知乎列表与详情读结构稿，定位与模板不设页', () => {
  const rows = listRows<{ id: string; stage: string }>('/api/zhihu')
  expect(rows.some((row) => row.id === '01')).toBeTruthy()
  assertStudioListOrder(rows)
  const one = JSON.parse(api('/api/zhihu/01')?.body ?? '{}') as {
    sourcePath?: string
    title: string
    body?: string
    images?: unknown[]
    topics?: unknown[]
    blocks: { type: string }[]
  }
  expect(one.sourcePath).toBe(undefined)
  expect(one.title.length > 0).toBeTruthy()
  expect(Array.isArray(one.blocks)).toBeTruthy()
  expect(one.blocks.some((b) => b.type === 'paragraph')).toBeTruthy()
  expect(one.body).toBe(undefined)
  expect(one.images).toBe(undefined)
  expect(one.topics).toBe(undefined)
  const check = JSON.parse(api('/api/zhihu/01/readiness')?.body ?? '{}') as { exportReady: boolean }
  expect(typeof check.exportReady).toBe('boolean')
  expect(api('/api/zhihu/07')?.status).toBe(404)
  expect(api('/api/zhihu/standards')?.status).toBe(200)
})

test('少数派列表与详情读结构稿，定位与模板不设页', () => {
  const rows = listRows<{ id: string; stage: string }>('/api/sspai')
  expect(rows.some((row) => row.id === '01')).toBeTruthy()
  assertStudioListOrder(rows)
  const one = JSON.parse(api('/api/sspai/01')?.body ?? '{}') as {
    sourcePath?: string
    blocks: { type: string }[]
    body?: string
  }
  expect(one.sourcePath).toBe(undefined)
  expect(Array.isArray(one.blocks)).toBeTruthy()
  expect(one.body).toBe(undefined)
  const check = JSON.parse(api('/api/sspai/01/readiness')?.body ?? '{}') as { exportReady: boolean; items: { id: string; done: boolean }[] }
  expect(check.items.map((item) => item.id)).toEqual(['title', 'blocks'])
  expect(typeof check.exportReady).toBe('boolean')
  expect(api('/api/sspai/standards')?.status).toBe(200)
})

test('V2EX、掘金、小众软件读结构稿，即刻读短帖', () => {
  for (const line of ['v2ex', 'juejin', 'appinn'] as const) {
    const one = JSON.parse(api(`/api/${line}/01`)?.body ?? '{}') as { blocks?: { type: string }[]; body?: string }
    expect(Array.isArray(one.blocks), line).toBeTruthy()
    expect(one.body, line).toBe(undefined)
    const check = JSON.parse(api(`/api/${line}/01/readiness`)?.body ?? '{}') as { exportReady: boolean; items: { id: string }[] }
    expect(check.items.map((item) => item.id), line).toEqual(['title', 'blocks'])
    expect(typeof check.exportReady, line).toBe('boolean')
  }
  const post = JSON.parse(api('/api/jike/01')?.body ?? '{}') as {
    body?: string
    blocks?: unknown
    ship?: { jike?: { url: string }; moments?: unknown; groups?: unknown }
  }
  expect(post.blocks).toBe(undefined)
  expect(post.body).toMatch(/朋友圈/)
  expect(post.ship?.jike?.url).toBe('')
  expect(post.ship?.moments).toBe(undefined)
  expect(post.ship?.groups).toBe(undefined)
  const check = JSON.parse(api('/api/jike/01/readiness')?.body ?? '{}') as { exportReady: boolean; items: { id: string }[] }
  expect(check.items.map((item) => item.id)).toEqual(['body'])
  expect(typeof check.exportReady).toBe('boolean')
})

test('队列含各产线的起草稿', () => {
  const note = seed('xiaohongshu', XIAOHONGSHU_NOTES_DIR, '_studio-queue-line-test', {
    id: '_studio-queue-line-test',
    title: '队列',
    kind: 'make',
    work: '示例',
    body: '正文。',
  }, 'note', 'image')
  const post = seed('x', X_POSTS_DIR, '_studio-queue-line-test', {
    id: '_studio-queue-line-test',
    title: '队列',
    ship: { x: { publishedAt: null, url: '' } },
  }, 'post', 'text')
  const article = seed('zhihu', ZHIHU_ARTICLES_DIR, '_studio-queue-line-test', {
    id: '_studio-queue-line-test',
    title: '队列',
    blocks: [{ type: 'paragraph', text: '正文。' }],
    ship: { zhihu: { publishedAt: null, url: '' } },
  }, 'answer', 'text')
  try {
    const o = JSON.parse(api('/api/queue')?.body ?? '{}') as {
      draft: { collection: string; href: string }[]
    }
    expect(o.draft.some((row) => row.collection === 'xiaohongshu.notes' && row.href.includes('/xiaohongshu/notes/'))).toBeTruthy()
    expect(o.draft.some((row) => row.collection === 'x.posts' && row.href.includes('/x/posts/'))).toBeTruthy()
    expect(o.draft.some((row) => row.collection === 'zhihu.articles' && row.href.includes('/zhihu/articles/'))).toBeTruthy()
  } finally {
    clearStaged(note.file)
    clearStaged(post.file)
    clearStaged(article.file)
  }
})

test('小红书保存正文不改阶段', () => {
  const { file, revision } = seed('xiaohongshu', XIAOHONGSHU_NOTES_DIR, '_studio-outbox-test', {
    id: '_studio-outbox-test',
    title: '写回',
    kind: 'make',
    work: '示例',
    body: '做成了再记。',
  }, 'note', 'image')
  try {
    const reviewed = api('/api/xiaohongshu/_studio-outbox-test/stage', {
      method: 'POST',
      body: JSON.stringify({ stage: 'review', expectedRevision: revision }),
    })
    expect(reviewed?.status, reviewed?.body).toBe(200)
    const patched = api('/api/xiaohongshu/_studio-outbox-test', {
      method: 'PATCH',
      body: JSON.stringify({ title: '新题', expectedRevision: revision }),
    })
    expect(patched?.status, patched?.body).toBe(200)
    const body = JSON.parse(patched?.body ?? '{}') as { stage: string; title: string; revision: string }
    expect(body.stage).toBe('review')
    expect(body.title).toBe('新题')
    const edited = api('/api/xiaohongshu/_studio-outbox-test', {
      method: 'PATCH',
      body: JSON.stringify({ body: '修改后的正文。', expectedRevision: body.revision }),
    })
    expect(edited?.status, edited?.body).toBe(200)
    expect(JSON.parse(edited?.body ?? '{}').stage).toBe('review')
  } finally {
    clearStaged(file)
  }
})

test('即刻只接受有序片段，拒绝独立正文、图片和话题字段', () => {
  const { file, revision } = seed('jike', JIKE_POSTS_DIR, '_studio-jike-segments-test', {
    id: '_studio-jike-segments-test',
    title: '即刻标题',
    segments: [{ type: 'text', text: '第一段' }],
  }, 'post', 'text')
  try {
    const saved = api('/api/jike/_studio-jike-segments-test', {
      method: 'PATCH',
      body: JSON.stringify({
        segments: [
          { type: 'text', text: '第一段' },
          { type: 'topic', topic: '效率' },
          { type: 'image', file: '01.png' },
        ],
        expectedRevision: revision,
      }),
    })
    expect(saved?.status, saved?.body).toBe(200)
    const detail = JSON.parse(saved?.body ?? '{}') as { segments: unknown[]; revision: string }
    expect(detail.segments).toHaveLength(3)
    const rejected = api('/api/jike/_studio-jike-segments-test', {
      method: 'PATCH',
      body: JSON.stringify({ body: '绕过顺序的正文', expectedRevision: detail.revision }),
    })
    expect(rejected?.status).toBe(400)
  } finally {
    clearStaged(file)
  }
})

test('少数派保存摘要并拒绝未知利益声明', () => {
  const { file, revision } = seed('sspai', SSPAI_ARTICLES_DIR, '_studio-sspai-summary-test', {
    id: '_studio-sspai-summary-test',
    title: '少数派标题',
    blocks: [{ type: 'paragraph', text: '正文。' }],
  }, 'article', 'text')
  try {
    const saved = api('/api/sspai/_studio-sspai-summary-test', {
      method: 'PATCH',
      body: JSON.stringify({ summary: '只用于信息流的摘要', declaration: 'provided-product', expectedRevision: revision }),
    })
    expect(saved?.status, saved?.body).toBe(200)
    const detail = JSON.parse(saved?.body ?? '{}') as { summary: string; declaration: string; revision: string }
    expect(detail.summary).toBe('只用于信息流的摘要')
    expect(detail.declaration).toBe('provided-product')
    const rejected = api('/api/sspai/_studio-sspai-summary-test', {
      method: 'PATCH',
      body: JSON.stringify({ declaration: 'unknown', expectedRevision: detail.revision }),
    })
    expect(rejected?.status).toBe(400)
  } finally {
    clearStaged(file)
  }
})

test('小红书进入发布记下稿件日期，不改平台发出日', () => {
  const { file, revision } = seed('xiaohongshu', XIAOHONGSHU_NOTES_DIR, '_studio-outbox-ship-test', {
    id: '_studio-outbox-ship-test',
    title: '发出日',
    kind: 'make',
    work: '示例',
    body: '做成了再记。',
    ship: { xiaohongshu: { publishedAt: null, url: '' } },
  }, 'note', 'image')
  try {
    const reviewed = api('/api/xiaohongshu/_studio-outbox-ship-test/stage', {
      method: 'POST',
      body: JSON.stringify({ stage: 'review', expectedRevision: revision }),
    })
    expect(reviewed?.status, reviewed?.body).toBe(200)
    const published = api('/api/xiaohongshu/_studio-outbox-ship-test/stage', {
      method: 'POST',
      body: JSON.stringify({ stage: 'published', expectedRevision: revision }),
    })
    expect(published?.status, published?.body).toBe(200)
    const body = JSON.parse(published?.body ?? '{}') as {
      stage: string
      publishedAt: string | null
      ship: { xiaohongshu?: { url: string; stats: string } }
    }
    expect(body.stage).toBe('published')
    expect(body.publishedAt).toBe(nowDay(new Date()))
    expect(body.ship.xiaohongshu).toEqual({ url: '', stats: '' })
  } finally {
    clearStaged(file)
  }
})

test('小红书改话题不改阶段，符号话题不写入', () => {
  const { file, revision } = seed('xiaohongshu', XIAOHONGSHU_NOTES_DIR, '_studio-outbox-topics-test', {
    id: '_studio-outbox-topics-test',
    title: '话题',
    kind: 'use',
    work: '示例',
    body: '先把场面接住。',
    topics: ['职场沟通'],
  }, 'note', 'image')
  try {
    const reviewed = api('/api/xiaohongshu/_studio-outbox-topics-test/stage', {
      method: 'POST',
      body: JSON.stringify({ stage: 'review', expectedRevision: revision }),
    })
    expect(reviewed?.status, reviewed?.body).toBe(200)
    const patched = api('/api/xiaohongshu/_studio-outbox-topics-test', {
      method: 'PATCH',
      body: JSON.stringify({ topics: ['#怎么回领导', '怎么回领导'], expectedRevision: revision }),
    })
    expect(patched?.status, patched?.body).toBe(200)
    const body = JSON.parse(patched?.body ?? '{}') as { stage: string; topics: string[]; revision: string }
    expect(body.stage).toBe('review')
    expect(body.topics).toEqual(['怎么回领导'])
    const rejected = api('/api/xiaohongshu/_studio-outbox-topics-test', {
      method: 'PATCH',
      body: JSON.stringify({ topics: ['带符号！'], expectedRevision: body.revision }),
    })
    expect(rejected?.status).toBe(400)
  } finally {
    clearStaged(file)
  }
})

test('小红书不能从起草直接发布', () => {
  const { file, revision } = seed('xiaohongshu', XIAOHONGSHU_NOTES_DIR, '_studio-outbox-draft-ship-test', {
    id: '_studio-outbox-draft-ship-test',
    title: '未审核稿',
    kind: 'make',
    work: '示例',
    body: '还在修改。',
  }, 'note', 'image')
  try {
    const rejected = api('/api/xiaohongshu/_studio-outbox-draft-ship-test/stage', {
      method: 'POST',
      body: JSON.stringify({ stage: 'published', expectedRevision: revision }),
    })
    expect(rejected?.status).toBe(409)
  } finally {
    clearStaged(file)
  }
})

test('知乎改 blocks 不改阶段，body 不收', () => {
  const { file, revision } = seed('zhihu', ZHIHU_ARTICLES_DIR, '_studio-outbox-test', {
    id: '_studio-outbox-test',
    title: '写回',
    blocks: [{ type: 'paragraph', text: '排好版的正文。' }],
    ship: { zhihu: { publishedAt: null, url: '' } },
  }, 'answer', 'text')
  try {
    const reviewed = api('/api/zhihu/_studio-outbox-test/stage', {
      method: 'POST',
      body: JSON.stringify({ stage: 'review', expectedRevision: revision }),
    })
    expect(reviewed?.status, reviewed?.body).toBe(200)
    const edited = api('/api/zhihu/_studio-outbox-test', {
      method: 'PATCH',
      body: JSON.stringify({
        blocks: [{ type: 'paragraph', text: '修改后的排版正文。' }],
        expectedRevision: revision,
      }),
    })
    expect(edited?.status, edited?.body).toBe(200)
    const afterEdit = JSON.parse(edited?.body ?? '{}') as { stage: string; revision: string; blocks: { text: string }[] }
    expect(afterEdit.stage).toBe('review')
    expect(afterEdit.blocks[0]?.text).toBe('修改后的排版正文。')
    const local = api('/api/zhihu/_studio-outbox-test', {
      method: 'PATCH',
      body: JSON.stringify({
        blockEdit: { index: 0, block: { type: 'paragraph', text: '局部改写。' } },
        expectedRevision: afterEdit.revision,
      }),
    })
    expect(local?.status, local?.body).toBe(200)
    const afterLocal = JSON.parse(local?.body ?? '{}') as { revision: string; blocks: { text: string }[] }
    expect(afterLocal.blocks[0]?.text).toBe('局部改写。')
    const rejected = api('/api/zhihu/_studio-outbox-test', {
      method: 'PATCH',
      body: JSON.stringify({ body: '<p>旧格式正文。</p>', expectedRevision: afterLocal.revision }),
    })
    expect(rejected?.status).toBe(400)
  } finally {
    clearStaged(file)
  }
})

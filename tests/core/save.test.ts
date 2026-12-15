import { test, expect } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { handleApi } from '../../src/server/api.ts'
import { ARTICLES_DIR } from '../../src/paths.ts'
import { articlePrevPath, snapshotArticleJson, writeAllowedText } from '../../src/core/save.ts'
import { contentRevision } from '../../src/core/itemStore.ts'
import { createStagedArticle } from '../stagedArticle.ts'

function createSaveArticle() {
  return createStagedArticle('_studio-save-test')
}

function itemOf(source: string): string {
  const parts = source.split(path.sep)
  const stages = parts.lastIndexOf('stages')
  if (stages > 0) return parts.slice(0, stages).join(path.sep)
  return path.dirname(source)
}

function finalArticlePath(draft: string): string {
  return path.join(itemOf(draft), 'content.json')
}

function writeStagedTestFile(file: string, data: string): void {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, data)
}

function articleRevision(id: string): string {
  return contentRevision(path.join(ARTICLES_DIR, id, 'content.json'))
}

function articlePatch(id: string, body: Record<string, unknown>) {
  return handleApi(new URL(`http://127.0.0.1/api/articles/${id}`), {
    method: 'PATCH',
    body: JSON.stringify({ ...body, expectedRevision: articleRevision(id) }),
  })
}

function articleStage(id: string, stage: string) {
  return handleApi(new URL(`http://127.0.0.1/api/articles/${id}/stage`), {
    method: 'POST',
    body: JSON.stringify({ stage, expectedRevision: articleRevision(id) }),
  })
}

test('保存夹具为每次调用创建独立目录', () => {
  const first = createStagedArticle('_studio-save-fixture-test')
  const second = createStagedArticle('_studio-save-fixture-test')
  try {
    expect(first.id).not.toBe(second.id)
  } finally {
    first.cleanup()
    second.cleanup()
  }
})

test('允许名单内的文章可改状态、文头与图注并还原', () => {
  const fixture = createSaveArticle()
  const { id, sourcePath: draft } = fixture
  const file = finalArticlePath(draft)
  writeStagedTestFile(
    file,
    `${JSON.stringify({
      id,
      title: '写回夹具',
      status: 'draft',
      cover: { art: 'cover.png' },
      reference: false,
      blocks: [
        { type: 'paragraph', text: '只用于写回测试。' },
        { type: 'figure', file: '01-roles.svg', title: '', script: '', caption: '旧图注' },
      ],
    }, null, 2)}\n`,
  )
  try {
    const status = articleStage(id, 'review')
    expect(status?.status).toBe(200)
    expect(JSON.parse(status?.body ?? '{}').stage).toBe('review')

    const head = articlePatch(id, { title: '新标题', digest: '新摘要' })
    expect(head?.status).toBe(200)
    const headBody = JSON.parse(head?.body ?? '{}') as { title: string; digest: string; stage: string }
    expect(headBody.title).toBe('新标题')
    expect(headBody.digest).toBe('新摘要')
    expect(headBody.stage).toBe('review')

    const cap = articlePatch(id, { figureCaption: { file: '01-roles.svg', title: '', script: '', caption: '新图注' } })
    expect(cap?.status).toBe(200)
    const capBody = JSON.parse(cap?.body ?? '{}') as { figures: { file: string; caption: string }[] }
    expect(capBody.figures.find((f) => f.file === '01-roles.svg')?.caption).toBe('新图注')

    const saved = JSON.parse(readFileSync(file, 'utf8')) as {
      title: string
      blocks: { type: string; text?: string }[]
    }
    const body = articlePatch(id, {
      blocks: [
        { type: 'paragraph', text: '改过的正文。' },
        { type: 'figure', file: '01-roles.svg', title: '', script: '', caption: '新图注' },
      ],
    })
    expect(body?.status, body?.body).toBe(200)
    const bodyJson = JSON.parse(body?.body ?? '{}') as { blocks: { text?: string }[]; html: string }
    expect(bodyJson.blocks[0]?.text).toBe('改过的正文。')
    expect(bodyJson.html).toMatch(/改过的正文/)
    const disk = JSON.parse(readFileSync(file, 'utf8')) as { title: string; blocks: { text?: string }[] }
    expect(disk.title).toBe(saved.title)
    expect(disk.blocks[0]?.text).toBe('改过的正文。')

    const beforeBad = readFileSync(file, 'utf8')
    const bad = articlePatch(id, { blocks: [{ type: 'nonesuch' }] })
    expect(bad?.status).toBe(400)
    expect(bad?.body ?? '').toMatch(/error/)
    expect(readFileSync(file, 'utf8')).toBe(beforeBad)
  } finally {
    fixture.cleanup()
  }
})

test('阶段稿写回前保留该嵌套稿的上一份', () => {
  const fixture = createSaveArticle()
  const { id, sourcePath: file } = fixture
  writeFileSync(
    file,
    `${JSON.stringify({
      id,
      title: '阶段写回夹具',
      status: 'draft',
      cover: { art: 'cover.png' },
      reference: false,
      unknown: { keep: true },
      blocks: [{ type: 'paragraph', text: '只用于阶段写回测试。' }],
    }, null, 2)}\n`,
  )
  try {
    const response = articlePatch(id, { title: '已写回阶段稿' })
    expect(response?.status, response?.body).toBe(200)
    expect(readFileSync(articlePrevPath(file, 1), 'utf8')).toMatch(/"title": "阶段写回夹具"/)
    expect(readFileSync(file, 'utf8')).toMatch(/"unknown": \{\n {4}"keep": true\n {2}\}/)
  } finally {
    fixture.cleanup()
  }
})

test('按模块写回只替换指定正文块', () => {
  const fixture = createSaveArticle()
  const { id, sourcePath: file } = fixture
  writeFileSync(
    file,
    `${JSON.stringify({
      id,
      title: '模块写回夹具',
      status: 'draft',
      cover: { art: 'cover.png' },
      blocks: [
        { type: 'paragraph', text: '保留这一块。' },
        { type: 'paragraph', text: '替换这一块。' },
      ],
    }, null, 2)}\n`,
  )
  try {
    const response = articlePatch(id, { blockEdit: { index: 1, block: { type: 'paragraph', text: '已经替换。' } } })
    expect(response?.status, response?.body).toBe(200)
    const blocks = JSON.parse(response?.body ?? '{}').blocks as { text?: string }[]
    expect(blocks[0]?.text).toBe('保留这一块。')
    expect(blocks[1]?.text).toBe('已经替换。')
    const disk = JSON.parse(readFileSync(file, 'utf8')) as { blocks: { text?: string }[] }
    expect(disk.blocks[0]?.text).toBe('保留这一块。')
    expect(disk.blocks[1]?.text).toBe('已经替换。')
  } finally {
    fixture.cleanup()
  }
})

test('已有发出日的稿再标已发，日期不动；改回则清空', () => {
  const fixture = createSaveArticle()
  const { id, sourcePath: draft } = fixture
  const file = finalArticlePath(draft)
  writeStagedTestFile(
    file,
    `${JSON.stringify({
      id,
      title: '已有发出日',
      status: 'approved',
      ship: { wechat: { publishedAt: '2026-08-01', url: 'https://mp.weixin.qq.com/s/test', stats: '' } },
      cover: { art: 'cover.png' },
      reference: false,
      blocks: [{ type: 'paragraph', text: '只用于发出日测试。' }],
    }, null, 2)}\n`,
  )
  try {
    const review = articleStage(id, 'review')
    expect(review?.status, review?.body).toBe(200)
    const shipped = articleStage(id, 'published')
    expect(shipped?.status, shipped?.body).toBe(200)
    const shippedBody = JSON.parse(shipped?.body ?? '{}') as { publishedAt: string | null; ship: { wechat: { url: string; stats: string } } }
    expect(shippedBody.ship.wechat.url).toBe('https://mp.weixin.qq.com/s/test')
    expect(shippedBody.publishedAt).toBeTruthy()

    const back = articleStage(id, 'draft')
    expect(JSON.parse(back?.body ?? '{}').publishedAt).toBe(shippedBody.publishedAt)
    const saved = JSON.parse(readFileSync(file, 'utf8')).ship.wechat
    expect(saved.url).toBe('https://mp.weixin.qq.com/s/test')
  } finally {
    fixture.cleanup()
  }
})

test('起草不能直接发布，审校后可以，正文仍是同一份', () => {
  const fixture = createSaveArticle()
  const { id, sourcePath } = fixture
  const before = readFileSync(sourcePath, 'utf8')
  try {
    const blocked = articleStage(id, 'published')
    expect(blocked?.status).toBe(409)
    const review = articleStage(id, 'review')
    expect(review?.status, review?.body).toBe(200)
    const published = articleStage(id, 'published')
    expect(published?.status, published?.body).toBe(200)
    expect(JSON.parse(published?.body ?? '{}').stage).toBe('published')
    expect(readFileSync(sourcePath, 'utf8')).toBe(before)
    expect(existsSync(path.join(itemOf(sourcePath), 'stages'))).toBe(false)
  } finally {
    fixture.cleanup()
  }
})

test('夹具不能 PATCH blocks', () => {
  const r = handleApi(new URL('http://127.0.0.1/api/articles/fixture'), {
    method: 'PATCH',
    body: JSON.stringify({ blocks: [{ type: 'paragraph', text: 'x' }] }),
  })
  expect(r?.status).toBe(403)
})

test('开篇插入空段可以写回', () => {
  const fixture = createSaveArticle()
  const { id, sourcePath: file } = fixture
  writeStagedTestFile(
    file,
    `${JSON.stringify({
      id,
      title: '开篇空段',
      status: 'draft',
      cover: { art: 'cover.png' },
      reference: false,
      blocks: [{ type: 'paragraph', text: '已有一段。' }],
    }, null, 2)}\n`,
  )
  try {
    const body = articlePatch(id, {
      blocks: [
        { type: 'paragraph', text: '已有一段。' },
        { type: 'paragraph', text: '' },
      ],
    })
    expect(body?.status, body?.body).toBe(200)
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { blocks: { type: string; text?: string }[] }
    expect(saved.blocks).toEqual([
      { type: 'paragraph', text: '已有一段。' },
      { type: 'paragraph', text: '' },
    ])
  } finally {
    fixture.cleanup()
  }
})

test('写回文章前留下上一份', () => {
  const fixture = createSaveArticle()
  const { sourcePath: file } = fixture
  writeStagedTestFile(file, '{"id":"old"}\n')
  snapshotArticleJson(file)
  writeFileSync(file, '{"id":"new"}\n')
  try {
    expect(readFileSync(articlePrevPath(file, 1), 'utf8')).toBe('{"id":"old"}\n')
  } finally {
    fixture.cleanup()
  }
})

test('连续写回可找回更早的稿', () => {
  const fixture = createSaveArticle()
  const { sourcePath: file } = fixture
  try {
    writeStagedTestFile(file, '{"id":"a"}\n')
    snapshotArticleJson(file)
    writeFileSync(file, '{"id":"b"}\n')
    snapshotArticleJson(file)
    writeFileSync(file, '{"id":"c"}\n')
    snapshotArticleJson(file)
    expect(readFileSync(articlePrevPath(file, 1), 'utf8')).toBe('{"id":"c"}\n')
    expect(readFileSync(articlePrevPath(file, 2), 'utf8')).toBe('{"id":"b"}\n')
    expect(readFileSync(articlePrevPath(file, 3), 'utf8')).toBe('{"id":"a"}\n')
  } finally {
    fixture.cleanup()
  }
})

test('正文写回只改 content.json，不另建阶段稿', () => {
  const fixture = createSaveArticle()
  const { id, sourcePath } = fixture
  try {
    const patched = articlePatch(id, { title: '只改正文' })
    expect(patched?.status, patched?.body).toBe(200)
    const body = JSON.parse(patched?.body ?? '{}') as { stage: string; title: string }
    expect(body.stage).toBe('draft')
    expect(body.title).toBe('只改正文')
    expect(JSON.parse(readFileSync(sourcePath, 'utf8')).title).toBe('只改正文')
    expect(existsSync(path.join(itemOf(sourcePath), 'stages'))).toBe(false)
  } finally {
    fixture.cleanup()
  }
})

test('可以写回笔记工件', () => {
  const fixture = createSaveArticle()
  const { id, sourcePath } = fixture
  const brief = path.join(itemOf(sourcePath), 'notes', 'brief.md')
  try {
    const patched = handleApi(new URL(`http://127.0.0.1/api/articles/${id}/artifacts/note/brief.md`), {
      method: 'PUT',
      body: JSON.stringify({
        format: 'md',
        content: '# 题目\n\n新题目\n',
        expectedRevision: articleRevision(id),
      }),
    })
    expect(patched?.status, patched?.body).toBe(200)
    const body = JSON.parse(patched?.body ?? '{}') as { kind: string; name: string }
    expect(body.kind).toBe('note')
    expect(body.name).toBe('brief.md')
    expect(readFileSync(brief, 'utf8')).toMatch(/新题目/)
    expect(writeAllowedText(brief, '# 题目\n\n再写一次\n')).toBe(undefined)
  } finally {
    fixture.cleanup()
  }
})

import { test, expect } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { articleDigest, articleText, loadArticles, parseArticle } from '../../src/core/article.ts'
import { DIGEST_MAX } from '../../src/core/digestLimit.ts'

const sample = `{
  "id": "01",
  "title": "切到后台，不是退出",
  "status": "draft",
  "cover": { "art": "01-cover.png" },
  "blocks": [{ "type": "paragraph", "text": "（正文待写。）" }]
}`

test('解析文头与正文', () => {
  const a = parseArticle(sample, '01.json')
  expect(a.id).toBe('01')
  expect(a.cover?.art).toBe('01-cover.png')
  expect(a.digest).toBe(null)
  expect(a.sourceUrl).toBe('')
  expect(a.reference).toBe(true)
  expect(articleText(a)).toMatch(/正文待写/)
})

test('解析段落、章节、名词条', () => {
  const a = parseArticle(
    `{
  "id": "04",
  "title": "标题",
  "status": "draft",
  "cover": { "art": "04-cover.png" },
  "blocks": [
    { "type": "paragraph", "text": "你一人做应用。" },
    { "type": "section", "no": "01", "title": "支付全链路" },
    { "type": "term", "name": "订单", "text": "服务器上的购买记录。" }
  ]
}`,
    '04.json',
  )
  expect(a.blocks[0]?.type).toBe('paragraph')
  expect(a.blocks[1]?.type).toBe('section')
  expect(a.blocks[2]?.type).toBe('term')
})

test('步骤解析保留有序/无序标记，缺省按有序', () => {
  const a = parseArticle(
    `{
  "id": "05",
  "title": "标题",
  "status": "draft",
  "cover": { "art": "05-cover.png" },
  "blocks": [
    { "type": "steps", "items": ["先定进后台做什么", "再写释放"], "ordered": false },
    { "type": "steps", "items": ["按订单来定。"] }
  ]
}`,
    '05.json',
  )
  expect(a.blocks[0]?.type).toBe('steps')
  expect((a.blocks[0] as { ordered?: boolean }).ordered).toBe(false)
  expect((a.blocks[1] as { ordered?: boolean }).ordered).toBe(undefined)
})

test('摘要优先取开篇第一段', () => {
  const a = parseArticle(
    `{
  "id": "03",
  "title": "标题",
  "status": "draft",
  "cover": { "art": "03-cover.png" },
  "blocks": [
    { "type": "paragraph", "text": "你一人做应用。" },
    { "type": "paragraph", "text": "后面的正文不当摘要。" }
  ]
}`,
    '03.json',
  )
  expect(articleDigest(a)).toBe('你一人做应用。')
})

test('摘要默认取首段，封面必须是 PNG 专用图', () => {
  const a = parseArticle(
    `{
  "id": "02",
  "title": "标题分三步说完",
  "status": "draft",
  "cover": { "art": "02-cover.png" },
  "blocks": [{ "type": "paragraph", "text": "开头把事情说完。" }]
}`,
    '02.json',
  )
  expect(a.cover?.art).toBe('02-cover.png')
  expect(articleDigest(a)).toBe('开头把事情说完。')
})

test('没有封面图则抛错', () => {
  expect(() =>
    parseArticle(
      `{
"id": "05",
"title": "标题",
"status": "draft",
"blocks": [{ "type": "paragraph", "text": "正文。" }]
}`,
      '05.json',
    )).toThrow(/cover/)
})

test('封面图可以使用常见网页图片格式', () => {
  expect(() =>
    parseArticle(
      `{
"id": "05",
"title": "标题",
"status": "draft",
"cover": { "art": "01-cover.exe" },
"blocks": [{ "type": "paragraph", "text": "正文。" }]
}`,
      '05.json',
    )).toThrow(/cover.art/)
})

test('封面图文件名不合法则抛错', () => {
  expect(() =>
    parseArticle(
      `{
"id": "06",
"title": "标题",
"status": "draft",
"cover": { "art": "../secret.png" },
"blocks": [{ "type": "paragraph", "text": "正文。" }]
}`,
      '06.json',
    )).toThrow(/cover.art/)
})

test('封面图文件名沿用统一素材规则，允许中文和空格', () => {
  const a = parseArticle(
    `{
"id": "07",
"title": "标题",
"status": "draft",
"cover": { "art": "封面 01.webp" },
"blocks": [{ "type": "paragraph", "text": "正文。" }]
}`,
    '07.json',
  )
  expect(a.cover?.art).toBe('封面 01.webp')
})

test('没有文头则抛错', () => {
    expect(() => parseArticle('只有正文', 'x.json')).toThrow(/文头/)
})

test('未加引号的数字 id 则抛错', () => {
  const raw = `{
  "id": 1,
  "title": "切到后台，不是退出",
  "status": "draft",
  "blocks": []
}`
  expect(() => parseArticle(raw, '01.json')).toThrow(/带引号/)
})

test('开篇配图位已删除，配图写成 figure', () => {
  expect(() =>
    parseArticle(
      `{
  "id": "07",
  "title": "标题",
  "status": "draft",
  "cover": { "art": "07-cover.png" },
  "blocks": [{
    "type": "hook",
    "paras": ["第一段。", "第二段。", "第三段。"],
    "spots": [{ "file": "scene.jpg", "caption": "只配一张图。" }]
  }]
}`,
      '07.json',
    ),
  ).toThrow(/块 type 不合法/)
  const a = parseArticle(
    `{
  "id": "07",
  "title": "标题",
  "status": "draft",
  "cover": { "art": "07-cover.png" },
  "blocks": [
    { "type": "paragraph", "text": "第一段。" },
    { "type": "paragraph", "text": "第二段。" },
    { "type": "paragraph", "text": "第三段。" },
    { "type": "figure", "file": "scene.jpg", "caption": "只配一张图。" }
  ]
}`,
    '07.json',
  )
  expect(a.blocks[0]).toEqual({ type: 'paragraph', text: '第一段。' })
  expect(a.blocks[2]).toEqual({ type: 'paragraph', text: '第三段。' })
  expect(a.blocks[3]).toEqual({ type: 'figure', file: 'scene.jpg', script: '', caption: '只配一张图。' })
})

test('空段落可以接着写', () => {
  const a = parseArticle(
    `{
  "id": "09",
  "title": "标题",
  "status": "draft",
  "cover": { "art": "09-cover.png" },
  "blocks": [
    { "type": "paragraph", "text": "第一段。" },
    { "type": "paragraph", "text": "" }
  ]
}`,
    '09.json',
  )
  expect(a.blocks[1]).toEqual({ type: 'paragraph', text: '' })
})

test('摘要字数上限钉死为 120', () => {
  expect(DIGEST_MAX).toBe(120)
})

test('配图文件名含路径则抛错', () => {
  expect(() =>
    parseArticle(
      `{
"id": "09",
"title": "标题",
"status": "draft",
"cover": { "art": "09-cover.png" },
"blocks": [{ "type": "figure", "file": "../secret.png", "caption": "非法路径。" }]
}`,
      '09.json',
    )).toThrow(/figure\.file 不合法/)
})

async function writeItem(root: string, articleId: string, jsonId = articleId): Promise<string> {
  const item = path.join(root, articleId)
  const sourcePath = path.join(item, 'content.json')
  await mkdir(item, { recursive: true })
  await writeFile(sourcePath, sample.replace('"01"', `"${jsonId}"`), 'utf8')
  await writeFile(
    path.join(item, 'item.json'),
    JSON.stringify({
      channel: 'wechat',
      id: articleId,
      title: '切到后台，不是退出',
      contentKind: 'text',
      contentType: 'article',
      stage: 'draft',
      revision: 'test',
      publishedRevision: null,
      publishedAt: null,
      ship: {},
      updatedAt: '2026-11-27T00:00:00.000Z',
    }),
    'utf8',
  )
  return sourcePath
}

test('loadArticles 读取 content.json，并要求目录名与 id 一致', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mkt-'))
  try {
    const sourcePath = await writeItem(dir, '01')
    await writeFile(path.join(dir, '01.json'), sample, 'utf8')
    const list = loadArticles(dir)
    expect(list.map((row) => row.id)).toEqual(['01'])
    expect(list[0]?.sourcePath).toBe(sourcePath)
    expect(list[0]?.stage).toBe('draft')
    const mismatch = await writeItem(dir, '02', '09')
    expect(() => loadArticles(dir)).toThrow(new RegExp(`${mismatch}.*目录名.*id`))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('封面生图说明缺省为空，非字符串拒绝', () => {
  expect(parseArticle(sample, '01.json').coverNote).toBe('')
  const withNote = parseArticle(sample.replace('"blocks":', '"coverNote": "桌面俯拍，暖色窗光。",\n  "blocks":'), '01.json')
  expect(withNote.coverNote).toBe('桌面俯拍，暖色窗光。')
  expect(() => parseArticle(sample.replace('"blocks":', '"coverNote": 3,\n  "blocks":'), '01.json')).toThrow(/coverNote/)
})

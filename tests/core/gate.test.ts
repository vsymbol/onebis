import { test, expect } from 'vitest';
import { parseArticle, type ArticleContent } from '../../src/core/article.ts'
import { checkArticle } from '../../src/core/gate.ts'
import { blockedExport, readinessFor } from '../../src/core/exportGate.ts'
import { exportBlockMessage, exportHold } from '../../src/core/exportHold.ts'
import { PLATFORM_CONTENT } from '../../src/core/platformContent.ts'
import { listChannels } from '../../src/channels/service.ts'

function parse(over: Record<string, unknown>): ArticleContent {
  return parseArticle(
    JSON.stringify({
      id: '02',
      title: '标题',
      cover: { art: 'cover.png' },
      blocks: [{ type: 'paragraph', text: '正文一句。' }],
      ...over,
    }),
    'x.json',
  )
}

test('文章检查只汇总客观内容与结构问题', () => {
  const a = parse({
    blocks: [
      { type: 'paragraph', text: '有问题加我微信 abcde，顺便赋能。' },
      { type: 'paragraph', text: '' },
    ],
  })
  const r = checkArticle(a)
  expect(r.ok).toBe(false)
  expect(r.issues.length).toBe(3)
  expect(r.issues.some((i) => i.code === 'wechat-contact')).toBeTruthy()
  expect(r.issues.some((i) => i.code === 'empty-block')).toBeTruthy()
  expect(r.issues.some((i) => i.code === 'banned-jargon-funeng')).toBeTruthy()
})

test('文章检查不再执行选题、排期和第一篇专用规则', () => {
  const a = parse({
    title: '带团队鸡汤怎么带',
    blocks: [{ type: 'paragraph', text: '也可以写一段说明。' }],
  })
  const r = checkArticle(a)
  expect(r.ok).toBe(true)
  expect(r.issues).toEqual([])
})

test('文章检查会拦住摘要里的疑似私钥', () => {
  const r = checkArticle(parse({ digest: '配置里出现了 BEGIN PRIVATE KEY，不能公开。' }))
  expect(r.ok).toBe(false)
  expect(r.issues.some((issue) => issue.code === 'secret-shape')).toBeTruthy()
})

test('文章检查会拦住没有块的空文章', () => {
  const r = checkArticle(parse({ blocks: [] }))
  expect(r.ok).toBe(false)
  expect(r.issues.some((issue) => issue.code === 'empty-article')).toBeTruthy()
})

test('文章检查会拦住完全没有可见内容的空壳块', () => {
  const blocks = [
    { type: 'paragraph', text: ' ', theme: '黄砖', cost: '\n' },
    { type: 'compare', rows: [] },
    { type: 'steps', items: ['', ' \n '] },
    { type: 'section', no: ' ', title: '' },
    { type: 'paragraph', text: ' \n' },
    { type: 'figure', file: '', title: '', script: '', caption: '' },
  ]
  const r = checkArticle(parse({ blocks }))
  expect(r.ok).toBe(false)
  expect(r.issues.filter((issue) => issue.code === 'empty-block').length).toBe(blocks.length)
})

test('文章检查允许有任一可见内容的合理不完整块', () => {
  const r = checkArticle(
    parse({
      blocks: [
        { type: 'paragraph', text: '这个判断成立。', theme: '黄砖', cost: '' },
        { type: 'compare', rows: [{ left: '左侧有内容。', right: '' }] },
        { type: 'steps', items: ['', '其中一步有内容。'] },
        { type: 'section', no: '', title: '章节标题' },
        { type: 'paragraph', text: '开篇有字。' },
        { type: 'figure', file: 'figure.png', title: '', script: '', caption: '' },
        { type: 'figure', file: '', title: '收款分路', script: '画手机和服务器各走一条。', caption: '' },
      ],
    }),
  )
  expect(r.ok).toBe(true)
  expect(r.issues).toEqual([])
})

test('文章检查会扫描封面文件名以外的可见文案', () => {
  const r = checkArticle(parse({ digest: '有问题加我微信 abcde。' }))
  expect(r.ok).toBe(false)
  expect(r.issues.some((issue) => issue.code === 'wechat-contact')).toBeTruthy()
})

const filled = {
  title: '标题',
  body: '正文',
  blocks: [{ type: 'paragraph', text: '正文' }],
  script: '口播',
  cut: { url: 'https://example.com/a.mp4' },
  cover: { art: 'cover.png' },
  images: ['01.png'],
}

test('起草只能预览，审校在栏目和素材齐备时可以导出', () => {
  const draft = readinessFor({ channel: 'x', stage: 'draft', parsed: true, content: filled, fileExists: () => true })
  expect(draft.exportReady).toBe(false)
  expect(draft.items.map((item) => item.id)).toEqual(['body', 'images'])
  const review = readinessFor({ channel: 'x', stage: 'review', parsed: true, content: filled, fileExists: () => true })
  expect(review.exportReady).toBe(true)
  expect(review.items.map((item) => item.id)).toEqual(['body', 'images'])
  const missing = readinessFor({
    channel: 'wechat',
    stage: 'published',
    parsed: true,
    content: { ...filled, cover: null },
    fileExists: () => true,
  })
  expect(missing.exportReady).toBe(false)
  expect(missing.items.find((item) => item.id === 'cover')?.done).toBe(false)
})

test('动态配图可选，但列出的图片必须存在', () => {
  for (const channel of ['x', 'weibo', 'threads', 'bluesky', 'mastodon']) {
    const empty = readinessFor({ channel, stage: 'review', parsed: true, content: { ...filled, images: [] } })
    expect(empty.items.map((item) => item.id), channel).toEqual(['body'])
    expect(empty.exportReady, channel).toBe(true)

    const missing = readinessFor({
      channel,
      stage: 'review',
      parsed: true,
      content: { ...filled, images: ['01.png', '02.png'] },
      fileExists: (name) => name === '01.png',
    })
    expect(missing.items.map((item) => item.id), channel).toEqual(['body', 'images'])
    expect(missing.items.find((item) => item.id === 'images')?.missing, channel).toEqual(['02.png'])
    expect(missing.exportReady, channel).toBe(false)
  }
})

test('公众号没有配图时不单列配图，缺多张图仍是一栏', () => {
  const plain = readinessFor({
    channel: 'wechat',
    stage: 'review',
    parsed: true,
    content: filled,
    fileExists: () => true,
  })
  expect(plain.items.map((item) => item.id)).toEqual(['title', 'blocks', 'cover'])
  expect(plain.exportReady).toBe(true)
  const figures = readinessFor({
    channel: 'wechat',
    stage: 'review',
    parsed: true,
    content: {
      ...filled,
      blocks: [
        { type: 'paragraph', text: '正文' },
        { type: 'figure', file: '01.png', title: '甲' },
        { type: 'figure', file: '02.png', title: '乙' },
      ],
    },
    fileExists: (name) => name === 'cover.png',
  })
  expect(figures.items.map((item) => item.id)).toEqual(['title', 'blocks', 'cover', 'figures'])
  expect(figures.items.find((item) => item.id === 'figures')).toEqual({ id: 'figures', done: false, missing: ['01.png', '02.png'] })
  expect(figures.items.filter((item) => item.done).length).toBe(3)
})

test('图片稿、结构块和成片各用自己的栏目', () => {
  const image = readinessFor({ channel: 'xiaohongshu', stage: 'review', parsed: true, content: { ...filled, images: [] }, fileExists: () => true })
  expect(image.items.map((item) => item.id)).toEqual(['title', 'body', 'images'])
  expect(image.items.find((item) => item.id === 'images')?.done).toBe(false)
  const blocks = readinessFor({ channel: 'juejin', stage: 'published', parsed: true, content: filled })
  expect(blocks.items.map((item) => item.id)).toEqual(['title', 'blocks'])
  expect(blocks.exportReady).toBe(true)
  const film = readinessFor({ channel: 'douyin', stage: 'review', parsed: true, content: { ...filled, video: '' } })
  expect(film.items.map((item) => item.id)).toEqual(['video'])
  expect(film.items.find((item) => item.id === 'video')?.done).toBe(false)
})

test('正文只有空块时按缺正文处理', () => {
  const empty = readinessFor({
    channel: 'wechat',
    stage: 'review',
    parsed: true,
    content: { ...filled, blocks: [{ type: 'paragraph', text: ' ' }] },
    fileExists: () => true,
  })
  expect(empty.items.find((item) => item.id === 'blocks')?.done).toBe(false)
  expect(empty.exportReady).toBe(false)
})

test('渠道字段必填与平台导出标准来自同一份注册表', () => {
  const result = listChannels()
  if (!result.ok) throw new Error(result.error.message)
  for (const channel of result.data) {
    expect(channel.requirements.export, channel.id).toEqual([
      ...PLATFORM_CONTENT[channel.id as keyof typeof PLATFORM_CONTENT].required,
    ])
  }
})

test('稿件无法解析时不占栏目', () => {
  const broken = readinessFor({ channel: 'wechat', stage: 'review', parsed: false, content: {} })
  expect(broken.exportReady).toBe(false)
  expect(broken.items).toEqual([])
  expect(broken.notice).toEqual({ code: 'invalid-json' })
})

test('缺项说明各平台同一句，只是栏目不同', () => {
  const channels = [
    'wechat',
    'xiaohongshu',
    'wechat-pic',
    'zhihu',
    'sspai',
    'v2ex',
    'juejin',
    'appinn',
    'x',
    'weibo',
    'threads',
    'bluesky',
    'mastodon',
    'jike',
    'douyin',
    'wechat-channels',
  ] as const
  for (const channel of channels) {
    const blocked = readinessFor({ channel, stage: 'draft', parsed: true, content: {} })
    expect(exportHold(blocked), channel).toBe('incomplete')
    expect(blocked.items.length, channel).toBeGreaterThan(0)
    expect(blockedExport(blocked), channel).toBe('稿件还不满足导出条件，请按检查结果补齐后再导出')
    expect(exportBlockMessage(blocked, 'en'), channel).toBe('This manuscript does not yet meet the export requirements. Complete the missing items in the check results, then export.')
    const ready = readinessFor({
      channel,
      stage: 'review',
      parsed: true,
      content: { ...filled, ...(channel === 'jike' ? { segments: [{ type: 'text', text: '正文' }] } : {}), video: 'video.mp4' },
      fileExists: () => true,
    })
    expect(ready.exportReady, channel).toBe(true)
    expect(exportHold(ready), channel).toBe(null)
  }
  const broken = readinessFor({ channel: 'juejin', stage: 'review', parsed: false, content: {} })
  expect(exportHold(broken)).toBe('unreadable')
  expect(blockedExport(broken)).toBe('这篇稿件无法读取，请检查文件后再试')
  expect(exportBlockMessage(broken, 'en')).toBe('This manuscript could not be read. Check the file and try again.')
})

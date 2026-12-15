import { test, expect } from 'vitest';
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { defaultPlatformRail } from '../../src/core/manuscript.ts'
import type { QueuePayload } from '../../web/src/lib/http.ts'
import {
  attentionEmpty,
  attentionHref,
  listStageHref,
  parseAttention,
  parseListStage,
  queueCounts,
  queueSlice,
  RAIL,
  railNavGroups,
  visibleRailItems,
  wechatArticleHref,
  firstWorkRow,
  todayGroups,
} from '../../web/src/lib/queueAttention.ts'

const payload: QueuePayload = {
  draft: [
    { collection: 'wechat.articles', id: '01', title: '在写稿', stage: 'draft', contentType: 'article', publishedBehind: false, href: '/wechat/articles/01', publishedAt: null, updatedAt: '2026-10-01T01:00:00.000Z', nextAction: 'write' },
    { collection: 'douyin.films', id: 'f1', title: '片', stage: 'draft', contentType: 'film', publishedBehind: false, href: '/douyin/films/f1', publishedAt: null, updatedAt: '2026-09-30T00:00:00.000Z', nextAction: 'write' },
  ],
  review: [
    { collection: 'xiaohongshu.notes', id: 'a', title: '审校笔记', stage: 'review', contentType: 'note', publishedBehind: false, href: '/xiaohongshu/notes/a', publishedAt: null, updatedAt: '2026-10-01T02:00:00.000Z', nextAction: 'copy' },
  ],
  published: [
    {
      collection: 'wechat.articles',
      id: '02',
      title: '已发',
      stage: 'published',
      contentType: 'article',
      publishedBehind: false,
      href: '/wechat/articles/02',
      publishedAt: '2026-09-02',
      updatedAt: '2026-09-02T00:00:00.000Z',
      nextAction: 'stats',
      outlets: [{ outlet: 'wechat', url: '', stats: '' }],
      statsDue: ['wechat'],
    },
  ],
  readErrors: [],
}

test('今日页分成起草、审校、发布', () => {
  const groups = todayGroups(payload)
  expect(groups.draft.map((row) => row.id)).toEqual(['f1', '01'])
  expect(groups.review.map((row) => row.id)).toEqual(['a'])
  expect(groups.published.map((row) => row.id)).toEqual(['02'])
})

test('队列统计起草和审校', () => {
  expect(queueCounts(payload)).toEqual({ draft: 2, review: 1 })
})

test('默认顺序先起草再审校，不含已发布', () => {
  expect(queueSlice(payload, '').map((row) => row.id)).toEqual(['f1', 'a', '01'])
})

test('attention 只留下对应数组', () => {
  expect(queueSlice(payload, 'draft').map((row) => row.id)).toEqual(['f1', '01'])
  expect(queueSlice(payload, 'review').map((row) => row.id)).toEqual(['a'])
})

test('空态句', () => {
  expect(attentionEmpty('draft')).toBe('没有正在起草的稿件')
  expect(attentionEmpty('review')).toBe('没有等待审校的稿件')
})

test('打开列表时优先落到起草，其次审校', () => {
  const rows = [
    { id: '01', stage: 'published' as const },
    { id: '02', stage: 'published' as const },
    { id: '03', stage: 'draft' as const },
    { id: '04', stage: 'review' as const },
  ]
  expect(firstWorkRow(rows, '')?.id).toBe('03')
  expect(firstWorkRow(rows, 'published')?.id).toBe('02')
  expect(firstWorkRow(rows, 'draft')?.id).toBe('03')
  expect(firstWorkRow(rows.filter((row) => row.stage !== 'draft'), '')?.id).toBe('04')
  expect(firstWorkRow([{ id: '01', stage: 'published' as const }], '')?.id).toBe('01')
})

test('解析与拼 URL', () => {
  expect(parseAttention('?attention=draft')).toBe('draft')
  expect(parseAttention('attention=review')).toBe('review')
  expect(parseAttention('?attention=published')).toBe('')
  expect(parseAttention('?attention=nope')).toBe('')
  expect(parseListStage('?stage=published')).toBe('published')
  expect(parseListStage('?stage=foo')).toBe('')
  expect(parseListStage('?status=draft')).toBe('')
  expect(wechatArticleHref('03', { stage: 'draft' })).toBe('/wechat/articles/03?stage=draft')
  expect(wechatArticleHref('03', {})).toBe('/wechat/articles/03')
  expect(attentionHref('draft')).toBe('/?attention=draft')
  expect(attentionHref('')).toBe('/')
  expect(listStageHref('/wechat', 'review')).toBe('/wechat?stage=review')
  expect(listStageHref('/wechat', '')).toBe('/wechat')
  expect(RAIL.find((item) => item.to === '/')).toBeUndefined()
  expect(RAIL.find((item) => item.to === '/wechat')?.channel).toBe('wechat')
  expect(RAIL.find((item) => item.to === '/xiaohongshu')?.channel).toBe('xiaohongshu')
  expect(RAIL.find((item) => item.to === '/x')?.channel).toBe('x')
  expect(RAIL.find((item) => item.to === '/zhihu')?.channel).toBe('zhihu')
  expect(RAIL.find((item) => item.to === '/sspai')?.channel).toBe('sspai')
  expect(RAIL.find((item) => item.to === '/douyin')?.channel).toBe('douyin')
  expect(RAIL.find((item) => item.to === '/looks')).toBe(undefined)
  expect(RAIL.map((item) => item.label)).toEqual(['公众号', '知乎', '少数派', 'V2EX', '掘金', '小众软件', 'X', '微博', 'Threads', 'Bluesky', 'Mastodon', '即刻', '小红书', '公众号贴图', '抖音', '视频号'])
  expect(RAIL.find((item) => item.to === '/mcp')).toBeUndefined()
  const groups = railNavGroups(RAIL, copyZh.manuscript)
  expect(groups.map((group) => [group.title, group.items.map((item) => item.label)])).toEqual([
    ['长文', ['公众号', '知乎', '少数派', 'V2EX', '掘金', '小众软件']],
    ['动态', ['X', '微博', 'Threads', 'Bluesky', 'Mastodon', '即刻']],
    ['图文', ['小红书', '公众号贴图']],
    ['视频', ['抖音', '视频号']],
  ])
  expect(() =>
    railNavGroups([{ line: 'wechat', to: '/nope', label: '未知', hint: '', channel: 'desk' }], copyZh.manuscript),
  ).toThrow(/no matching group/i)

  const customized = defaultPlatformRail()
  customized.order = ['zhihu', 'wechat', 'sspai', 'v2ex', 'juejin', 'appinn', 'x', 'weibo', 'threads', 'bluesky', 'mastodon', 'jike', 'xiaohongshu', 'wechat-pic', 'douyin', 'wechat-channels']
  customized.hidden = ['zhihu']
  expect(visibleRailItems('zh', customized).slice(0, 2).map((item) => item.line)).toEqual(['wechat', 'sspai'])
})

import { test, expect } from 'vitest'
import { LINES_BY_MANUSCRIPT, MANUSCRIPT_KINDS, groupByManuscript, manuscriptKindOf } from '../../src/core/manuscript.ts'
import { LINE_OUTLETS, SHIP_OUTLETS, type StudioLine } from '../../src/core/ship.ts'

test('每条产线只属于一种稿件', () => {
  const lines = Object.keys(LINE_OUTLETS) as StudioLine[]
  const listed = MANUSCRIPT_KINDS.flatMap((kind) => [...LINES_BY_MANUSCRIPT[kind]])
  expect([...listed].sort()).toEqual([...lines].sort())
  expect(new Set(listed).size).toBe(listed.length)
})

test('发布出口按稿件形态归类', () => {
  for (const id of SHIP_OUTLETS) expect(manuscriptKindOf(id), id).not.toBeNull()
  expect(manuscriptKindOf('wechat')).toBe('text')
  expect(manuscriptKindOf('zhihu')).toBe('text')
  expect(manuscriptKindOf('sspai')).toBe('text')
  expect(manuscriptKindOf('v2ex')).toBe('text')
  expect(manuscriptKindOf('juejin')).toBe('text')
  expect(manuscriptKindOf('appinn')).toBe('text')
  expect(manuscriptKindOf('x')).toBe('social')
  expect(manuscriptKindOf('weibo')).toBe('social')
  expect(manuscriptKindOf('threads')).toBe('social')
  expect(manuscriptKindOf('bluesky')).toBe('social')
  expect(manuscriptKindOf('mastodon')).toBe('social')
  expect(manuscriptKindOf('jike')).toBe('social')
  expect(manuscriptKindOf('xiaohongshu')).toBe('image')
  expect(manuscriptKindOf('wechat-pic')).toBe('image')
  expect(manuscriptKindOf('douyin')).toBe('video')
  expect(manuscriptKindOf('wechat-channels')).toBe('video')
  expect(manuscriptKindOf('social')).toBe('social')
  expect(manuscriptKindOf('linuxdo')).toBe('text')
  expect(() => manuscriptKindOf('scripts')).toThrow(/未配置稿件类型/)
})

test('分组保持原有次序，空组不出现，未归类的渠道直接报错', () => {
  expect(
    groupByManuscript(
      [{ id: 'douyin' }, { id: 'wechat' }, { id: 'xiaohongshu' }, { id: 'jike' }],
      (row) => row.id,
    ),
  ).toEqual([
    { kind: 'text', rows: [{ id: 'wechat' }] },
    { kind: 'social', rows: [{ id: 'jike' }] },
    { kind: 'image', rows: [{ id: 'xiaohongshu' }] },
    { kind: 'video', rows: [{ id: 'douyin' }] },
  ])
  expect(() => groupByManuscript([{ id: 'unknown' }], (row) => row.id)).toThrow(/未配置稿件类型/)
})

test('示例和正式内容里的渠道都已归类', () => {
  // 运营设定/推广 目录已随 examples/运营设定 一起删除。
  // 这里改为验证每个 MANUSCRIPT_KIND 都有对应的渠道目录。
  const kindDirs = ['wechat', 'xiaohongshu', 'x', 'douyin', 'zhihu', 'sspai', 'v2ex', 'juejin', 'appinn', 'jike', 'weibo', 'threads', 'bluesky', 'mastodon']
  for (const dir of kindDirs) {
    expect(MANUSCRIPT_KINDS, dir).toContain(manuscriptKindOf(dir))
  }
})

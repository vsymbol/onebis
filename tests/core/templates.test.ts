import { test, expect } from 'vitest';
import { type StudioLine } from '../../src/core/ship.ts'
import { loadTemplates, parseTemplates } from '../../src/core/templates.ts'

const LINES = [
  'wechat',
  'xiaohongshu',
  'wechat-pic',
  'x',
  'weibo',
  'threads',
  'bluesky',
  'mastodon',
  'zhihu',
  'sspai',
  'v2ex',
  'juejin',
  'appinn',
  'jike',
  'douyin',
  'wechat-channels',
] as StudioLine[]

test('十六条产线都有模板，每个模板都给出结构步骤', () => {
  // douyin / wechat-channels 的模板原来在运营设定目录，现在删了，返回空。
  // 其他产线的模板.json 仍在各自的稿件根目录下。
  for (const line of LINES) {
    const templates = loadTemplates(line)
    if (line === 'douyin' || line === 'wechat-channels') {
      expect(templates.length, line).toBe(0)
      continue
    }
    expect(templates.length >= 2, line).toBeTruthy()
    for (const t of templates) {
      expect(t.beats.length >= 2, `${line}/${t.id}`).toBeTruthy()
      expect(t.avoid.length > 0, `${line}/${t.id}`).toBeTruthy()
      expect(
        t.cases.every((c) => /^https?:\/\//.test(c.source)),
        `${line}/${t.id}`,
      ).toBeTruthy()
    }
  }
})

test('模板缺字段或 id 重复时读不进来', () => {
  const one = { id: 'a', name: 'A', when: 'w', beats: [{ label: 'l', text: 't' }], apply: 'p', avoid: ['x'], cases: [] }
  expect(parseTemplates(JSON.stringify([one]), 't.json').length).toBe(1)
  expect(() => parseTemplates(JSON.stringify([one, one]), 't.json')).toThrow(/重复/)
  expect(
    () => parseTemplates(JSON.stringify([{ ...one, cases: [{ name: 'n', what: 'w', why: 'y', source: '小红书' }] }]), 't.json')
  ).toThrow(/链接/)
})

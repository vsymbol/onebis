import { test, expect } from 'vitest';
import { parseOutbox } from '../../src/core/outbox.ts'
import { formatXhsTopics, parseTopicDraft } from '../../src/core/xhsTopics.ts'

test('小红书笔记须有开口或做成，缺了就解析失败', () => {
  expect(() =>
    parseOutbox(
      JSON.stringify({
        id: 'x',
        title: '题',
        status: 'draft',
        body: '正文',
      }),
      'n.json',
      'xiaohongshu',
    )).toThrow(/kind/)
})

test('知乎正文是结构块：缺 blocks 与非法块都拒绝', () => {
  expect(() =>
    parseOutbox(
      JSON.stringify({ id: '1', title: '题', status: 'draft' }),
      'a.json',
      'zhihu',
    )).toThrow(/blocks/)

  expect(() =>
    parseOutbox(
      JSON.stringify({
        id: '1',
        title: '题',
        status: 'draft',
        blocks: [{ type: 'nope' }],
      }),
      'a.json',
      'zhihu',
    )).toThrow(/块 type 不合法/)

  const rich = parseOutbox(
    JSON.stringify({
      id: '1',
      title: '面试被问离职原因，怎么说得真实又清楚？',
      status: 'draft',
      blocks: [
        { type: 'section', no: '', title: '面试官到底想确认什么？' },
        { type: 'quote', text: '先陈述客观事实，再确认双方边界。' },
      ],
    }),
    'a.json',
    'zhihu',
  )
  expect(rich.blocks).toHaveLength(2)
})

test('X 短帖不要求笔记类型', () => {
  const post = parseOutbox(
    JSON.stringify({
      id: '1',
      title: '支付',
      status: 'draft',
      body: '账必须对得上。',
      sourceArticle: '01',
    }),
    'p.json',
    'x',
  )
  expect(post.kind).toBe(null)
  expect(post.sourceArticle).toBe('01')
  expect(post.images).toEqual([])
})

test('小红书话题收成可粘贴的一行', () => {
  expect(parseTopicDraft('#高情商回复  职场沟通 #高情商回复')).toEqual(['高情商回复', '职场沟通'])
  expect(formatXhsTopics(['高情商回复', '职场沟通', '怎么回领导'])).toBe('#高情商回复 #职场沟通 #怎么回领导')
  expect(() =>
    parseOutbox(
      JSON.stringify({
        id: 'x',
        title: '题',
        status: 'draft',
        kind: 'use',
        body: '正文',
        topics: ['带符号！'],
      }),
      'n.json',
      'xiaohongshu',
    )).toThrow(/topics\[0\]/)
})

test('小红书配图说明与图片一一对齐，旧数据缺省为空', () => {
  const base = { id: 'x', title: '题', status: 'draft', kind: 'use', body: '正文' }
  const notes = parseOutbox(JSON.stringify({ ...base, images: ['01.png', '02.jpg'], imageNotes: ['封面说明'] }), 'n.json', 'xiaohongshu')
  expect(notes.images).toEqual(['01.png', '02.jpg'])
  expect(notes.imageNotes).toEqual(['封面说明', ''])
  const legacy = parseOutbox(JSON.stringify({ ...base, images: ['01.png'] }), 'n.json', 'xiaohongshu')
  expect(legacy.imageNotes).toEqual([''])
  expect(() => parseOutbox(JSON.stringify({ ...base, images: ['01.png'], imageNotes: [1] }), 'n.json', 'xiaohongshu')).toThrow('imageNotes 须是字符串数组')
})

test('封面生图说明随发稿元数据保存，即刻说明只放在片段里', () => {
  const article = parseOutbox(JSON.stringify({ id: '1', title: '题', status: 'draft', blocks: [], coverFile: 'cover.png', coverNote: '暖色窗光，桌面俯拍。' }), 'a.json', 'juejin')
  expect(article.coverFile).toBe('cover.png')
  expect(article.coverNote).toBe('暖色窗光，桌面俯拍。')
  const jike = parseOutbox(JSON.stringify({ id: '1', title: '题', status: 'draft', segments: [{ type: 'image', file: '01.png', note: '人物侧影。' }] }), 'j.json', 'jike')
  expect(jike.segments).toEqual([{ type: 'image', file: '01.png', note: '人物侧影。' }])
  expect(jike.imageNotes).toEqual([])
})

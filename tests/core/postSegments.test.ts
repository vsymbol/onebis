import { describe, expect, test } from 'vitest'
import { alignImageNotes, parsePostSegments, postSegmentBody, postSegmentImages, postSegmentText, postSegmentTopics } from '../../src/core/postSegments.ts'

const source = 'examples/jike/items/01/item.json'
const segments = [
  { type: 'text', text: '第一段' },
  { type: 'topic', topic: '独立开发' },
  { type: 'image', file: '01.png' },
  { type: 'text', text: '第二段' },
]

describe('即刻有序内容片段', () => {
  test('解析保留顺序，并派生正文、图片和话题', () => {
    const parsed = parsePostSegments(segments, source)
    expect(parsed).toEqual(segments)
    expect(postSegmentBody(parsed)).toBe('第一段\n第二段')
    expect(postSegmentImages(parsed)).toEqual(['01.png'])
    expect(postSegmentTopics(parsed)).toEqual(['独立开发'])
    expect(postSegmentText(parsed)).toBe('第一段\n\n#独立开发\n\n第二段')
  })

  test('拒绝缺失、空话题、非法图片名和未知片段', () => {
    expect(() => parsePostSegments(undefined, source)).toThrow('segments 须是数组')
    expect(() => parsePostSegments([{ type: 'topic', topic: '' }], source)).toThrow('topic 不合法')
    expect(() => parsePostSegments([{ type: 'image', file: '../secret.png' }], source)).toThrow('file 须是')
    expect(() => parsePostSegments([{ type: 'video', file: '01.mp4' }], source)).toThrow('type 不合法')
  })
})

test('即刻图片片段带生图说明，空说明不落字段，非字符串拒绝', () => {
  const parsed = parsePostSegments(
    [
      { type: 'image', file: '01.png', note: '俯拍桌面，暖色窗光。' },
      { type: 'image', file: '02.jpg', note: '' },
    ],
    source,
  )
  expect(parsed).toEqual([
    { type: 'image', file: '01.png', note: '俯拍桌面，暖色窗光。' },
    { type: 'image', file: '02.jpg' },
  ])
  expect(() => parsePostSegments([{ type: 'image', file: '01.png', note: 7 }], source)).toThrow('note 须是字符串')
})

test('配图说明按图片张数补齐与截断，旧数据缺省为空', () => {
  expect(alignImageNotes(undefined, 2)).toEqual(['', ''])
  expect(alignImageNotes(['封面说明'], 2)).toEqual(['封面说明', ''])
  expect(alignImageNotes(['一', '二'], 1)).toEqual(['一'])
  expect(alignImageNotes([7, '二'], 2)).toEqual(['', '二'])
})

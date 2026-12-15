import { describe, expect, test } from 'vitest'
import { parsePostSegments, postSegmentBody, postSegmentImages, postSegmentText, postSegmentTopics } from '../../src/core/postSegments.ts'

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

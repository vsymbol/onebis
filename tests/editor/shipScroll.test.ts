import { describe, expect, test } from 'vitest'
import { anchorMoved, keepId } from '../../web/src/editor/previewSync.ts'

describe('改稿锚点', () => {
  test('同一块对象保持同一个身份，换一块就换身份', () => {
    const block = { type: 'paragraph', text: '甲' }
    const again = keepId(block)
    expect(keepId(block)).toBe(again)
    expect(keepId({ type: 'paragraph', text: '甲' })).not.toBe(again)
  })

  test('插入或删除留在原侧，搬移越过邻块', () => {
    const cards = ['a', 'b', 'c', 'd']
    expect(anchorMoved(cards, 'c', 'b', 'd')).toBe(false)
    expect(anchorMoved(['a', 'b', 'x', 'c', 'd'], 'c', 'b', 'd')).toBe(false)
    expect(anchorMoved(['a', 'c', 'd'], 'c', 'b', 'd')).toBe(false)
    expect(anchorMoved(['a', 'b', 'd', 'c'], 'c', 'b', 'd')).toBe(true)
    expect(anchorMoved(['a', 'c', 'b', 'd'], 'c', 'b', 'd')).toBe(true)
    expect(anchorMoved(['c', 'a', 'b', 'd'], 'c', '', 'a')).toBe(false)
    expect(anchorMoved(cards, 'missing', 'b', 'd')).toBe(false)
  })
})

// @vitest-environment happy-dom
import { describe, expect, test, vi } from 'vitest'
import { anchorMoved, keepId, paintPreviewSelection } from '../../web/src/editor/previewSync.ts'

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

describe('预览聚焦外框', () => {
  test('同一预览节点不重复查询，节点替换或换锚点后外框跟着移动', () => {
    document.body.innerHTML = `
      <div class="pane-doc"><div class="body-card"><div data-edit="3"></div></div><div class="body-card"><div data-edit="4"></div></div></div>
      <div class="pane-preview"><div data-preview="3">旧正文</div><div data-preview="4">下一段</div></div>
    `
    const edit = document.querySelector('.pane-doc') as HTMLElement
    const preview = document.querySelector('.pane-preview') as HTMLElement
    const nativeCss = globalThis.CSS
    vi.stubGlobal('CSS', { escape: nativeCss.escape.bind(nativeCss) })
    const queryPreview = vi.spyOn(preview, 'querySelectorAll')
    try {
      paintPreviewSelection(preview, edit, '3')
      paintPreviewSelection(preview, edit, '3')
      expect(queryPreview).toHaveBeenCalledTimes(1)
      const hit = preview.querySelector('[data-preview="3"]') as HTMLElement
      expect(hit.hasAttribute('data-focused')).toBe(true)
      expect(hit.hasAttribute('data-focused-brick')).toBe(true)

      const replacement = hit.cloneNode() as HTMLElement
      replacement.textContent = '新正文'
      hit.replaceWith(replacement)
      paintPreviewSelection(preview, edit, '3')
      expect(queryPreview).toHaveBeenCalledTimes(2)
      expect(replacement.hasAttribute('data-focused-brick')).toBe(true)

      paintPreviewSelection(preview, edit, '4')
      expect(queryPreview).toHaveBeenCalledTimes(3)
      expect(replacement.hasAttribute('data-focused')).toBe(false)
      expect(replacement.hasAttribute('data-focused-brick')).toBe(false)
      const next = preview.querySelector('[data-preview="4"]') as HTMLElement
      expect(next.hasAttribute('data-focused')).toBe(true)
      expect(next.hasAttribute('data-focused-brick')).toBe(true)
    } finally {
      queryPreview.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  test('一块砖有多个锚点时外框只描在共同外框上', () => {
    document.body.innerHTML = `
      <div class="pane-doc"><div class="body-card"><div data-edit="7"></div></div></div>
      <div class="pane-preview"><section><p data-preview="7">甲</p><p data-preview="7">乙</p></section></div>
    `
    const edit = document.querySelector('.pane-doc') as HTMLElement
    const preview = document.querySelector('.pane-preview') as HTMLElement
    const nativeCss = globalThis.CSS
    vi.stubGlobal('CSS', { escape: nativeCss.escape.bind(nativeCss) })
    try {
      paintPreviewSelection(preview, edit, '7')
      const section = preview.querySelector('section') as HTMLElement
      expect(section.hasAttribute('data-focused-brick')).toBe(true)
      expect(preview.querySelectorAll('p[data-focused-brick]')).toHaveLength(0)

      paintPreviewSelection(preview, edit, '')
      expect(section.hasAttribute('data-focused-brick')).toBe(false)
      expect(preview.querySelectorAll('[data-focused]')).toHaveLength(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

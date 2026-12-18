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

describe('预览选区绘制', () => {
  test('同一预览节点不重复建 Range，节点替换或换锚点后重画', () => {
    document.body.innerHTML = `
      <div class="pane-doc"><div class="body-card"><div data-edit="3"></div></div><div class="body-card"><div data-edit="4"></div></div></div>
      <div class="pane-preview"><div data-preview="3">旧正文</div><div data-preview="4">下一段</div></div>
    `
    const edit = document.querySelector('.pane-doc') as HTMLElement
    const preview = document.querySelector('.pane-preview') as HTMLElement
    const highlights = new Map<string, unknown>()
    const nativeCss = globalThis.CSS
    vi.stubGlobal('Highlight', class { constructor(_range: Range) {} })
    vi.stubGlobal('CSS', { escape: nativeCss.escape.bind(nativeCss), highlights })
    const createRange = vi.spyOn(document, 'createRange')
    const queryPreview = vi.spyOn(preview, 'querySelectorAll')
    try {
      paintPreviewSelection(preview, edit, '3')
      paintPreviewSelection(preview, edit, '3')
      expect(createRange).toHaveBeenCalledTimes(1)
      expect(queryPreview).toHaveBeenCalledTimes(1)
      expect(highlights.has('preview-source-selection')).toBe(true)
      expect(preview.querySelector('[data-preview="3"]')?.classList.contains('is-focused')).toBe(true)

      const oldHit = preview.querySelector('[data-preview="3"]') as HTMLElement
      const replacement = oldHit.cloneNode() as HTMLElement
      replacement.textContent = '新正文'
      oldHit.replaceWith(replacement)
      paintPreviewSelection(preview, edit, '3')
      expect(createRange).toHaveBeenCalledTimes(2)

      paintPreviewSelection(preview, edit, '4')
      expect(createRange).toHaveBeenCalledTimes(3)
      expect(replacement.classList.contains('is-focused')).toBe(false)
      expect(preview.querySelector('[data-preview="4"]')?.classList.contains('is-focused')).toBe(true)
    } finally {
      queryPreview.mockRestore()
      createRange.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})

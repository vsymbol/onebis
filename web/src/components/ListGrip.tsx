import type { PointerEvent as ReactPointerEvent } from 'react'
import { applyListWidth, applyPreviewWidth, persistListWidth, persistPreviewWidth } from '../lib/listWidth.ts'
import { useCopy } from '../lib/locale.tsx'

export function ListGrip({ edge = 'list' }: { edge?: 'list' | 'preview' }) {
  const copy = useCopy()
  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    e.preventDefault()
    const layout = e.currentTarget.closest('.panes, .skills-desk, .mcp-layout, .llm-layout')
    const pane =
      edge === 'preview'
        ? (layout?.querySelector('.pane-preview.pane-stage') ?? layout?.querySelector('.pane-preview'))
        : layout?.querySelector('.pane-list, .capability-rail')
    if (!(pane instanceof HTMLElement)) return
    const box = pane.getBoundingClientRect()
    const grip = e.currentTarget
    grip.setPointerCapture(e.pointerId)
    // 拖拽期间逐帧写宽度，轨道不跟弹簧，保持跟手。
    layout?.classList.add('is-grip-drag')
    let width = 0
    function move(ev: PointerEvent) {
      width = edge === 'preview' ? applyPreviewWidth(box.right - ev.clientX) : applyListWidth(ev.clientX - box.left)
    }
    function up() {
      layout?.classList.remove('is-grip-drag')
      if (width) {
        if (edge === 'preview') persistPreviewWidth(width)
        else persistListWidth(width)
      }
      grip.removeEventListener('pointermove', move)
      grip.removeEventListener('pointerup', up)
      grip.removeEventListener('pointercancel', up)
    }
    grip.addEventListener('pointermove', move)
    grip.addEventListener('pointerup', up)
    grip.addEventListener('pointercancel', up)
  }

  return (
    <button
      type="button"
      className={edge === 'preview' ? 'list-grip preview-grip' : 'list-grip'}
      aria-label={edge === 'preview' ? copy.preview.resizePreview : copy.preview.resizeList}
      onPointerDown={onPointerDown}
    />
  )
}

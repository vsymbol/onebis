import { useCallback, useLayoutEffect, useState } from 'react'

const KEY_PREFIX = 'studio-preview-open:'

function storageKey(line: string): string {
  return `${KEY_PREFIX}${line}`
}

/** 当前容器是否已把预览收成浮层；由 CSS 的 --preview-overlay 决定，不在 JS 复算阈值。 */
function previewOverlay(): boolean {
  if (typeof document === 'undefined') return false
  const panes = document.querySelector('.panes')
  return panes instanceof HTMLElement && getComputedStyle(panes).getPropertyValue('--preview-overlay').trim() === '1'
}

function readStored(line: string): boolean | null {
  if (typeof localStorage === 'undefined') return null
  const stored = localStorage.getItem(storageKey(line))
  if (stored === 'open') return true
  if (stored === 'closed') return false
  return null
}

function writeOpen(line: string, open: boolean): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(storageKey(line), open ? 'open' : 'closed')
}

export type DeskPreview = {
  open: boolean
  toggle: () => void
  setOpen: (open: boolean) => void
}

/**
 * 各渠道共用第三栏开合状态。按渠道记住，切换稿件和切页都不重置。
 * 开合由外层轨道的宽度插值完成，预览内容在收起动画结束后才隐藏；
 * 系统开启减少动态时由样式里的过渡降级处理。
 */
export function useDeskPreview(line: string): DeskPreview {
  // 有存储偏好就按偏好，没存过就先按当前 CSS 模式给默认，layout effect 在首帧前落定。
  const [open, setOpenState] = useState(() => readStored(line) ?? !previewOverlay())

  // 首次挂载和切换渠道时读 CSS 容器结果；有存储偏好时不覆盖。
  // 窗口缩放不自动开关，只由 CSS 切换并排↔浮层呈现。
  useLayoutEffect(() => {
    if (readStored(line) !== null) return
    const next = !previewOverlay()
    setOpenState((current) => (current === next ? current : next))
  }, [line])

  const setOpen = useCallback(
    (next: boolean) => {
      writeOpen(line, next)
      setOpenState(next)
    },
    [line],
  )

  const toggle = useCallback(() => {
    setOpenState((current) => {
      const next = !current
      writeOpen(line, next)
      return next
    })
  }, [line])

  return { open, toggle, setOpen }
}

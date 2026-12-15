import { useCallback, useLayoutEffect, useState } from 'react'

const KEY_PREFIX = 'studio-preview-open:'

/** 与 styles/theme.css 的 --container-pair 一致：稿纸和预览并排得下。 */
const PAIR_MIN_WIDTH = 908

function storageKey(line: string): string {
  return `${KEY_PREFIX}${line}`
}

function hasRoomForPanes(): boolean {
  if (typeof document === 'undefined') return true
  const main = document.querySelector('.desk-main')
  const width = main instanceof HTMLElement ? main.clientWidth : window.innerWidth
  return width >= PAIR_MIN_WIDTH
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
  // 有存储偏好就按偏好，没存过就按当前容器宽度同步定开合。
  // 不能先渲染成收起再在 layout effect 里打开：换页时预览会重放一次滑入，三栏也跟着抖一帧。
  const [open, setOpenState] = useState(() => readStored(line) ?? hasRoomForPanes())

  // 首次提交后按真实容器宽度复核一次；窗口尺寸变化时也走这里。有存储偏好时不覆盖。
  useLayoutEffect(() => {
    if (readStored(line) !== null) return
    const next = hasRoomForPanes()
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

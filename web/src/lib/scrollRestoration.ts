import { useLayoutEffect, useRef, type RefObject } from 'react'

const STORAGE_PREFIX = 'studio:scroll:'

function readScrollTop(key: string): number | undefined {
  const raw = sessionStorage.getItem(key)
  if (raw === null) return undefined
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : undefined
}

function writeScrollTop(key: string, value: number): void {
  sessionStorage.setItem(key, String(value))
}

export function studioScrollKey(scope: string, id: string, stage = ''): string {
  return `${STORAGE_PREFIX}${encodeURIComponent(scope)}:${encodeURIComponent(id)}:${encodeURIComponent(stage)}`
}

/**
 * 记住滚动区的落地位置。正文窗口化后由卡片自己按「顶部卡片 + 相对偏移」恢复，
 * 这里传 restore: false 只记录像素，不抢先写回，两套机制不会互相盖。
 */
export function useStudioScrollRestoration(
  key: string,
  { restore = true }: { restore?: boolean } = {},
): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const scrollEl = el
    const savedTop = restore ? readScrollTop(key) : undefined
    if (savedTop !== undefined) scrollEl.scrollTop = savedTop

    function rememberScroll() {
      writeScrollTop(key, scrollEl.scrollTop)
    }

    scrollEl.addEventListener('scroll', rememberScroll, { passive: true })
    const frame = requestAnimationFrame(() => {
      if (savedTop !== undefined) scrollEl.scrollTop = savedTop
    })
    return () => {
      cancelAnimationFrame(frame)
      scrollEl.removeEventListener('scroll', rememberScroll)
    }
  }, [key, restore])

  return ref
}

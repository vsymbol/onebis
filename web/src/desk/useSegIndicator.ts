import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

type SegRect = { left: number; top: number; width: number; height: number }

/** 每条轨道上一次真正画出来的滑块矩形。筛选会换路由并重建节点，靠它接着上一次的位置。 */
const lastPaint = new Map<string, SegRect>()
type Track = { el: HTMLElement; item: HTMLElement; target: SegRect }
const track = new Map<string, Track>()
type Pending = { outer: number; inner?: number }
const pendingFrame = new Map<string, Pending>()

function measure(scroller: HTMLElement, item: HTMLElement): SegRect {
  const base = scroller.getBoundingClientRect()
  const rect = item.getBoundingClientRect()
  return {
    left: rect.left - base.left + scroller.scrollLeft,
    top: rect.top - base.top + scroller.scrollTop,
    width: rect.width,
    height: rect.height,
  }
}

function write(scroller: HTMLElement, rect: SegRect) {
  for (const [name, value] of Object.entries(rect)) {
    scroller.style.setProperty(`--seg-${name}`, `${value}px`)
  }
}

function same(a: SegRect, b: SegRect) {
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height
}

function afterPaint(key: string, run: () => void) {
  const pending: Pending = {
    outer: requestAnimationFrame(() => {
      pending.inner = requestAnimationFrame(() => {
        pendingFrame.delete(key)
        run()
      })
    }),
  }
  pendingFrame.set(key, pending)
}

function cancelAfterPaint(key: string) {
  const pending = pendingFrame.get(key)
  if (!pending) return
  cancelAnimationFrame(pending.outer)
  if (pending.inner != null) cancelAnimationFrame(pending.inner)
  pendingFrame.delete(key)
}

/**
 * 让筛选轨道的滑块跟着当前项走，并在节点重建后接着上一次的位置。
 * 锚点定位在重建节点上没有过渡起点，这里改用自定义属性驱动同一个伪元素：
 * 先铺上一帧画出来的矩形，隔一帧再写新矩形，让过渡从可见位置开始。
 *
 * 滑块尺寸只在目标项或轨道尺寸变化时重测。列表和稿件一起重渲染时不读布局，
 * 避免在长稿件提交中间反复强制排版。
 */
export function useSegIndicator(scrollerRef: RefObject<HTMLElement | null>, key: string): void {
  const observerRef = useRef<ResizeObserver | null>(null)
  const observedRef = useRef<Element[]>([])

  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    const item = scroller?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!scroller || !item) return
    const known = track.get(key)
    if (!known || known.el !== scroller || known.item !== item) {
      const next = measure(scroller, item)
      if (!known) {
        write(scroller, next)
      } else if (known.el === scroller) {
        // 同一条筛选条换目标：直接写新矩形，CSS 过渡会从当前画到的位置接着走。
        cancelAfterPaint(key)
        scroller.classList.add('is-seg-live')
        write(scroller, next)
      } else {
        // 节点重建：先铺上一次的矩形，隔一帧再写新矩形，过渡才有起点。
        cancelAfterPaint(key)
        const from = lastPaint.get(key) ?? known.target
        if (same(from, next)) {
          write(scroller, next)
        } else {
          write(scroller, from)
          afterPaint(key, () => {
            scroller.classList.add('is-seg-live')
            write(scroller, next)
          })
        }
      }
      track.set(key, { el: scroller, item, target: next })
      lastPaint.set(key, next)
    }

    // 轨道或任一分段的盒子变化（窗口缩放、语言切换、栏宽拖动）时再测一次。
    const targets: Element[] = [scroller, ...scroller.querySelectorAll('a')]
    const unchanged =
      targets.length === observedRef.current.length && targets.every((el, index) => el === observedRef.current[index])
    if (unchanged) return
    observerRef.current?.disconnect()
    if (typeof ResizeObserver === 'undefined') return
    const sync = () => {
      const current = scroller.querySelector<HTMLElement>('[aria-current="page"]')
      if (!current) return
      const next = measure(scroller, current)
      const knownNow = track.get(key)
      if (knownNow && same(knownNow.target, next)) return
      cancelAfterPaint(key)
      scroller.classList.add('is-seg-live')
      write(scroller, next)
      track.set(key, { el: scroller, item: current, target: next })
      lastPaint.set(key, next)
    }
    const observer = new ResizeObserver(sync)
    for (const el of targets) observer.observe(el)
    observerRef.current = observer
    observedRef.current = targets
  })

  useEffect(() => {
    return () => {
      observerRef.current?.disconnect()
      observerRef.current = null
      observedRef.current = []
    }
  }, [])
}

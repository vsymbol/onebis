import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { cn } from '../ui/cn'
import { SCROLL_IDLE_MS } from '../lib/scrollActivity.ts'
import type { OutlineSection } from './outline.ts'
import { anchorTarget } from '../lib/anchorScroll.ts'

type ScrollMark = { anchor: string; y: number }

const EMPTY_MARKS: ScrollMark[] = []

/**
 * 把章节在滚动内容里的上沿偏移换算成轨道上的纵坐标。
 * 与原生滚动条滑块同一套比例：偏移 / 内容总高 * 视口高。
 */
export function layoutScrollMarks(
  sections: readonly OutlineSection[],
  tops: ReadonlyMap<string, number>,
  viewportHeight: number,
  scrollHeight: number,
): ScrollMark[] {
  if (scrollHeight <= viewportHeight + 2) return EMPTY_MARKS
  const marks: ScrollMark[] = []
  for (const section of sections) {
    const top = tops.get(section.anchor)
    if (top === undefined) continue
    const ratio = Math.min(1, Math.max(0, top / scrollHeight))
    marks.push({ anchor: section.anchor, y: Math.round(ratio * viewportHeight) })
  }
  return marks
}

function sameMarks(a: readonly ScrollMark[], b: readonly ScrollMark[]): boolean {
  if (a.length !== b.length) return false
  return a.every((mark, index) => {
    const next = b[index]
    return next !== undefined && mark.anchor === next.anchor && mark.y === next.y
  })
}

/**
 * 正文栏滚动轨道上的章节标记：复用目录的同一组 OutlineSection 和 [data-edit] 锚点，
 * 把章节按文档位置映射成一列贴着滚动条左侧的细刻度。只在正文栏滚动时显形，
 * 停手后与滚动条一起收回；指针移到刻度上时暂停收回，方便看清章节号与标题并点击跳转。
 * 窗口化正文通过 anchorTop 提供未挂载章节的偏移，其余字段回退到 DOM 锚点。
 */
export function DocScrollMarks({
  sections,
  current,
  onPick,
  anchorTop,
  jumpLabel = (title) => title,
}: {
  sections: readonly OutlineSection[]
  current?: string
  onPick: (anchor: string) => void
  anchorTop?: (anchor: string) => number | null
  jumpLabel?: (title: string) => string
}) {
  const railRef = useRef<HTMLDivElement>(null)
  const pickRef = useRef(onPick)
  pickRef.current = onPick
  const sectionsRef = useRef(sections)
  sectionsRef.current = sections
  const anchorTopRef = useRef(anchorTop)
  anchorTopRef.current = anchorTop
  const jumpLabelRef = useRef(jumpLabel)
  jumpLabelRef.current = jumpLabel
  const [marks, setMarks] = useState<ScrollMark[]>(EMPTY_MARKS)
  const anchorsKey = sections.map((section) => `${section.anchor}:${section.no ?? ''}`).join('|')

  useEffect(() => {
    const rail = railRef.current
    const column = rail?.closest<HTMLElement>('.ship-column')
    const scroller = column?.querySelector<HTMLElement>('.ship-scroll')
    if (!rail || !column || !scroller) {
      setMarks(EMPTY_MARKS)
      return
    }
    let hideTimer = 0
    let hoveringRail = false
    let hasMarks = false

    const hide = () => {
      window.clearTimeout(hideTimer)
      hideTimer = window.setTimeout(() => {
        if (hoveringRail) return
        rail.dataset.visible = 'false'
      }, SCROLL_IDLE_MS)
    }
    const show = () => {
      if (!hasMarks) return
      rail.dataset.visible = 'true'
      hide()
    }

    const measure = () => {
      const box = scroller.getBoundingClientRect()
      const columnBox = column.getBoundingClientRect()
      rail.style.setProperty('--rail-top', `${box.top - columnBox.top}px`)
      rail.style.setProperty('--rail-height', `${box.height}px`)
      const total = scroller.scrollHeight
      const viewport = scroller.clientHeight
      const list = sectionsRef.current
      if (total <= viewport + 2 || list.length === 0) {
        hasMarks = false
        rail.dataset.visible = 'false'
        setMarks((prev) => (prev.length === 0 ? prev : EMPTY_MARKS))
        return
      }
      const tops = new Map<string, number>()
      for (const section of list) {
        const virtualTop = anchorTopRef.current?.(section.anchor)
        if (typeof virtualTop === 'number') {
          tops.set(section.anchor, virtualTop)
          continue
        }
        const target = anchorTarget(scroller, section.anchor)
        if (!target) continue
        tops.set(section.anchor, target.getBoundingClientRect().top - box.top + scroller.scrollTop)
      }
      const next = layoutScrollMarks(list, tops, viewport, total)
      hasMarks = next.length > 0
      if (!hasMarks) rail.dataset.visible = 'false'
      setMarks((prev) => (sameMarks(prev, next) ? prev : next))
    }

    const onScroll = () => show()
    const onRailEnter = () => {
      if (rail.dataset.visible !== 'true') return
      hoveringRail = true
      window.clearTimeout(hideTimer)
    }
    const onRailLeave = () => {
      hoveringRail = false
      if (rail.dataset.visible === 'true') hide()
    }

    measure()
    const frame = requestAnimationFrame(measure)
    const resize = new ResizeObserver(measure)
    resize.observe(scroller)
    resize.observe(column)
    const content = scroller.querySelector<HTMLElement>('.body-edit')
    if (content) resize.observe(content)
    scroller.addEventListener('scroll', onScroll, { passive: true })
    rail.addEventListener('pointerenter', onRailEnter)
    rail.addEventListener('pointerleave', onRailLeave)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(hideTimer)
      resize.disconnect()
      scroller.removeEventListener('scroll', onScroll)
      rail.removeEventListener('pointerenter', onRailEnter)
      rail.removeEventListener('pointerleave', onRailLeave)
    }
  }, [anchorsKey])

  const byAnchor = new Map(sections.map((section) => [section.anchor, section]))
  return (
    <div ref={railRef} className="ship-outline-rail" data-visible="false">
      {marks.map((mark) => {
        const section = byAnchor.get(mark.anchor)
        if (!section) return null
        const active = current === section.anchor
        const label = section.no ? `${section.no} ${section.title}` : section.title
        return (
          <button
            key={mark.anchor}
            type="button"
            tabIndex={-1}
            className={cn('ship-outline-mark', active && 'is-current')}
            style={{ '--mark-y': `${mark.y}px` } as CSSProperties}
            aria-label={jumpLabelRef.current(label)}
            onClick={() => pickRef.current(mark.anchor)}
          >
            <span className="ship-outline-mark-label" aria-hidden="true">{label}</span>
            <span className="ship-outline-mark-tick" aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}
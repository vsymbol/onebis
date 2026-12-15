import { useEffect, useEffectEvent, type RefObject } from 'react'
import type { OutlineSection } from './outline.ts'

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 把编辑区滚到对应字段或章节；目录点击和检查跳转共用。 */
export function scrollToAnchor(root: HTMLElement | null, anchor: string): void {
  if (!root) return
  const hit = root.querySelector<HTMLElement>(`[data-edit="${CSS.escape(anchor)}"]`)
  const target = hit?.closest<HTMLElement>('.body-card') ?? hit
  target?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' })
}

function sectionForFocus(sections: readonly OutlineSection[], focus: string): string {
  if (!focus) return ''
  if (sections.some((section) => section.anchor === focus)) return focus
  const index = Number.parseInt(focus, 10)
  if (!Number.isInteger(index)) return ''
  const numeric = sections.filter((section) => /^\d+$/.test(section.anchor))
  return numeric.filter((section) => Number(section.anchor) <= index).at(-1)?.anchor ?? ''
}

/**
 * 编辑区滚动时高亮目录当前节：以滚动容器 25% 高度处的横线为准。
 * 聚焦或点击检查项时直接按锚点定位，不靠滚动位置碰运气。
 */
export function useDocOutlineSpy({
  sections,
  scrollRef,
  focus,
  onChange,
}: {
  sections: readonly OutlineSection[]
  scrollRef: RefObject<HTMLElement | null>
  focus?: string
  onChange: (anchor: string) => void
}): void {
  const emit = useEffectEvent((anchor: string) => onChange(anchor))
  const readAnchors = useEffectEvent(() => sections.map((section) => section.anchor))
  // 打字时 sections 是新的数组，但锚点没变；按锚点串订阅，滚动监听不因每次按键重挂、重测。
  const anchorsKey = sections.map((section) => section.anchor).join('|')

  useEffect(() => {
    if (!focus) return
    const anchor = sectionForFocus(sections, focus)
    if (anchor) emit(anchor)
  }, [focus, sections])

  useEffect(() => {
    const box = scrollRef.current
    if (!box || !anchorsKey) return
    const root: HTMLElement = box
    let frame = 0
    let last = ''
    const cache = new Map<string, HTMLElement>()
    function elementAt(anchor: string): HTMLElement | null {
      const cached = cache.get(anchor)
      if (cached?.isConnected) return cached
      const el = root.querySelector<HTMLElement>(`[data-edit="${CSS.escape(anchor)}"]`)
      if (el) cache.set(anchor, el)
      return el
    }
    function lastMounted(): string {
      const anchors = readAnchors()
      for (let i = anchors.length - 1; i >= 0; i -= 1) {
        if (elementAt(anchors[i])) return anchors[i]
      }
      return ''
    }
    function update() {
      frame = 0
      const band = root.getBoundingClientRect().top + root.clientHeight * 0.25
      let current = ''
      // 滚到底时直接认最后一节：末节往往短于 25% 判定线，按位置永远轮不到它。
      const atEnd = root.scrollHeight > root.clientHeight + 2 &&
        root.scrollTop + root.clientHeight >= root.scrollHeight - 2
      if (atEnd) {
        current = lastMounted()
      } else {
        // 章节按文档顺序排列，位置单调：越过判定线就收手，不逐节量完整篇。
        for (const anchor of readAnchors()) {
          const el = elementAt(anchor)
          if (!el) continue
          if (el.getBoundingClientRect().top > band) break
          current = anchor
        }
      }
      if (current === last) return
      last = current
      emit(current)
    }
    function onScroll() {
      if (frame) return
      frame = requestAnimationFrame(update)
    }
    update()
    root.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      root.removeEventListener('scroll', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [anchorsKey, scrollRef])
}

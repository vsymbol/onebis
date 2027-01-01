import { useCallback, useEffect, useEffectEvent, useRef, type RefObject } from 'react'
import { scrollToAnchor } from '../lib/anchorScroll.ts'
import type { OutlineSection } from './outline.ts'

function sectionForFocus(sections: readonly OutlineSection[], focus: string): string {
  if (!focus) return ''
  if (sections.some((section) => section.anchor === focus)) return focus
  // 字段组内的行（如 field.meta.tags）归到所在分组的高亮项。
  const group = sections.find((section) => focus.startsWith(`${section.anchor}.`))
  if (group) return group.anchor
  const index = Number.parseInt(focus, 10)
  if (!Number.isInteger(index)) return ''
  const numeric = sections.filter((section) => /^\d+$/.test(section.anchor))
  return numeric.filter((section) => Number(section.anchor) <= index).at(-1)?.anchor ?? ''
}

/**
 * 编辑区滚动时高亮目录当前节：以滚动容器 25% 高度处的横线为准。
 * 聚焦、点击目录或检查项时锁定目标锚点：程序滚动期间以及滚动落定后，直到用户再次主动滚动才交还给滚动监听，
 * 避免末节贴底时把刚点的「位置」改判成「发布记录」。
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
}): (anchor: string) => void {
  const activeRef = useRef('')
  const lockRef = useRef('')
  const emit = useEffectEvent((anchor: string) => {
    activeRef.current = anchor
    onChange(anchor)
  })
  const readAnchors = useEffectEvent(() => sections.map((section) => section.anchor))
  // 打字时 sections 是新的数组，但锚点没变；按锚点串订阅，滚动监听不因每次按键重挂、重测。
  const anchorsKey = sections.map((section) => section.anchor).join('|')

  useEffect(() => {
    if (!focus) return
    const anchor = sectionForFocus(sections, focus)
    if (!anchor) return
    lockRef.current = anchor
    emit(anchor)
  }, [focus, sections])

  useEffect(() => {
    const box = scrollRef.current
    if (!box || !anchorsKey) return
    const root: HTMLElement = box
    if (lockRef.current && !readAnchors().includes(lockRef.current)) lockRef.current = ''
    let frame = 0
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
      if (lockRef.current) return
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
      if (current === activeRef.current) return
      emit(current)
    }
    function onScroll() {
      if (frame) return
      frame = requestAnimationFrame(update)
    }
    // 用户主动滚动时解除锚点锁定，高亮交还给滚动位置。
    function unlock() {
      lockRef.current = ''
    }
    update()
    root.addEventListener('scroll', onScroll, { passive: true })
    root.addEventListener('wheel', unlock, { passive: true })
    root.addEventListener('touchstart', unlock, { passive: true })
    root.addEventListener('pointerdown', unlock, { passive: true })
    root.addEventListener('keydown', unlock)
    return () => {
      root.removeEventListener('scroll', onScroll)
      root.removeEventListener('wheel', unlock)
      root.removeEventListener('touchstart', unlock)
      root.removeEventListener('pointerdown', unlock)
      root.removeEventListener('keydown', unlock)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [anchorsKey, scrollRef])

  // 点击目录或滚动轨道：先锁定并高亮目标，再只滚编辑区自己的滚动容器。
  return useCallback((anchor: string) => {
    lockRef.current = anchor
    activeRef.current = anchor
    onChange(anchor)
    scrollToAnchor(scrollRef.current, anchor)
  }, [onChange, scrollRef])
}

/** 滚动条滑块与正文栏章节刻度共用的停手时长：滚轮/触控板停下后一并收回。 */
export const SCROLL_IDLE_MS = 1000

/**
 * 在文档捕获阶段监听所有滚动容器：滚动时给目标元素加 data-scrolling='true'，
 * 停手 SCROLL_IDLE_MS 后移除。全局细滚动条和正文栏轨道刻度都只认这一个状态，
 * 不再用 :hover / :focus-within 常驻显示。
 */
export function bindScrollActivity(doc: Document = document) {
  const timers = new Map<Element, number>()
  const release = (element: Element) => {
    timers.delete(element)
    element.removeAttribute('data-scrolling')
  }
  const onScroll = (event: Event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    target.setAttribute('data-scrolling', 'true')
    const timer = timers.get(target)
    if (timer !== undefined) window.clearTimeout(timer)
    timers.set(target, window.setTimeout(() => release(target), SCROLL_IDLE_MS))
  }
  doc.addEventListener('scroll', onScroll, { capture: true, passive: true })
  return () => {
    doc.removeEventListener('scroll', onScroll, { capture: true })
    for (const [element, timer] of timers) {
      window.clearTimeout(timer)
      element.removeAttribute('data-scrolling')
    }
    timers.clear()
  }
}
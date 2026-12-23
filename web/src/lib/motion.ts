/** 受阻反馈的轻推重播：同一个元素 150ms 内只推一次，避免连续点击抖动。 */
const lastNudge = new WeakMap<Element, number>()

export function nudgeElement(el: Element | null | undefined, className = 'is-blocked', throttleMs = 150) {
  if (!(el instanceof HTMLElement)) return
  const now = Date.now()
  if (now - (lastNudge.get(el) ?? 0) < throttleMs) return
  lastNudge.set(el, now)
  el.classList.remove(className)
  // 只为重启一次性关键帧动画读一次布局；离散的“被拦下”事件里可以接受。
  void el.offsetWidth
  el.classList.add(className)
}

/** 全站唯一的减弱动态判断，脚本里的降级分支都走这里。 */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 读主题层的时间 token（--duration-*），样式与 WAAPI / 定时器共用同一个值；无样式环境退回 fallback。 */
export function cssTimeMs(name: string, fallback: number): number {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return fallback
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const value = raw.endsWith('ms') ? Number.parseFloat(raw) : raw.endsWith('s') ? Number.parseFloat(raw) * 1000 : Number.NaN
  return Number.isFinite(value) && value > 0 ? value : fallback
}

/** 读主题层的缓动 token（--ease-*），供 WAAPI 使用，避免在脚本里另抄一份曲线。 */
export function cssEasing(name: string, fallback: string): string {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return fallback
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return raw || fallback
}

/** 页面锚点跳转：只滚指定的滚动容器，不联动 overflow 裁切的外层。 */
import { prefersReducedMotion } from './motion.ts'

/** 容器里锚点对应的字段节点。 */
function anchorHit(root: HTMLElement, anchor: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-edit="${CSS.escape(anchor)}"]`)
}

/** 锚点所在的整张卡片：正文块卡或发布信息白卡。 */
export function anchorCard(node: HTMLElement): HTMLElement {
  return node.closest<HTMLElement>('.body-card, .publish-info') ?? node
}

/** 锚点在编辑区对应的整张卡片或字段节点；目录跳转与滚动轨道都只认这一处映射。 */
export function anchorTarget(root: HTMLElement, anchor: string): HTMLElement | null {
  const hit = anchorHit(root, anchor)
  return hit ? anchorCard(hit) : null
}

/**
 * 把容器里的节点顶到滚动区上沿，偏移沿用容器的 scroll-padding-top。
 * 只滚 root 自己：scrollIntoView 会连同 overflow: hidden 的祖先一起滚动，把整列顶栏和底边推离原位。
 */
export function scrollTargetToStart(
  root: HTMLElement,
  target: HTMLElement,
  behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth',
): void {
  const pad = Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 0
  const top = root.scrollTop + target.getBoundingClientRect().top - root.getBoundingClientRect().top - pad
  root.scrollTo({ top, behavior })
}

/** 把容器滚到锚点对应的卡片或字段；找不到目标时返回 false。 */
export function scrollToAnchor(
  root: HTMLElement | null,
  anchor: string,
  behavior?: ScrollBehavior,
): boolean {
  if (!root) return false
  const target = anchorTarget(root, anchor)
  if (!target) return false
  scrollTargetToStart(root, target, behavior)
  return true
}

import type { Locator } from '@playwright/test'

/**
 * 等元素当前的 Web Animation 真正结束再继续。
 * CSS 动画收尾时 Playwright 的稳定性判断可能先通过，点下去会触发自动滚动或落偏；
 * 需要终态的交互统一用这个条件等待，不再靠固定毫秒数碰运气。
 */
export async function settleAnimations(target: Locator): Promise<void> {
  await target.evaluate((node) =>
    Promise.all(node.getAnimations().map((animation) => animation.finished.catch(() => {}))),
  )
}
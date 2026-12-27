import type { Locator, Page } from '@playwright/test'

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

/** 等字体就绪并跨过两帧，让布局和 React 提交落定。 */
export async function settleLayout(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  })
}

/** 等元素几何连续两帧不变：虚拟列表测量、拖拽落位后不再读一次过期坐标。 */
export async function settleBox(target: Locator): Promise<void> {
  await target.evaluate((node) => new Promise<void>((resolve) => {
    let last = ''
    let stable = 0
    let frames = 0
    const tick = () => {
      const rect = node.getBoundingClientRect()
      const key = `${rect.x},${rect.y},${rect.width},${rect.height}`
      if (key === last) stable += 1
      else {
        last = key
        stable = 0
      }
      frames += 1
      if (stable >= 2 || frames >= 120) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }))
}

/** 等滚动容器停下：连续 5 帧 scrollTop 不变，最多等 2 秒。 */
export async function settleScroll(page: Page, selector: string): Promise<void> {
  await page.locator(selector).first().evaluate((node) => new Promise<void>((resolve) => {
    let last = node.scrollTop
    let stable = 0
    const started = performance.now()
    const tick = () => {
      if (node.scrollTop === last) stable += 1
      else {
        last = node.scrollTop
        stable = 0
      }
      if (stable >= 5 || performance.now() - started > 2000) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }))
}
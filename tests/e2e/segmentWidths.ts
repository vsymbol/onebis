import { expect, type Locator } from '@playwright/test'

/** 同一分段轨道内的每段必须等宽，允许 1 像素取整误差。 */
export async function expectEqualSegmentWidths(segments: Locator): Promise<void> {
  const widths = await segments.evaluateAll((items) =>
    items.map((item) => Math.round(item.getBoundingClientRect().width)),
  )
  expect(widths.length).toBeGreaterThan(0)
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
}

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { settleLaunch } from './motion.ts'

const pages = [
  { path: '/', heading: '今日' },
  { path: '/wechat', heading: '公众号' },
  { path: '/xiaohongshu', heading: '小红书' },
  { path: '/x', heading: 'X' },
  { path: '/zhihu', heading: '知乎' },
  { path: '/sspai', heading: '少数派' },
  { path: '/v2ex', heading: 'V2EX' },
  { path: '/juejin', heading: '掘金' },
  { path: '/appinn', heading: '小众软件' },
  { path: '/jike', heading: '即刻' },
  { path: '/douyin', heading: '抖音' },
  { path: '/wechat-pic', heading: '公众号贴图' },
  { path: '/wechat-channels', heading: '视频号' },
  { path: '/llm', heading: '模型' },
  { path: '/mcp', heading: 'MCP 服务与接入' },
  { path: '/skills', heading: '技能' },
  { path: '/settings', heading: '设置' },
  { path: '/__ui', heading: '界面组件' },
] as const

for (const colorScheme of ['light', 'dark'] as const) {
  for (const item of pages) {
    test(`${item.heading}的${colorScheme === 'dark' ? '暗色' : '亮色'}外观没有严重的可访问性问题`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(item.path, { waitUntil: 'domcontentloaded' })
      await settleLaunch(page)
      if (item.path === '/') await expect(page.locator('.home-platform-split').first()).toBeVisible()
      if (
        ['/wechat', '/xiaohongshu', '/wechat-pic', '/x', '/zhihu', '/sspai', '/v2ex', '/juejin', '/appinn', '/jike', '/douyin', '/wechat-channels'].includes(
          item.path,
        )
      ) {
        await expect(page.locator('.desk-col > header h1')).toHaveCount(0)
        await expect(page.locator('.desk-sidebar-link__label').getByText(item.heading, { exact: true }).first()).toHaveText(item.heading)
        // 列表先返回，第一篇稿件随后在过渡中自动打开。等编辑器挂载后再操作抽屉，避免外壳切换时重置开合状态。
        await expect(page.locator('.pane-list .seg')).toHaveCount(1)
        await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)
        // 1280 视口下稿单常驻网格；只有更窄的抽屉档才需要点开稿件列表。
        await expect(page.locator('.pane-list')).toBeVisible()
        const listToggle = page.getByRole('button', { name: '稿件列表' })
        if (await listToggle.isVisible()) {
          if ((await listToggle.getAttribute('aria-expanded')) !== 'true') await listToggle.click()
        }
        const nav = page.getByRole('navigation', { name: `${item.heading}平台导航` })
        await expect(nav).toBeVisible()
        await expect.poll(async () => (await nav.boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(0)
      } else {
        await expect(page.getByRole('heading', { name: item.heading, exact: true }).first()).toBeVisible()
      }
      const results = await new AxeBuilder({ page }).analyze()
      const bad = results.violations.filter((row) => row.impact === 'serious' || row.impact === 'critical')
      expect(bad.map((row) => ({ id: row.id, impact: row.impact, nodes: row.nodes.slice(0, 3).map((node) => node.target) }))).toEqual([])
    })
  }
}

test('强制颜色模式下键盘焦点仍显示系统色外环', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await settleLaunch(page)
  const target = page.locator('.desk-sidebar-toggle')
  await expect(target).toBeVisible()
  for (let i = 0; i < 8; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) break
    await page.keyboard.press('Tab')
  }
  const focus = await target.evaluate((el) => {
    const style = getComputedStyle(el)
    return {
      active: el === document.activeElement,
      visible: el.matches(':focus-visible'),
      style: style.outlineStyle,
      width: style.outlineWidth,
      color: style.outlineColor,
    }
  })
  expect(focus).toEqual({ active: true, visible: true, style: 'solid', width: '2px', color: expect.not.stringMatching(/rgba\(0, 0, 0, 0\)/) })
})

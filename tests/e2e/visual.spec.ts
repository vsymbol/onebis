import { rmSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { RUNTIME_FAKE_USAGE } from '../../local-llm/paths.mjs'
import { resetE2eContent } from './contentRootPath.ts'
import { assumeNormalTransparency } from './media.ts'
import { e2eOrigin } from './origin.ts'

// 视觉基线按默认动效偏好比对；功能类用例默认走减弱动态，避免动画干扰取样。
test.use({ reducedMotion: 'no-preference' })

test.beforeAll(() => {
  resetE2eContent()
  rmSync(RUNTIME_FAKE_USAGE, { force: true })
})

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-04T12:00:00+08:00') })
  await assumeNormalTransparency(page)
  // 截图比较初始界面；滚动恢复状态若从上一次宽度或前序用例带入，会把编辑区和预览滚到不同位置。
  await page.addInitScript(() => {
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith('studio:scroll:')) sessionStorage.removeItem(key)
      }
    } catch {
      // 不透明来源没有 sessionStorage；这些页面本来就从顶部开始。
    }
  })
})

const pages = [
  { name: 'today', path: '/', heading: '今日' },
  { name: 'wechat', path: '/wechat', heading: '公众号' },
  { name: 'xiaohongshu', path: '/xiaohongshu', heading: '小红书' },
  { name: 'x', path: '/x', heading: 'X' },
  { name: 'zhihu', path: '/zhihu', heading: '知乎' },
  { name: 'sspai', path: '/sspai', heading: '少数派' },
  { name: 'v2ex', path: '/v2ex', heading: 'V2EX' },
  { name: 'juejin', path: '/juejin', heading: '掘金' },
  { name: 'appinn', path: '/appinn', heading: '小众软件' },
  { name: 'jike', path: '/jike', heading: '即刻' },
  { name: 'douyin', path: '/douyin', heading: '抖音' },
  { name: 'wechat-pic', path: '/wechat-pic', heading: '公众号贴图' },
  { name: 'wechat-channels', path: '/wechat-channels', heading: '视频号' },
  { name: 'llm', path: '/llm', heading: '模型' },
  { name: 'mcp', path: '/mcp', heading: 'MCP 服务与接入' },
  { name: 'skills', path: '/skills', heading: '技能' },
  { name: 'ui', path: '/__ui', heading: '界面组件' },
] as const

const shots = [1100, 1280, 1440] as const
const overflowWidths = [1100, 1280, 1440, 1920] as const
const deskPages = ['wechat', 'xiaohongshu', 'wechat-pic', 'x', 'zhihu', 'sspai', 'v2ex', 'juejin', 'appinn', 'jike', 'douyin', 'wechat-channels'] as const

async function textOverflow(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector('.pane-doc') ?? document.querySelector('.desk-col') ?? document.body
    const bad: string[] = []
    for (const node of Array.from(root.querySelectorAll('p, h1, h2, h3, h4, label, button, a, li, span'))) {
      if (!(node instanceof HTMLElement)) continue
      const style = getComputedStyle(node)
      if (style.overflowX === 'hidden' || style.textOverflow === 'ellipsis' || style.display === 'none') continue
      if (node.clientWidth === 0 || node.childElementCount > 3) continue
      if (node.scrollWidth > node.clientWidth + 1) {
        const text = node.innerText.replace(/\s+/g, ' ').trim().slice(0, 48)
        if (text) bad.push(text)
      }
    }
    return bad
  })
}

for (const item of pages) {
  test(`${item.heading}在三种宽度下没有横向溢出`, async ({ page }) => {
    if (item.name === 'llm') {
      const snapshot = await (await page.request.get('/api/llm')).json()
      for (const remote of snapshot.endpoint.remotes) {
        const removed = await page.request.delete(`/api/llm/remotes/${remote.id}`, {
          headers: { origin: e2eOrigin() },
        })
        expect(removed.ok(), await removed.text()).toBe(true)
      }
      const selected = await page.request.post('/api/llm/endpoint', {
        data: { source: 'plugin', pluginId: 'qwen3-8b-mlx-8bit' },
        headers: { origin: e2eOrigin() },
      })
      expect(selected.ok(), await selected.text()).toBe(true)
    }
    if (item.name === 'mcp') {
      // 全量 e2e 会通过 run-e2e 换一个空闲 MCP 端口；截图固定显示默认端口，避免基线随随机端口变化。
      const mcpPort = 8803
      await page.route((url) => url.pathname === '/api/mcp', async (route) => {
        if (route.request().method() !== 'GET') return route.continue()
        const response = await route.fetch()
        const state = await response.json() as Record<string, unknown>
        await route.fulfill({
          response,
          json: {
            ...state,
            state: 'ready',
            error: '',
            pid: 12345,
            endpoint: `http://127.0.0.1:${mcpPort}/mcp`,
            latencyMs: 42,
            health: {
              server: 'onebis',
              pid: 12345,
              version: '0.1.0',
              protocolVersions: ['2026-07-28', '2025-11-25'],
              contentRoot: '/tmp/onebis-e2e-content',
              contentRootExists: true,
              writable: true,
              channelCount: 16,
              port: mcpPort,
              startedAt: '2026-11-20T09:30:00.000Z',
              warnings: [],
              node: 'v22.22.2',
              clients: [],
            },
          },
        })
      })
    }
    for (const width of overflowWidths) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(item.path, { waitUntil: 'domcontentloaded' })
      if ((deskPages as readonly string[]).includes(item.name)) {
        await expect(page.locator('.desk-col > header h1')).toHaveCount(0)
        await expect(page.locator('.desk-sidebar-link__label').getByText(item.heading, { exact: true }).first()).toHaveText(item.heading)
      } else {
        await expect(page.getByRole('heading', { name: item.heading, exact: true }).first()).toBeVisible()
      }
      if (item.name === 'mcp') {
        await expect(page.locator('.mcp-cockpit-meta')).toContainText('正常运行')
        await expect(page.getByText('list_skills', { exact: true }).first()).toBeVisible()
      }
      const bad = await textOverflow(page)
      expect(bad, `${item.path} @ ${width}`).toEqual([])
      if ((shots as readonly number[]).includes(width)) {
        const activity = page.locator('.doc-trail').first()
        if ((deskPages as readonly string[]).includes(item.name)) {
          const shipScroll = page.locator('.pane-doc .ship-scroll').first()
          if (item.name === 'wechat-pic' || item.name === 'wechat-channels') {
            // 示例库里这两条线没有稿件，中栏按无稿件留空，不渲染编辑滚动区。
            await expect(shipScroll).toHaveCount(0)
          } else {
            await expect(shipScroll).toBeVisible()
            await shipScroll.evaluate((el) => {
              el.scrollTop = 0
              el.dispatchEvent(new Event('scroll', { bubbles: true }))
            })
          }
        }
        // 操作记录只比较首条的位置；本会话新增的保存记录不改变截图高度。
        await page.addStyleTag({ content: '.activity-item ~ .activity-item { display: none; } .activity-log > button { display: none; }' })
        if (item.name === 'mcp') {
          // 端口、延迟、探测时间会变；遮住文字但高度仍可能随换行变化，截图前固定这些动态行的高度。
          await page.addStyleTag({
            content: '.mcp-cockpit-meta { flex-wrap: nowrap; overflow: hidden; } .mcp-cockpit-sub, .mcp-kpi:first-child .mcp-kpi-foot, .mcp-kpi:nth-child(2) .mcp-kpi-foot, .mcp-last-probe { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
          })
        }
        await expect(page).toHaveScreenshot(`${item.name}-${width}.png`, {
          animations: 'disabled',
          caret: 'hide',
          // 用量与操作记录会随本会话的生成和保存次数变化。
          mask: [
            ...(item.name === 'llm' ? [page.locator('.llm-usage-card')] : []),
            ...(item.name === 'skills' ? [page.locator('.skills-block__head > .skills-block__sub')] : []),
            ...(item.name === 'mcp'
              ? [
                  page.locator('.mcp-topbar-lead .mcp-tag'),
                  page.locator('.mcp-cockpit-sub'),
                  page.locator('.mcp-kpi:first-child .mcp-kpi-foot'),
                  page.locator('.mcp-flow .mcp-card-head .mcp-tag'),
                  page.locator('.mcp-flow span.truncate.font-mono'),
                  page.locator('.mcp-kpi:nth-child(2)'),
                  page.locator('.mcp-hub-pid'),
                  page.locator('.mcp-hub .mcp-status-dot'),
                  page.locator('.mcp-last-probe'),
                  page.locator('.mcp-pulse'),
                ]
              : []),
            activity,
          ],
        })
      }
    }
  })
}

test('新增外部接口对话框在桌面和手机上完整可用', async ({ page }) => {
  await page.goto('/llm', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '添加外部接口', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '添加外部接口' })
  await expect(dialog).toBeVisible()
  for (const width of shots) {
    await page.setViewportSize({ width, height: 900 })
    const save = dialog.getByRole('button', { name: '保存并使用' })
    await expect(save).toBeVisible()
    expect(await dialog.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    if (width === 1440) {
      await expect(page).toHaveScreenshot('llm-remote-dialog-1440.png', {
        animations: 'disabled',
        caret: 'hide',
      })
    }
  }
})

const PLATFORM_PAGES = {
  '/wechat': { aria: '公众号平台导航', heading: '公众号' },
  '/xiaohongshu': { aria: '小红书平台导航', heading: '小红书' },
  '/x': { aria: 'X平台导航', heading: 'X' },
  '/douyin': { aria: '抖音平台导航', heading: '抖音' },
} as const

test('平台标题移除后空间交给中栏主体', async ({ page }) => {
  for (const [path, item] of Object.entries(PLATFORM_PAGES)) {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(path, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('a[data-doc-link][aria-current="page"]').first()).toHaveCount(1)
    const listToggle = page.getByRole('button', { name: '稿件列表', exact: true })
    if (await listToggle.isVisible() && (await listToggle.getAttribute('aria-expanded')) !== 'true') {
      await listToggle.click()
      await expect(listToggle).toHaveAttribute('aria-expanded', 'true')
    }
    const header = page.locator('.desk-col > header').first()
    const doc = page.locator('.pane-doc').first()
    await expect(header.locator('h1')).toHaveCount(0)
    await expect(doc).toBeVisible()
    await expect(page.locator('.desk-sidebar-link__label').getByText(item.heading, { exact: true }).first()).toHaveText(item.heading)
    await expect(page.getByRole('navigation', { name: item.aria })).toBeVisible()
    const scroll = doc.locator('.ship-scroll').first()
    const mainH = await page.locator('.desk-main').first().evaluate((el) => el.clientHeight)
    await expect.poll(async () => (await doc.boundingBox())?.height ?? 0).toBeCloseTo(mainH, 0)
    const head = doc.locator('.ship-head').first()
    if ((await scroll.count()) > 0 && (await head.count()) > 0) {
      const headBox = await head.boundingBox()
      const docBox = await doc.boundingBox()
      const scrollBox = await scroll.boundingBox()
      const status = doc.locator('.ship-statusbar').first()
      const statusBox = (await status.count()) > 0 ? await status.boundingBox() : null
      expect(headBox).not.toBeNull()
      expect(docBox).not.toBeNull()
      expect(scrollBox).not.toBeNull()
      expect(Math.abs(headBox!.y - docBox!.y)).toBeLessThanOrEqual(1)
      expect(Math.abs(scrollBox!.y - (headBox!.y + headBox!.height))).toBeLessThanOrEqual(1)
      if (statusBox) {
        expect(Math.abs(scrollBox!.y + scrollBox!.height - statusBox.y)).toBeLessThanOrEqual(1)
        expect(Math.abs(statusBox.y + statusBox.height - (docBox!.y + docBox!.height))).toBeLessThanOrEqual(1)
      } else {
        expect(Math.abs(scrollBox!.y + scrollBox!.height - (docBox!.y + docBox!.height))).toBeLessThanOrEqual(1)
      }
    }
  }
})

for (const item of [
  { name: 'today', path: '/', heading: '今日' },
  { name: 'wechat', path: '/wechat', heading: '公众号' },
] as const) {
  test(`${item.heading}在三种宽度下的深色外观`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    for (const width of shots) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(item.path, { waitUntil: 'domcontentloaded' })
      if (item.name === 'wechat') {
        await expect(page.locator('.desk-sidebar-link__label').getByText(item.heading, { exact: true }).first()).toHaveText(item.heading)
        const phone = page.locator('.device-screen').first()
        if ((await phone.count()) > 0) {
          await expect(phone).toHaveCSS('color-scheme', 'light')
          await expect(phone).toHaveCSS('--color-surface', /^oklch\(99\.7% 0?\.001 85\)$/)
          const docBg = await page.locator('.pane-doc').first().evaluate((el) => getComputedStyle(el).backgroundColor)
          await expect(phone).not.toHaveCSS('background-color', docBg)
        }
      } else {
        await expect(page.getByRole('heading', { name: item.heading, exact: true }).first()).toBeVisible()
      }
      if (item.name === 'wechat') {
        const shipScroll = page.locator('.pane-doc .ship-scroll').first()
        await expect(page.locator('.ship-title').first()).toBeVisible()
        await shipScroll.evaluate((el) => {
          el.scrollTop = 0
          el.dispatchEvent(new Event('scroll', { bubbles: true }))
        })
      }
      await expect(page).toHaveScreenshot(`${item.name}-dark-${width}.png`, {
        animations: 'disabled',
        caret: 'hide',
        mask: [page.locator('.doc-trail').first()],
      })
    }
  })
}

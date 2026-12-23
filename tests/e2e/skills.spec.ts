import { expect, test } from '@playwright/test'
import { deskStorageState } from './deskAuth.ts'
import { expectEqualSegmentWidths } from './segmentWidths.ts'

test('侧栏 AI 能力以无标题分组直接列出模型、技能与 MCP，技能行显示生效计数', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const nav = page.getByRole('navigation', { name: '导航' })
  const group = nav.locator('.ai-nav-group')
  await expect(group).toHaveAttribute('aria-label', 'AI 能力')
  // AI 能力与底部工具固定在侧栏底栏里，不再另画分组顶边线。
  const dock = nav.locator('.desk-side-dock')
  await expect(dock.locator('.ai-nav-group')).toHaveCount(1)
  await expect(dock.getByRole('link', { name: '设置' })).toBeVisible()
  await expect(group).toHaveCSS('border-top-width', '0px')
  await expect(group).toHaveCSS('margin-top', '0px')
  await expect(group.getByText('AI 能力', { exact: true })).toHaveCount(0)
  await expect(group.getByRole('link', { name: /^模型/ })).toBeVisible()
  const skills = group.getByRole('link', { name: /^技能/ })
  await expect(skills).toBeVisible()
  await expect(skills.locator('.skill-chip-stat')).toContainText('1/1')
  await expect(group.getByRole('link', { name: 'MCP', exact: true })).toBeVisible()

  await skills.click()
  await expect(page).toHaveURL(/\/skills$/)
  await expect(page.getByRole('heading', { name: '技能', exact: true })).toBeVisible()
  await expect(skills).toHaveAttribute('aria-current', 'page')
})

test('技能检视台展示态势盘点、产线覆盖、行内开关与外部代理软链接入', async ({ page }) => {
  await page.goto('/skills', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '技能', exact: true })).toBeVisible()

  const inventory = page.locator('.skills-inventory')
  await expect(inventory).toContainText('1/ 1 项技能校验全部通过')
  await expect(inventory).toContainText('已覆盖 1 / 16 个平台')

  const row = page.locator('.skills-item').filter({ hasText: 'wechat-article-demo' })
  await expect(page.locator('.capability-filters button')).toHaveCount(4)
  await expectEqualSegmentWidths(page.locator('.capability-filters button'))

  // 左栏四段落在同一条左缘和同一条右缘上：标题、分段、搜索和卡片。
  const edges = await page.evaluate(() => {
    const edgesOf = (selector: string) => {
      const { left, right } = document.querySelector(selector)!.getBoundingClientRect()
      return [Math.round(left), Math.round(right)]
    }
    return {
      titleLeft: Math.round(document.querySelector('.skills-rail__head :is(h1, h2)')!.getBoundingClientRect().left),
      track: edgesOf('.capability-filters'),
      search: edgesOf('.capability-filter-input'),
      card: edgesOf('.skills-item'),
    }
  })
  expect(edges.track).toEqual(edges.search)
  expect(edges.card).toEqual(edges.search)
  expect(edges.titleLeft).toBe(edges.search[0])

  await page.getByRole('searchbox', { name: '搜索技能' }).fill('不存在的技能')
  await expect(page.locator('.capability-filter-empty')).toContainText('未找到符合条件的技能')
  await page.getByRole('button', { name: '清除筛选', exact: true }).click()
  await expect(page.locator('.skills-list .skills-item')).toHaveCount(1)
  await page.getByRole('button', { name: /^停用 0$/ }).click()
  await expect(page.locator('.skills-list .skills-item')).toHaveCount(0)
  await expect(page.locator('.skills-doc .skills-hero__title')).toHaveText('wechat-article-demo')
  await page.getByRole('button', { name: /^全部 1$/ }).click()
  await expect(row).toBeVisible()
  await expect(row).toContainText('v1.0.1')
  await expect(row).toContainText('wechat/**')
  await expect(row).toContainText('本刊声音')

  const doc = page.locator('.skills-doc')
  await expect(doc.getByRole('heading', { name: 'wechat-article-demo', exact: true })).toBeVisible()
  await expect(doc.getByText('4 / 4 项全部通过')).toBeVisible()
  await expect(doc.locator('.skills-line-chip.is-hit')).toContainText('公众号')

  const cursorCard = doc.locator('.skills-agent-card').filter({ hasText: 'Cursor' })
  await expect(cursorCard).toContainText('未接入')
  await cursorCard.getByRole('button', { name: '接入', exact: true }).click()
  await expect(cursorCard).toContainText('已接入')
  await expect(row).toContainText('已接入 1 个代理')
  await cursorCard.getByRole('button', { name: '解除接入' }).click()
  await expect(cursorCard).toContainText('未接入')

  const toggle = row.getByRole('switch', { name: '启用或停用 wechat-article-demo' })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(inventory).toContainText('已覆盖 0 / 16 个平台')
  await expect(doc.getByText('这个技能已在本机停用')).toBeVisible()

  await doc.getByRole('button', { name: '启用技能' }).click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(inventory).toContainText('已覆盖 1 / 16 个平台')
})

test('技能页在 390px 手机上保留完整筛选栏，详情从左栏下方开始并独立滚动', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/skills', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '技能', exact: true })).toBeVisible()

  const rail = page.locator('.capability-rail')
  const doc = page.locator('.skills-doc')
  const railBox = await rail.boundingBox()
  const docBox = await doc.boundingBox()
  expect(railBox).not.toBeNull()
  expect(docBox).not.toBeNull()
  expect(railBox!.width).toBeGreaterThan(300)
  expect(docBox!.y).toBeGreaterThanOrEqual(railBox!.y + railBox!.height - 1)
  await expect(page.getByRole('searchbox', { name: '搜索技能' })).toBeVisible()
  await expect(page.locator('.capability-filters button').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)

  const scroll = page.locator('.skills-doc-scroll')
  await expect(scroll).toBeVisible()
  const before = await scroll.evaluate((el) => el.scrollTop)
  await scroll.evaluate((el) => { el.scrollTop = 320 })
  const after = await scroll.evaluate((el) => el.scrollTop)
  expect(after).toBeGreaterThan(before)
})

test('空技能目录仍显示筛选和搜索，搜索后可以清除条件', async ({ page }) => {
  await page.route('**/api/skills', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    data.skills = []
    data.coveredLines = []
    await route.fulfill({ response, json: data })
  })
  await page.goto('/skills', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.capability-filter-empty')).toContainText('技能目录为空')
  await expect(page.locator('.skills-doc-empty')).toBeVisible()

  const search = page.getByRole('searchbox', { name: '搜索技能' })
  await search.fill('wechat')
  await expect(page.locator('.capability-filter-empty')).toContainText('技能目录为空')
  await page.getByRole('button', { name: '清除筛选', exact: true }).click()
  await expect(search).toHaveValue('')
  await expect(page.locator('.capability-filter-empty')).toContainText('技能目录为空')
})

test('检视台页签切换查看 SKILL.md 正文、文件清单与版本历史', async ({ page }) => {
  await page.goto('/skills', { waitUntil: 'domcontentloaded' })
  const doc = page.locator('.skills-doc')

  await doc.getByRole('tab', { name: 'SKILL.md 正文' }).click()
  await expect(doc.locator('.skills-md').getByRole('heading', { name: '写稿' })).toBeVisible()

  await doc.getByRole('tab', { name: /^文件 / }).click()
  await expect(doc.locator('.skills-file-list').getByText('references/guide.md', { exact: true })).toBeVisible()
  await expect(doc.locator('.skills-file-preview__head')).toContainText('references/guide.md')
  await doc.locator('.skills-file-btn').filter({ hasText: 'assets/brief-template.md' }).click()
  await expect(doc.locator('.skills-file-preview__head')).toContainText('assets/brief-template.md')
  await expect(doc.locator('.skills-file-preview__body')).toBeVisible()

  await doc.getByRole('tab', { name: '版本历史' }).click()
  await expect(doc.locator('.skills-changelog').getByText('v1.0.1', { exact: true })).toBeVisible()
  await expect(doc.locator('.skills-changelog').getByText('2026-12-11', { exact: true })).toBeVisible()
})

test('技能页在 1100 至 1920 四种宽度下无横向文字溢出，且英文界面词条完整', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 }, storageState: deskStorageState() })
  const page = await context.newPage()
  try {
    for (const width of [1100, 1280, 1440, 1920] as const) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/skills', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: 'Skills', exact: true })).toBeVisible()
      await expect(page.getByText('Covers 1 of 16 platforms')).toBeVisible()
      await expect(page.getByText('All 4 checks passed')).toBeVisible()

      const overflow = await page.evaluate(() => {
        const root = document.querySelector('.skills-desk') ?? document.body
        const bad: string[] = []
        for (const node of Array.from(root.querySelectorAll('p, h1, h2, h3, label, button, a, li, span, code'))) {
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
      expect(overflow, `skills @ ${width}`).toEqual([])
    }
  } finally {
    await context.close()
  }
})

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { e2eContentRoot } from './contentRootPath.ts'

async function revealList(page: Page) {
  const toggle = page.locator('.pane-list-toggle')
  const list = page.locator('#desk-list')
  await expect.poll(async () => {
    if (await toggle.isVisible()) return 'toggle'
    return await list.isVisible() ? 'list' : 'pending'
  }).not.toBe('pending')
  if (await toggle.isVisible()) {
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  }
  await expect(list).toBeVisible()
  await expect.poll(() => list.evaluate((element: HTMLElement) => getComputedStyle(element).transform)).toBe('none')
}

test('公众号平台资料能打开、深链并返回', async ({ page }) => {
  await page.goto('/wechat', { waitUntil: 'domcontentloaded' })
  await expect(page).toHaveURL(/\/wechat\/articles\//)
  await revealList(page)
  await page.getByRole('button', { name: '平台资料' }).click()
  const panel = page.getByRole('region', { name: '公众号平台资料' })
  await expect(panel.getByRole('heading', { name: '写什么' })).toBeVisible()
  await expect(panel.getByRole('heading', { name: '写成什么样' })).toBeVisible()
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '定位', exact: true })).toBeVisible()
  await expect(page.locator('.pane-stage')).toBeVisible()
  await panel.getByRole('button', { name: '成稿标准' }).click()
  await expect(page).toHaveURL(/[?&]kit=standards/)
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '成稿标准', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page).not.toHaveURL(/[?&]kit=/)

  await page.goto('/wechat?kit=standards', { waitUntil: 'domcontentloaded' })
  await expect(page).toHaveURL(/\/wechat\/articles\/[^?]+\?kit=standards/)
  await revealList(page)
  await expect(panel.getByRole('button', { name: '成稿标准' })).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '成稿标准', exact: true })).toBeVisible()
  await expect(page.locator('.pane-stage')).toBeVisible()
})

test('模板栏只作参考，展示结构步骤和案例', async ({ page }) => {
  await page.goto('/wechat?kit=templates', { waitUntil: 'domcontentloaded' })
  await revealList(page)
  const stage = page.locator('.kit-stage')
  await expect(page.locator('.pane-stage')).toContainText('这套模板包含的结构步骤')
  await expect(stage.getByRole('heading', { name: '参考案例' })).toBeVisible()
  await expect(stage.locator('.kit-case').first()).toBeVisible()
  await expect(stage.getByRole('button', { name: /套用/ })).toHaveCount(0)
})

test('公众号贴图左栏没有多余入口，窄列表不横向滚动', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('studio-list-width', '200')
  })
  await page.goto('/wechat-pic?kit=1', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-stage')).toBeVisible()
  await revealList(page)
  const nav = page.getByRole('navigation', { name: '公众号贴图平台导航' })
  await expect(nav.getByRole('link')).toHaveCount(0)
  const scroll = page.locator('.channel-kit-scroll')
  await expect(scroll).toBeVisible()
  const overflow = await scroll.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})

test('知乎使用同一套平台资料', async ({ page }) => {
  await page.goto('/zhihu?kit=1', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-stage')).toBeVisible()
  await revealList(page)
  const panel = page.getByRole('region', { name: '知乎平台资料' })
  for (const name of ['定位', '模板', '成稿标准']) {
    await expect(panel.getByRole('button', { name })).toBeVisible()
  }
  await expect(page.locator('.pane-stage .kit-title-card')).not.toBeEmpty()
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '基础设置' })).toHaveCount(0)
  await panel.getByRole('button', { name: '模板' }).click()
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '参考案例' })).toBeVisible()
  await expect(page.locator('.kit-stage .kit-case').first()).toBeVisible()
})

test('有账号身份和平台定位正文时，先显示基础设置，再显示平台内容', async ({ page }) => {
  const dir = path.join(e2eContentRoot(), 'platforms', 'x')
  const file = path.join(dir, 'positioning.md')
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, '面向关注效率的读者，提供可以直接采用的判断和表达。\n')
  try {
    await page.goto('/x?kit=account', { waitUntil: 'domcontentloaded' })
    const stage = page.locator('.kit-stage')
    await expect(stage.getByRole('heading', { name: '基础设置', exact: true })).toBeVisible()
    await expect(stage.getByText('预览测试账号').first()).toBeVisible()
    await expect(stage.locator('h3.kit-read-heading', { hasText: /^X$/ })).toBeVisible()
    await expect(stage.getByText('面向关注效率的读者')).toBeVisible()
  } finally {
    rmSync(file, { force: true })
  }
})

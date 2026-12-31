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
  for (const name of ['平台定位', '平台规则', '稿件模板']) {
    await expect(panel.getByRole('button', { name })).toBeVisible()
  }
  await expect(panel.getByRole('button', { name: '成稿标准' })).toHaveCount(0)
  await expect(panel).not.toContainText('写稿前对照')
  const labels = await panel.locator('.channel-kit-name').allTextContents()
  expect(labels).toEqual(['平台定位', '平台规则', '稿件模板'])
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '平台定位', exact: true })).toBeVisible()
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '平台自述' })).toBeVisible()
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '面向的读者' })).toBeVisible()
  await expect(page.locator('.pane-stage')).toBeVisible()
  await panel.getByRole('button', { name: '平台规则' }).click()
  await expect(page).toHaveURL(/[?&]kit=rules/)
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '平台规则', exact: true })).toBeVisible()
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '发布规格', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page).not.toHaveURL(/[?&]kit=/)

  await page.goto('/wechat?kit=positioning', { waitUntil: 'domcontentloaded' })
  await expect(page).toHaveURL(/\/wechat\/articles\/[^?]+\?kit=positioning/)
  await revealList(page)
  await expect(panel.getByRole('button', { name: '平台定位' })).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '平台定位', exact: true })).toBeVisible()
  await expect(page.locator('.pane-stage')).toBeVisible()
})

test('稿件模板栏只作参考，展示标准格式、艺术风格、结构步骤与来源', async ({ page }) => {
  await page.goto('/wechat?kit=templates', { waitUntil: 'domcontentloaded' })
  await revealList(page)
  const stage = page.locator('.kit-stage')
  await expect(page.locator('.kit-stage')).toContainText('常见的写法、结构与风格参考')
  await expect(stage).toContainText('标准格式')
  await expect(stage).toContainText('艺术风格')
  await expect(stage.getByRole('heading', { name: '来源' })).toBeVisible()
  await expect(stage.locator('.kit-sources a').first()).toBeVisible()
  await expect(page.locator('.pane-stage .kit-sheet')).toBeVisible()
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
  for (const name of ['平台定位', '平台规则', '稿件模板']) {
    await expect(panel.getByRole('button', { name })).toBeVisible()
  }
  await expect(page.locator('.pane-stage .kit-check')).toBeVisible()
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '基础设置' })).toHaveCount(0)
  await panel.getByRole('button', { name: '稿件模板' }).click()
  await expect(page.locator('.kit-stage')).toContainText('标准格式')
  await expect(page.locator('.kit-stage').getByRole('heading', { name: '来源' })).toBeVisible()
  await expect(page.locator('.pane-stage .kit-sheet')).toBeVisible()
})

test('平台定位内置，不读内容目录里的 positioning.md', async ({ page }) => {
  const dir = path.join(e2eContentRoot(), 'platforms', 'x')
  const file = path.join(dir, 'positioning.md')
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, '这段内容不应出现在平台定位里。\n')
  try {
    await page.goto('/x?kit=positioning', { waitUntil: 'domcontentloaded' })
    const stage = page.locator('.kit-stage')
    await expect(stage.getByRole('heading', { name: '平台定位', exact: true })).toBeVisible()
    await expect(stage.getByRole('heading', { name: '平台自述' })).toBeVisible()
    await expect(stage.getByRole('heading', { name: '面向的读者' })).toBeVisible()
    await expect(stage.getByText('这段内容不应出现在平台定位里')).toHaveCount(0)
    await expect(stage.getByRole('heading', { name: '基础设置' })).toHaveCount(0)
  } finally {
    rmSync(file, { force: true })
  }
})
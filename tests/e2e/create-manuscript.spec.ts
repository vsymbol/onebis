import { expect, test } from '@playwright/test'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'

const UNTITLED = /^(未命名|未命名 \d+)$/

test('稿单里可以新建，标题不与已有稿冲突', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  for (const path of ['/wechat', '/xiaohongshu', '/douyin', '/wechat-channels']) {
    await page.goto(path, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.channel-spine-new'), path).toBeVisible()
  }

  await page.goto('/x?stage=published', { waitUntil: 'domcontentloaded' })
  const create = page.locator('.channel-spine-new')
  await expect(create).toBeVisible()
  const filter = await page.locator('.pane-list .seg').boundingBox()
  const box = await create.boundingBox()
  // ChannelSpine 在左栏最顶部，筛选条在稿件列表里，所以新建按钮在筛选条上方。
  expect(filter && box && box.y < filter.y).toBe(true)
  await create.click()
  await expect(page).toHaveURL(/\/x\/posts\/[^/?]+$/)
  const title = page.getByRole('textbox', { name: '稿件管理名称' })
  const body = page.getByRole('textbox', { name: '正文', exact: true })
  await expect(body).toBeFocused()
  const first = await title.inputValue()
  expect(first).toMatch(UNTITLED)
  await expect(page.locator('.pick-name', { hasText: first })).toBeVisible()

  const firstUrl = page.url()
  await create.click()
  await expect.poll(() => page.url()).not.toBe(firstUrl)
  await expect(page).toHaveURL(/\/x\/posts\/[^/?]+$/)
  await expect(title).not.toHaveValue(first)
  await expect(title).toHaveValue(UNTITLED)
  const second = await title.inputValue()
  await expect(page.locator('.pick-name', { hasText: second })).toBeVisible()

  await page.goto('/douyin', { waitUntil: 'domcontentloaded' })
  await page.locator('.channel-spine-new').click()
  await expect(page).toHaveURL(/\/douyin\/films\/[^/?]+$/)
  const filmTitle = page.getByRole('textbox', { name: '标题' })
  await expect(filmTitle).toBeFocused()
  await expect(filmTitle).toHaveValue(UNTITLED)
})

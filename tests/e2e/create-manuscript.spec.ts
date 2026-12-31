import { expect, test } from '@playwright/test'
import { LAPTOP_VIEWPORT, THREE_PANE_VIEWPORT } from './deskViewport.ts'
import { e2eOrigin } from './origin.ts'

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

test('从滚动中的长稿新建，打开后回到顶部并聚焦标题', async ({ page, request }) => {
  await page.setViewportSize(LAPTOP_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const beforeUrl = page.url()
  const oldScroll = page.locator('.ship-scroll')
  await expect(oldScroll).toBeVisible()
  await oldScroll.evaluate((el) => { el.scrollTop = 520 })
  await expect.poll(async () => (await oldScroll.evaluate((el) => el.scrollTop)) ?? 0).toBeGreaterThan(200)

  await page.locator('.channel-spine-new').click()
  await expect.poll(() => page.url()).not.toBe(beforeUrl)
  await expect(page).toHaveURL(/\/wechat\/articles\/[^/?]+$/)
  const createdId = decodeURIComponent(page.url().split('/').pop() ?? '')
  try {
    const title = page.getByRole('textbox', { name: '标题', exact: true })
    await expect(title).toBeFocused()
    await expect.poll(async () => page.locator('.ship-scroll').evaluate((el) => el.scrollTop)).toBe(0)
    const top = await page.evaluate(() => {
      const titleBox = document.querySelector('.ship-title')!.getBoundingClientRect()
      const headBox = document.querySelector('.ship-head')!.getBoundingClientRect()
      return titleBox.top - headBox.bottom
    })
    expect(top).toBeGreaterThan(0)
  } finally {
    await page.close()
    await request.delete(`/api/articles/${encodeURIComponent(createdId)}`, { headers: { origin: e2eOrigin() } }).catch(() => undefined)
  }
})

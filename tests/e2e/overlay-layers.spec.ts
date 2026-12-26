import { expect, test } from '@playwright/test'

test('窄屏列表抽屉与预览浮层同一时刻只开一个', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const preview = page.locator('.pane-preview')
  // 默认编辑单栏，预览收起；点开预览才是浮层。
  await expect(preview).toBeHidden()
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate((el) => getComputedStyle(el).position)).toBe('absolute')

  await page.getByRole('button', { name: '稿件列表' }).click()
  await expect(page.locator('.pane-list')).toBeVisible()
  await expect(preview).toBeHidden()

  await page.keyboard.press('Escape')
  await expect(page.locator('.pane-list')).toBeHidden()
})

test('命令面板打开时 Esc 只关面板，不关身后的抽屉', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '稿件列表' }).click()
  await expect(page.locator('.pane-list')).toBeVisible()

  await page.keyboard.press('Meta+k')
  await expect(page.locator('.cmd-palette')).toBeVisible()
  await expect(page.getByLabel('搜索页面、稿件或动作')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.cmd-palette')).toHaveCount(0)
  await expect(page.locator('.pane-list')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.locator('.pane-list')).toBeHidden()
})

test('编辑区图片灯箱用模态对话框打开，Esc 关闭后焦点回到图片', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const figure = page.locator('.pane-doc .image-field-img.zoomable').first()
  await expect(figure).toBeVisible()
  await figure.focus()
  await figure.dblclick()

  const lightbox = page.locator('.lightbox')
  await expect(lightbox).toBeVisible()
  await expect(lightbox).toHaveAttribute('role', 'dialog')
  await expect(lightbox).toHaveAttribute('aria-modal', 'true')
  await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('lightbox') ?? false)).toBe(true)
  await page.keyboard.press('Tab')
  await expect.poll(() => page.evaluate(() => document.querySelector('.lightbox')?.contains(document.activeElement) ?? false)).toBe(true)

  await page.keyboard.press('Escape')
  await expect(lightbox).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('zoomable') ?? false)).toBe(true)
})

test('顶栏菜单打开时 Esc 只关菜单，不退出身后的专注模式', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '进入专注模式' }).click()
  await expect(page.locator('.desk.is-focus')).toBeVisible()
  await page.locator('.ship-head-more').getByRole('button', { name: '更多' }).click()
  await expect(page.locator('.menu-popup')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.menu-popup')).toHaveCount(0)
  await expect(page.locator('.desk.is-focus')).toBeVisible()
})

test('保存详情打开时 Esc 只关详情，不退出专注模式', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '进入专注模式' }).click()
  await expect(page.locator('.desk.is-focus')).toBeVisible()
  await page.locator('.ship-head-center .ship-save-status').click()
  await expect(page.locator('.ship-save-detail')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.ship-save-detail')).toHaveCount(0)
  await expect(page.locator('.desk.is-focus')).toBeVisible()
})

test('保存状态详情是锚定气泡：点击展开，Esc 关闭后焦点回到按钮', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const trigger = page.locator('.ship-head-center .ship-save-status')
  await expect(trigger).toBeVisible()
  await trigger.click()
  const detail = page.locator('.ship-save-detail')
  await expect(detail).toBeVisible()
  const box = await detail.boundingBox()
  const anchor = await trigger.boundingBox()
  expect(box).not.toBeNull()
  expect(anchor).not.toBeNull()
  expect(box!.y).toBeGreaterThan(anchor!.y)
  expect(Math.abs(box!.x - anchor!.x)).toBeLessThanOrEqual(2)

  await page.keyboard.press('Escape')
  await expect(detail).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('ship-save-status') ?? false)).toBe(true)
})
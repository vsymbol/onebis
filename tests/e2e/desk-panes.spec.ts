import { expect, test } from '@playwright/test'

const CHANNELS = [
  { name: '公众号', path: '/wechat/articles/01', outline: '标题' },
  { name: '小红书', path: '/xiaohongshu', outline: '配图' },
  { name: 'X', path: '/x', outline: '正文' },
  { name: '知乎', path: '/zhihu', outline: '发布记录' },
  { name: '少数派', path: '/sspai/articles', outline: '发布记录' },
  { name: 'V2EX', path: '/v2ex/articles', outline: '发布记录' },
  { name: '掘金', path: '/juejin/articles', outline: '发布记录' },
  { name: '小众软件', path: '/appinn/articles', outline: '发布记录' },
  { name: '即刻', path: '/jike/posts', outline: '正文' },
  { name: '抖音', path: '/douyin', outline: '视频文件' },
] as const

test('各条产线都是左目录、中编辑、右预览', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const channel of CHANNELS) {
    await page.goto(channel.path, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.pane-list'), channel.name).toBeVisible()
    await expect(page.locator('.pane-doc'), channel.name).toBeVisible()
    await expect(page.locator('.pane-preview'), channel.name).toBeVisible()
    const outline = page.locator('.pick-list > li:has(a[aria-current="page"]) .pick-outline-list')
    await expect(outline, channel.name).toBeVisible()
    await expect(outline, channel.name).toContainText(channel.outline)
    await expect(outline.locator('summary'), channel.name).toHaveCount(0)
    await expect(outline.getByText('目录', { exact: true }), channel.name).toHaveCount(0)
    await expect(page.locator('.pane-list > .pick-outline-list'), channel.name).toHaveCount(0)
  }
})

test('删除确认的遮罩盖住稿纸顶栏、侧栏和预览', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await page.locator('.ship-head-more').getByRole('button', { name: '更多' }).click()
  await page.getByRole('menuitem', { name: '删除稿件' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()

  const covered = await page.evaluate(() => {
    const points = [
      [innerWidth / 2, 20],
      [100, innerHeight / 2],
      [innerWidth - 80, 100],
    ]
    return points.map(([x, y]) => document.elementFromPoint(x, y)?.closest('.desk-scrim') != null)
  })
  expect(covered).toEqual([true, true, true])

  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect(dialog).toHaveCount(0)
})

test('预览开合按渠道记住，收起后把宽度还给稿纸', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/xiaohongshu', { waitUntil: 'domcontentloaded' })
  const preview = page.locator('.pane-preview')
  const doc = page.locator('.ship-column')
  const wide = (await doc.boundingBox())?.width ?? 0
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(preview).toBeHidden()
  const narrow = (await doc.boundingBox())?.width ?? 0
  expect(narrow).toBeGreaterThan(wide)
  const closedGround = await page.locator('.panes').evaluate((el) => getComputedStyle(el, '::before').content)
  expect(closedGround).toBe('none')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(preview).toBeHidden()

  // 开合状态按渠道记，不串到 X。
  await page.goto('/x', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-preview')).toBeVisible()
})

test('放得下稿纸和预览时列表收成抽屉，两栏并排', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-list')).toBeHidden()
  await expect(page.locator('.pane-preview')).toBeVisible()
  const preview = await page.locator('.pane-preview').evaluate((el) => getComputedStyle(el).position)
  expect(preview).toBe('relative')
  const before = (await page.locator('.pane-doc').boundingBox())?.width ?? 0
  await page.getByRole('button', { name: '稿件列表' }).click()
  await expect(page.getByRole('navigation', { name: '公众号平台导航' })).toBeVisible()
  const after = (await page.locator('.pane-doc').boundingBox())?.width ?? 0
  expect(Math.abs(after - before)).toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.pane-list')).toBeHidden()
})

test('三栏放得下时列表留在原位', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-list')).toBeVisible()
  await expect(page.getByRole('button', { name: '稿件列表' })).toBeHidden()
})

test('正文滚动时工作台外层不发生纵向滚动或过度滚动', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const main = page.locator('.desk-main')
  const scroll = page.locator('.ship-scroll')
  await expect(scroll).toBeVisible()
  await expect.poll(() => scroll.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  expect(await main.evaluate((el) => getComputedStyle(el).overscrollBehaviorY)).toBe('none')
  const box = await page.locator('.panes').boundingBox()
  expect(box).not.toBeNull()
  expect(box!.y).toBe(0)
  expect(box!.y + box!.height).toBeCloseTo(900, 0)

  await page.mouse.move(760, 480)
  await page.mouse.wheel(0, 480)
  await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  expect(await main.evaluate((el) => el.scrollTop)).toBe(0)
  expect((await main.boundingBox())?.y).toBe(0)
})

test('拖到极限时正文列保底 480px，预览跟随轨道收窄', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const ship = page.locator('.ship-column')
  const preview = page.locator('.pane-preview')
  const dragBy = async (selector: string, dx: number) => {
    const grip = page.locator(selector)
    await expect(grip).toBeVisible()
    await expect.poll(async () => {
      const box = await grip.boundingBox()
      return box !== null && box.width > 0 && box.height > 0
    }).toBe(true)
    const box = await grip.boundingBox()
    const x = box!.x + box!.width / 2
    const y = box!.y + box!.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y, { steps: 12 })
    await page.mouse.up()
    await page.waitForTimeout(250)
  }
  const previewTrack = async () => {
    const tracks = await page.locator('.panes').evaluate((el) => getComputedStyle(el).gridTemplateColumns)
    return parseFloat(tracks.split(' ').at(-1) ?? '0')
  }
  const expectFitsTrack = async () => {
    await expect.poll(async () => Math.abs(((await preview.boundingBox())?.width ?? 0) - (await previewTrack()))).toBeLessThanOrEqual(1)
    expect(await preview.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }

  // 两栏：预览拖到最宽。没有上限时正文只剩 362px。
  await dragBy('.preview-grip', -260)
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--spacing-preview').trim())).toBe('560px')
  await expectFitsTrack()
  expect(await previewTrack()).toBeLessThan(560)
  await expect.poll(async () => (await ship.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(479)

  // 三栏：列表也拖到最宽，预览仍与轨道同宽。
  await page.setViewportSize({ width: 1440, height: 900 })
  await dragBy('.list-grip:not(.preview-grip)', 220)
  await expectFitsTrack()
  expect(await previewTrack()).toBeLessThan(560)
  await expect.poll(async () => (await ship.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(479)
})

test('左栏目录点一下，中栏滚到对应字段', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/xiaohongshu', { waitUntil: 'domcontentloaded' })
  const outline = page.getByRole('list', { name: '目录' })
  await outline.getByRole('button', { name: '正文' }).click()
  await expect(page.getByRole('textbox', { name: '正文' })).toBeInViewport()
})

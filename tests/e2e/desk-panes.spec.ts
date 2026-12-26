import { expect, type Page, test } from '@playwright/test'
import { DRAWER_VIEWPORT, LAPTOP_VIEWPORT, THREE_PANE_VIEWPORT } from './deskViewport.ts'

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

async function boxOf(page: Page, selector: string) {
  const locator = page.locator(selector)
  await expect(locator, selector).toBeVisible()
  const box = await locator.boundingBox()
  expect(box, selector).not.toBeNull()
  return box!
}

async function sheetWidth(page: Page) {
  return page.locator('.ship-column .body-edit').evaluate((el) => Math.round(el.getBoundingClientRect().width))
}

async function openStage(page: Page) {
  await expect(page.locator('.desk-main')).toBeVisible()
  const toggle = page.locator('.pane-list-toggle')
  if (await toggle.isVisible()) {
    await toggle.click()
    await expect(page.locator('.pane-list')).toBeVisible()
  }
  await page.getByRole('button', { name: '平台资料' }).click()
  await expect(page.locator('.pane-preview.pane-stage')).toBeVisible()
  if ((await toggle.count()) && (await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click()
}

test('各条产线都是左目录、中编辑、右预览', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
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
  await page.setViewportSize(THREE_PANE_VIEWPORT)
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
  await page.setViewportSize(THREE_PANE_VIEWPORT)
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

test('1440px 标准笔记本：四栏并排，稿单和预览按比例压缩，右侧不留空白', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize(LAPTOP_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const list = page.locator('.pane-list')
  const preview = page.locator('.pane-preview')
  await expect(list).toBeVisible()
  await expect(preview).toBeVisible()
  const panes = await boxOf(page, '.panes')
  const doc = await boxOf(page, '.ship-column')
  const sheet = await boxOf(page, '.ship-column .body-edit')
  await expect(page.locator('.pane-list-toggle')).toBeHidden()
  await expect.poll(() => page.locator('.panes').evaluate((el) => getComputedStyle(el).getPropertyValue('--preview-overlay').trim())).toBe('0')
  await expect.poll(() => preview.evaluate((el) => getComputedStyle(el).position)).toBe('relative')
  expect((await list.boundingBox())?.width ?? 0).toBeCloseTo(200, 0)
  expect((await preview.boundingBox())?.width ?? 0).toBeCloseTo(280, 0)
  expect(doc.width).toBeCloseTo(732, 0)
  expect(sheet.width).toBeCloseTo(700, 0)
  const card = await boxOf(page, '.ship-column .body-card >> nth=0')
  // 四栏压缩档先收外距和块名槽：1440 时外距 16、块名槽 54+14，正文卡片拿到 632 而不是被挤到 586。
  expect(card.width).toBeCloseTo(632, 0)
  expect(card.x - doc.x).toBeCloseTo(84, 0)
  expect(doc.x + doc.width - (card.x + card.width)).toBeCloseTo(16, 0)
  expect(panes.x + panes.width).toBeCloseTo(LAPTOP_VIEWPORT.width, 0)

  // 收起预览后宽度还给中栏，稿纸仍封在 722 上限内。
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(preview).toBeHidden()
  expect(await sheetWidth(page)).toBeCloseTo(722, 0)

  // 再打开预览并收起侧栏：四栏仍在，稿纸恢复 722。
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(preview).toBeVisible()
  await page.getByRole('button', { name: '收起侧栏' }).click()
  await expect(page.locator('.desk')).toHaveClass(/is-collapsed/)
  await expect.poll(() => page.locator('.desk-main').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('72px')
  await expect(preview).toBeVisible()
  expect(await sheetWidth(page)).toBeCloseTo(722, 0)
})

test('三栏放得下时列表留在原位', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-list')).toBeVisible()
  await expect(page.getByRole('button', { name: '稿件列表' })).toBeHidden()
})

test('稿纸、四栏与开栏边界：785/786、1039/1040、1183/1184、1499/1500', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const cases = [
    { width: 857, content: 785, sheet: 721, overlay: '1', previewVisible: false, position: 'absolute', toggle: true, list: false },
    { width: 858, content: 786, sheet: 722, overlay: '1', previewVisible: false, position: 'absolute', toggle: true, list: false },
    { width: 1255, content: 1039, sheet: 722, overlay: '1', previewVisible: false, position: 'absolute', toggle: true, list: false },
    { width: 1256, content: 1040, sheet: 690, overlay: '1', previewVisible: false, position: 'absolute', toggle: false, list: true },
    { width: 1399, content: 1183, sheet: 722, overlay: '1', previewVisible: false, position: 'absolute', toggle: false, list: true },
    { width: 1400, content: 1184, sheet: 660, card: 592, overlay: '0', previewVisible: true, position: 'relative', toggle: false, list: true },
    { width: 1715, content: 1499, sheet: 722, card: 640, overlay: '0', previewVisible: true, position: 'relative', toggle: false, list: true },
    { width: 1716, content: 1500, sheet: 722, card: 640, overlay: '0', previewVisible: true, position: 'relative', toggle: false, list: true },
  ] as const

  for (const item of cases) {
    await page.setViewportSize({ width: item.width, height: 900 })
    await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
    const read = () =>
      page.evaluate(() => {
        const main = document.querySelector('.desk-main')
        const panes = document.querySelector('.panes')
        const list = document.querySelector('.pane-list')
        const preview = document.querySelector('.pane-preview')
        const toggle = document.querySelector('.pane-list-toggle')
        const sheet = document.querySelector('.ship-column .body-edit')
        const card = document.querySelector('.ship-column .body-card')
        if (!main || !panes) return null
        const visible = (el: Element | null) => {
          if (!(el instanceof HTMLElement)) return false
          const style = getComputedStyle(el)
          const rect = el.getBoundingClientRect()
          return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
        }
        return {
          content: Math.round(main.clientWidth - parseFloat(getComputedStyle(main).paddingLeft)),
          overlay: getComputedStyle(panes).getPropertyValue('--preview-overlay').trim(),
          previewVisible: visible(preview),
          position: preview ? getComputedStyle(preview).position : null,
          toggle: visible(toggle),
          list: visible(list),
          sheet: sheet ? Math.round(sheet.getBoundingClientRect().width) : 0,
          card: card ? Math.round(card.getBoundingClientRect().width) : 0,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }
      })
    await expect.poll(() => read()).toMatchObject({
      content: item.content,
      overlay: item.overlay,
      previewVisible: item.previewVisible,
      position: item.position,
      toggle: item.toggle,
      list: item.list,
      overflow: 0,
    })
    await expect.poll(async () => {
      const state = await read()
      return state ? Math.abs(state.sheet - item.sheet) : 999
    }, { message: `${item.width}px sheet` }).toBeLessThanOrEqual(1)
    if ('card' in item) {
      await expect.poll(async () => {
        const state = await read()
        return state ? Math.abs(state.card - item.card) : 999
      }, { message: `${item.width}px card` }).toBeLessThanOrEqual(1)
    }
  }
})

test('渠道资料 stage 保持旧 908 档：1280 并排、1100 上下分', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const [width, sideBySide] of [[1280, true], [1440, true], [1100, false]] as const) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/xiaohongshu/notes/01', { waitUntil: 'domcontentloaded' })
    await openStage(page)
    const preview = page.locator('.pane-preview.pane-stage')
    await expect(preview).toBeVisible()
    if (sideBySide) await expect(page.locator('.desk'), `${width}px 保留侧栏`).not.toHaveClass(/is-collapsed/)
    const doc = await boxOf(page, '.panes-stage .kit-stage')
    const box = await preview.boundingBox()
    expect(box, `${width}px stage preview`).not.toBeNull()
    if (sideBySide) {
      expect(box!.x, `${width}px 并排`).toBeGreaterThanOrEqual(doc.x + doc.width - 1)
    } else {
      expect(box!.y, `${width}px 上下分`).toBeGreaterThanOrEqual(doc.y + doc.height - 1)
    }
  }
})

test('窗口缩放只切换并排↔浮层呈现，不自动开关预览', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const preview = page.locator('.pane-preview')
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate((el) => getComputedStyle(el).position)).toBe('relative')

  await page.setViewportSize(DRAWER_VIEWPORT)
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate((el) => getComputedStyle(el).position)).toBe('absolute')
  await expect.poll(() => sheetWidth(page)).toBe(722)

  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await expect.poll(() => preview.evaluate((el) => getComputedStyle(el).position)).toBe('relative')

  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(preview).toBeHidden()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(preview).toBeHidden()
  await page.setViewportSize(DRAWER_VIEWPORT)
  await expect(preview).toBeHidden()
})

test('1100px 抽屉档默认编辑单栏，预览默认关，点开为浮层', async ({ page }) => {
  await page.setViewportSize(DRAWER_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const preview = page.locator('.pane-preview')
  await expect(preview).toBeHidden()
  await expect(page.locator('.pane-list')).toBeHidden()
  await expect.poll(() => sheetWidth(page)).toBe(722)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate((el) => getComputedStyle(el).position)).toBe('absolute')
})

test('超宽视口下工作区封顶 1716px 并居中', async ({ page }) => {
  for (const width of [1716, 1920, 2560, 3440]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.pane-list')).toBeVisible()
    await expect(page.locator('.pane-preview')).toBeVisible()
    await expect(page.locator('.ship-column .body-edit')).toBeVisible()
    const metrics = await page.evaluate(() => {
      const box = (selector: string) => {
        const rect = document.querySelector(selector)!.getBoundingClientRect()
        return { left: rect.left, width: rect.width }
      }
      return {
        desk: box('.desk'),
        sidebar: box('.desk-sidebar'),
        main: box('.desk-main'),
        panes: box('.panes'),
        list: box('.pane-list'),
        ship: box('.ship-column'),
        preview: box('.pane-preview'),
        sheet: box('.ship-column .body-edit'),
      }
    })
    const stageLeft = (width - 1716) / 2
    expect(metrics.desk.width).toBeCloseTo(width, 0)
    expect(metrics.main.left).toBeCloseTo(stageLeft, 0)
    expect(metrics.main.width).toBeCloseTo(1716, 0)
    expect(metrics.sidebar.left - metrics.main.left).toBeCloseTo(8, 0)
    expect(metrics.panes.left - metrics.main.left).toBeCloseTo(216, 0)
    expect(metrics.panes.width).toBeCloseTo(1500, 0)
    expect(metrics.list.width).toBeCloseTo(280, 0)
    expect(metrics.ship.width).toBeCloseTo(786, 0)
    expect(metrics.preview.width).toBeCloseTo(422, 0)
    expect(metrics.sheet.width).toBeCloseTo(722, 0)
  }

  await page.setViewportSize({ width: 1920, height: 1000 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const sheet = page.locator('.ship-column .body-edit')
  await expect(sheet).toBeVisible()
  const sheetWidth = async () => (await sheet.boundingBox())?.width ?? 0

  // 预览收起只把宽度还给编辑轨道，正文稿纸仍封在 722。
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.locator('.pane-preview')).toBeHidden()
  expect((await page.locator('.ship-column').boundingBox())?.width ?? 0).toBeGreaterThan(786)
  expect(await sheetWidth()).toBeCloseTo(722, 0)

  // 侧栏收起后工作区仍封顶 1716，正文稿纸不跟着拉长。
  await page.getByRole('button', { name: '收起侧栏' }).click()
  await expect(page.locator('.desk')).toHaveClass(/is-collapsed/)
  await expect.poll(() => page.locator('.desk-main').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('72px')
  expect((await page.locator('.desk-main').boundingBox())?.width ?? 0).toBeCloseTo(1716, 0)
  expect(await sheetWidth()).toBeCloseTo(722, 0)
})

test('正文滚动时工作台外层不发生纵向滚动或过度滚动', async ({ page }) => {
  await page.setViewportSize(LAPTOP_VIEWPORT)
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
  await page.emulateMedia({ reducedMotion: 'reduce' })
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
  const expectFitsTrack = async (selector: string) => {
    const preview = page.locator(selector)
    await expect.poll(async () => Math.abs(((await preview.boundingBox())?.width ?? 0) - (await previewTrack()))).toBeLessThanOrEqual(1)
    expect(await preview.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }

  // 渠道资料 stage 沿用 908 档：1000px 视口仍并排，预览拖到最宽时正文列落到 480 保底。
  await page.setViewportSize({ width: 1000, height: 900 })
  await page.goto('/xiaohongshu/notes/01', { waitUntil: 'domcontentloaded' })
  await openStage(page)
  await expect(page.locator('.pane-preview.pane-stage')).toBeVisible()
  await dragBy('.preview-grip', -260)
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--spacing-preview').trim())).toBe('560px')
  await expectFitsTrack('.pane-preview.pane-stage')
  expect(await previewTrack()).toBeLessThan(560)
  await expect.poll(async () => (await boxOf(page, '.panes-stage .kit-stage')).width).toBeGreaterThanOrEqual(479)

  // 三栏：1716px 视口列表拖到最宽，预览仍与轨道同宽，中栏不低于 480。
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await dragBy('.list-grip:not(.preview-grip)', 220)
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--spacing-list').trim())).toBe('400px')
  await expectFitsTrack('.pane-preview')
  expect(await previewTrack()).toBe(560)
  await expect.poll(async () => (await boxOf(page, '.ship-column')).width).toBeGreaterThanOrEqual(479)
})

test('移动 390 与短高 200 仍保持单栏和无横向溢出', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const viewport of [{ width: 390, height: 844 }, { width: 1716, height: 200 }]) {
    await page.setViewportSize(viewport)
    await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.pane-doc')).toBeVisible()
    if (viewport.width === 390) {
      await expect(page.locator('.pane-list')).toBeHidden()
      await expect(page.locator('.pane-preview')).toBeHidden()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    } else {
      await expect(page.locator('.pane-list')).toBeVisible()
      await expect(page.locator('.pane-preview')).toBeVisible()
    }
  }
})

test('左栏目录点一下，中栏滚到对应字段', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/xiaohongshu', { waitUntil: 'domcontentloaded' })
  const outline = page.getByRole('list', { name: '目录' })
  await outline.getByRole('button', { name: '正文' }).click()
  await expect(page.getByRole('textbox', { name: '正文' })).toBeInViewport()
})
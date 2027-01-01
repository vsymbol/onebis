import { expect, type Page, test } from '@playwright/test'
import { DRAWER_VIEWPORT, LAPTOP_VIEWPORT, THREE_PANE_VIEWPORT } from './deskViewport.ts'
import { settleBox, settleLaunch } from './motion.ts'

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
  { name: '抖音', path: '/douyin', outline: '视频' },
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

test('没有打开稿件时预览栏只留文字标和说明，黑底渠道换浅色字', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)

  await page.goto('/wechat-pic/notes', { waitUntil: 'domcontentloaded' })
  const light = page.locator('.preview-empty')
  await expect(light).toBeVisible()
  await expect(light.locator('img')).toHaveCount(0)
  await expect(light.locator('.preview-empty-wordmark')).toHaveText('onebis')
  await expect(light.locator('.preview-empty-slogan')).toHaveText('稿件在这里预览')
  await expect(light.locator('.preview-empty-wordmark')).toHaveCSS('color', 'oklch(0.2 0.008 60)')
  const offset = await light.evaluate((el) => {
    const mark = el.querySelector('.preview-empty-wordmark')!.getBoundingClientRect()
    const host = el.getBoundingClientRect()
    return Math.abs(mark.left + mark.width / 2 - (host.left + host.width / 2))
  })
  expect(offset).toBeLessThan(1)

  await page.goto('/wechat-channels/films', { waitUntil: 'domcontentloaded' })
  const dark = page.locator('.preview-empty')
  await expect(dark).toBeVisible()
  await expect(dark.locator('img')).toHaveCount(0)
  await expect(dark.locator('.preview-empty-slogan')).toHaveText('稿件在这里预览')
  await expect(dark.locator('.preview-empty-wordmark')).toHaveCSS('color', 'oklch(0.914 0.008 256)')
  await expect(dark.locator('.preview-empty-wordmark .is-accent').first()).toHaveCSS('color', 'oklch(0.829 0.085 261)')
  await expect(dark.locator('.preview-empty-slogan')).toHaveCSS('color', 'oklch(0.74 0.01 256)')
})

test('删除确认的遮罩盖住正文栏顶栏、侧栏和预览', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await page.locator('.ship-head-more').getByRole('button', { name: '更多' }).click()
  await page.getByRole('menuitem', { name: '删除稿件' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('paragraph')).toHaveText('删除后无法恢复')
  const cancel = dialog.getByRole('button', { name: '取消', exact: true })
  const remove = dialog.getByRole('button', { name: '删除稿件', exact: true })
  for (const button of [cancel, remove]) {
    await button.hover()
    await expect.poll(async () => button.evaluate((el) => {
      const style = getComputedStyle(el)
      return { background: style.backgroundColor, shadow: style.boxShadow }
    })).toMatchObject({ background: 'rgba(0, 0, 0, 0)' })
    expect(await button.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none')
  }
  await page.mouse.move(4, 4)

  const covered = await page.evaluate(() => {
    const points = [
      [innerWidth / 2, 20],
      [100, innerHeight / 2],
      [innerWidth - 80, 100],
    ]
    return points.map(([x, y]) => document.elementFromPoint(x, y)?.closest('.desk-scrim') != null)
  })
  expect(covered).toEqual([true, true, true])

  await cancel.click()
  await expect(dialog).toHaveCount(0)
})

test('预览开合按渠道记住，收起后把宽度还给正文栏', { tag: '@smoke' }, async ({ page }) => {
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

test('1440px 标准笔记本：四栏并排，稿单和预览按比例压缩，右侧不留空白', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize(LAPTOP_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const list = page.locator('.pane-list')
  const preview = page.locator('.pane-preview')
  await expect(list).toBeVisible()
  await expect(preview).toBeVisible()
  await settleLaunch(page)
  await settleBox(page.locator('.panes'))
  const panes = await boxOf(page, '.panes')
  const doc = await boxOf(page, '.ship-column')
  const sheet = await boxOf(page, '.ship-column .body-edit')
  await expect(page.locator('.pane-list-toggle')).toBeHidden()
  await expect.poll(() => page.locator('.panes').evaluate((el) => getComputedStyle(el).getPropertyValue('--preview-overlay').trim())).toBe('0')
  await expect.poll(() => preview.evaluate((el) => getComputedStyle(el).position)).toBe('relative')
  expect((await list.boundingBox())?.width ?? 0).toBeCloseTo(200, 0)
  expect((await preview.boundingBox())?.width ?? 0).toBeCloseTo(280, 0)
  expect(doc.width).toBeCloseTo(732, 0)
  expect(sheet.width).toBeCloseTo(708, 0)
  const card = await boxOf(page, '.ship-column .body-card >> nth=0')
  // 正文栏水平内边距 12、中文块名槽 60+10，正文卡片拿到 638，右侧只留 12。
  expect(card.width).toBeCloseTo(638, 0)
  expect(card.x - doc.x).toBeCloseTo(82, 0)
  expect(doc.x + doc.width - (card.x + card.width)).toBeCloseTo(12, 0)
  expect(panes.x + panes.width).toBeCloseTo(LAPTOP_VIEWPORT.width, 0)
  // 三栏内容共用 52 像素栏头与同一条 8 像素起始基线；左栏头两按钮对称内嵌且与其他栏头垂直居中一致。
  const head = await boxOf(page, '.ship-head')
  const spine = await boxOf(page, '.channel-spine')
  const filter = await boxOf(page, '.status-filter')
  const kit = await boxOf(page, '.channel-spine-kit')
  const newButton = await boxOf(page, '.channel-spine-new')
  expect(head.height).toBeCloseTo(52, 0)
  expect(spine.height).toBeCloseTo(52, 0)
  expect(filter.y).toBeCloseTo(60, 0)
  expect(card.y).toBeCloseTo(filter.y, 0)
  expect(kit.y + kit.height / 2).toBeCloseTo(26, 0)
  expect(newButton.y + newButton.height / 2).toBeCloseTo(26, 0)
  expect(kit.x).toBeCloseTo(spine.x + 10, 0)
  expect(spine.x + spine.width - (newButton.x + newButton.width)).toBeCloseTo(10, 0)
  const rhythm = await page.evaluate(() => {
    const first = document.querySelector('.ship-column .body-card') as HTMLElement
    const list = document.querySelector('.ship-column .body-edit') as HTMLElement
    const firstStyle = getComputedStyle(first)
    return { padding: firstStyle.padding, gap: getComputedStyle(list).rowGap }
  })
  expect(rhythm.padding).toBe('14px 16px')
  expect(rhythm.gap).toBe('16px')

  // 收起预览后宽度还给中栏，正文栏仍封在 744 上限内。
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(preview).toBeHidden()
  expect(await sheetWidth(page)).toBeCloseTo(744, 0)

  // 再打开预览并收起侧栏：四栏仍在，正文栏恢复 744。
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(preview).toBeVisible()
  await page.getByRole('button', { name: '收起侧栏' }).click()
  await expect(page.locator('.desk')).toHaveClass(/is-collapsed/)
  await expect.poll(() => page.locator('.desk-main').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('72px')
  await expect(preview).toBeVisible()
  expect(await sheetWidth(page)).toBeCloseTo(744, 0)
})

test('三栏放得下时列表留在原位', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-list')).toBeVisible()
  await expect(page.getByRole('button', { name: '稿件列表' })).toBeHidden()
})

test('正文栏、四栏与开栏边界：785/786、1039/1040、1183/1184、1499/1500', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const cases = [
    { width: 857, content: 785, sheet: 744, overlay: '1', previewVisible: false, position: 'absolute', toggle: true, list: false },
    { width: 858, content: 786, sheet: 744, overlay: '1', previewVisible: false, position: 'absolute', toggle: true, list: false },
    { width: 1255, content: 1039, sheet: 744, overlay: '1', previewVisible: false, position: 'absolute', toggle: true, list: false },
    { width: 1256, content: 1040, sheet: 730, overlay: '1', previewVisible: false, position: 'absolute', toggle: false, list: true },
    { width: 1399, content: 1183, sheet: 744, overlay: '1', previewVisible: false, position: 'absolute', toggle: false, list: true },
    { width: 1400, content: 1184, sheet: 668, card: 598, overlay: '0', previewVisible: true, position: 'relative', toggle: false, list: true },
    { width: 1715, content: 1499, sheet: 744, card: 674, overlay: '0', previewVisible: true, position: 'relative', toggle: false, list: true },
    { width: 1716, content: 1500, sheet: 744, card: 674, overlay: '0', previewVisible: true, position: 'relative', toggle: false, list: true },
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

test('窄屏收起顺序：预览打开时先收平台栏，再收预览栏，最后收目录栏', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const desk = page.locator('.desk')
  const preview = page.locator('.pane-preview')
  const list = page.locator('.pane-list')
  const toggle = page.locator('.pane-list-toggle')
  const read = () =>
    page.evaluate(() => {
      const main = document.querySelector('.desk-main')!
      const panes = document.querySelector('.panes')!
      const previewEl = document.querySelector('.pane-preview')
      return {
        collapsed: document.querySelector('.desk')!.classList.contains('is-collapsed'),
        content: Math.round(main.clientWidth - parseFloat(getComputedStyle(main).paddingLeft)),
        overlay: getComputedStyle(panes).getPropertyValue('--preview-overlay').trim(),
        previewPos: previewEl ? getComputedStyle(previewEl).position : null,
        stored: localStorage.getItem('studio-sidebar'),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })
  await expect(preview).toBeVisible()
  await expect.poll(async () => (await read()).previewPos).toBe('relative')
  await expect(desk).not.toHaveClass(/is-collapsed/)

  // 标准笔记本 1440 和 1400 仍四栏并排、平台栏展开。
  for (const width of [1440, 1400]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(async () => (await read()).content).toBe(width - 216)
    await expect(desk).not.toHaveClass(/is-collapsed/)
    await expect(list).toBeVisible()
    await expect.poll(async () => (await read()).previewPos).toBe('relative')
    await expect(toggle).toBeHidden()
  }

  // 1399：四栏放不下，平台栏先收成 72px 图标轨（容器回到 1327），预览继续并排、目录栏还在。
  await page.setViewportSize({ width: 1399, height: 900 })
  await expect.poll(async () => (await read()).content).toBe(1327)
  await expect(desk).toHaveClass(/is-collapsed/)
  expect((await read()).stored).toBeNull()
  await expect(list).toBeVisible()
  await expect(preview).toBeVisible()
  await expect.poll(async () => (await read()).previewPos).toBe('relative')
  await expect(toggle).toBeHidden()

  // 1256：容器正好 1184，预览仍并排；1255：预览先转右侧浮层，目录栏还在网格里。
  await page.setViewportSize({ width: 1256, height: 900 })
  await expect.poll(async () => (await read()).content).toBe(1184)
  await expect(desk).toHaveClass(/is-collapsed/)
  await expect.poll(async () => (await read()).previewPos).toBe('relative')
  await expect(list).toBeVisible()
  await page.setViewportSize({ width: 1255, height: 900 })
  await expect.poll(async () => (await read()).overlay).toBe('1')
  await expect.poll(async () => (await read()).previewPos).toBe('absolute')
  await expect(preview).toBeVisible()
  await expect(list).toBeVisible()
  await expect(toggle).toBeHidden()
  await expect.poll(async () => (await read()).content).toBe(1183)

  // 1112：目录栏仍在网格；1111：目录栏最后收成抽屉，开关出现。
  await page.setViewportSize({ width: 1112, height: 900 })
  await expect.poll(async () => (await read()).content).toBe(1040)
  await expect(list).toBeVisible()
  await expect(toggle).toBeHidden()
  await page.setViewportSize({ width: 1111, height: 900 })
  await expect.poll(async () => (await read()).content).toBe(1039)
  await expect(list).toBeHidden()
  await expect(toggle).toBeVisible()
  await expect.poll(async () => (await read()).previewPos).toBe('absolute')
  expect((await read()).overflow).toBe(0)

  // 拉回宽屏：平台栏恢复展开，预览和目录栏回到原位，自动收放没有改写手动偏好。
  await page.setViewportSize({ width: LAPTOP_VIEWPORT.width, height: 900 })
  await expect.poll(async () => (await read()).content).toBe(LAPTOP_VIEWPORT.width - 216)
  await expect(desk).not.toHaveClass(/is-collapsed/)
  await expect(list).toBeVisible()
  await expect(preview).toBeVisible()
  await expect.poll(async () => (await read()).previewPos).toBe('relative')
  expect((await read()).stored).toBeNull()
})

test('预览关闭时平台栏保持展开，手动收起偏好不被改写', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const desk = page.locator('.desk')
  const preview = page.locator('.pane-preview')
  await expect(preview).toBeVisible()

  // 1280 预览打开：先收平台栏，容器回到 1208，四栏仍并排。
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(desk).toHaveClass(/is-collapsed/)
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate((el) => getComputedStyle(el).position)).toBe('relative')
  await expect(page.locator('.pane-list')).toBeVisible()

  // 关闭预览：只剩三栏，平台栏恢复展开，1280 下目录栏还在网格里。
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(preview).toBeHidden()
  await expect(desk).not.toHaveClass(/is-collapsed/)
  await expect
    .poll(() =>
      page
        .locator('.desk-main')
        .evaluate((el) => Math.round(el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft))),
    )
    .toBe(1064)
  await expect(page.locator('.pane-list')).toBeVisible()
  await expect(page.locator('.pane-list-toggle')).toBeHidden()
  // 1280 页头宽度不足以用对称三列，切紧凑分栏后阶段、AI 成稿、复制全文和撤销重做都必须完整可见。
  await expect(page.locator('.ship-head')).not.toHaveClass(/is-folded/)
  await expect(page.getByRole('button', { name: '撤销' })).toBeVisible()
  const copyFits = await page.evaluate(() => {
    const lead = document.querySelector('.ship-head-lead') as HTMLElement | null
    const button = [...(lead?.querySelectorAll('button') ?? [])].find((node) => node.textContent?.includes('复制全文'))
    if (!lead || !button) return false
    const outer = lead.getBoundingClientRect()
    const inner = button.getBoundingClientRect()
    return inner.width > 0 && inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5
  })
  expect(copyFits).toBe(true)

  // 1100：目录栏最后收成抽屉；手动收起侧栏后拉宽也保留用户偏好。
  await page.setViewportSize({ width: DRAWER_VIEWPORT.width, height: 900 })
  await expect(page.locator('.pane-list')).toBeHidden()
  await expect(page.locator('.pane-list-toggle')).toBeVisible()
  await page.getByRole('button', { name: '收起侧栏' }).click()
  await expect(desk).toHaveClass(/is-collapsed/)
  expect(await page.evaluate(() => localStorage.getItem('studio-sidebar'))).toBe('collapsed')
  await page.setViewportSize({ width: THREE_PANE_VIEWPORT.width, height: 900 })
  await expect.poll(() => page.locator('.desk-main').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('72px')
  await expect(desk).toHaveClass(/is-collapsed/)
})

test('抽屉档目录开关与页头控件同中线，三栏开关图标同尺寸', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize(DRAWER_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const toggle = page.locator('.pane-list-toggle')
  await expect(toggle).toBeVisible()
  const geometry = () =>
    page.evaluate(() => {
      const rect = (el: Element | null) => {
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { x: r.x, y: r.y, w: r.width, h: r.height, cy: r.y + r.height / 2 }
      }
      const icon = (el: Element | null) => rect(el ? el.querySelector('svg') : null)
      const toggleEl = document.querySelector('.pane-list-toggle')
      const previewEl = document.querySelector('.desk-main button[aria-label="预览"]')
      const sidebarEl = document.querySelector('.desk-sidebar-toggle')
      return {
        head: rect(document.querySelector('.ship-head')),
        toggle: rect(toggleEl),
        toggleIcon: icon(toggleEl),
        status: rect(document.querySelector('.desk-main .status-picker-trigger')),
        preview: rect(previewEl),
        previewIcon: icon(previewEl),
        sidebar: rect(sidebarEl),
        sidebarIcon: icon(sidebarEl),
        spine: rect(document.querySelector('.channel-spine')),
        spineRow: rect(document.querySelector('.channel-spine-row')),
        kit: rect(document.querySelector('.channel-spine-kit')),
      }
    })
  const closed = await geometry()
  expect(closed.head?.h).toBe(52)
  expect(closed.toggle?.cy).toBeCloseTo(26, 1)
  expect(closed.status?.cy).toBeCloseTo(26, 1)
  expect(closed.preview?.cy).toBeCloseTo(26, 1)
  expect(closed.toggle!.x - closed.head!.x).toBeCloseTo(16, 1)
  expect(closed.toggle!.h).toBe(30)
  for (const icon of [closed.toggleIcon, closed.previewIcon, closed.sidebarIcon]) {
    expect(icon?.w).toBe(16)
    expect(icon?.h).toBe(16)
  }
  expect(closed.toggleIcon?.cy).toBeCloseTo(closed.head!.cy, 1)
  expect(closed.toggleIcon!.x + closed.toggleIcon!.w / 2).toBeCloseTo(closed.toggle!.x + closed.toggle!.w / 2, 1)
  expect(closed.sidebarIcon?.cy).toBeCloseTo(closed.sidebar!.cy, 1)

  // 打开列表抽屉：开关留在左上角，栏头与它同一条 52px 中线，标题退到开关右侧。
  await toggle.click()
  await expect(page.locator('.pane-list')).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(async () => (await geometry()).spine?.x).toBe(216)
  const opened = await geometry()
  expect(opened.spine?.h).toBe(52)
  expect(opened.spineRow?.cy).toBeCloseTo(opened.toggle!.cy, 1)
  expect(opened.kit!.x).toBeGreaterThanOrEqual(opened.toggle!.x + opened.toggle!.w + 2 - 0.1)
})

test('渠道资料 stage 保持旧 908 档：1280 并排、1100 上下分', async ({ page }) => {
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
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const preview = page.locator('.pane-preview')
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate((el) => getComputedStyle(el).position)).toBe('relative')

  await page.setViewportSize(DRAWER_VIEWPORT)
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate((el) => getComputedStyle(el).position)).toBe('absolute')
  await expect.poll(() => sheetWidth(page)).toBe(744)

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
  await expect.poll(() => sheetWidth(page)).toBe(744)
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
    expect(metrics.sheet.width).toBeCloseTo(744, 0)
  }

  await page.setViewportSize({ width: 1920, height: 1000 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const sheet = page.locator('.ship-column .body-edit')
  await expect(sheet).toBeVisible()
  const sheetWidth = async () => (await sheet.boundingBox())?.width ?? 0

  // 预览收起只把宽度还给编辑轨道，正文栏仍封在 744。
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.locator('.pane-preview')).toBeHidden()
  expect((await page.locator('.ship-column').boundingBox())?.width ?? 0).toBeGreaterThan(786)
  expect(await sheetWidth()).toBeCloseTo(744, 0)

  // 侧栏收起后工作区仍封顶 1716，正文栏不跟着拉长。
  await page.getByRole('button', { name: '收起侧栏' }).click()
  await expect(page.locator('.desk')).toHaveClass(/is-collapsed/)
  await expect.poll(() => page.locator('.desk-main').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('72px')
  expect((await page.locator('.desk-main').boundingBox())?.width ?? 0).toBeCloseTo(1716, 0)
  expect(await sheetWidth()).toBeCloseTo(744, 0)
})

test('正文滚动时工作台外层不发生纵向滚动或过度滚动', async ({ page }) => {
  await page.setViewportSize(LAPTOP_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await settleLaunch(page)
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
    await settleBox(page.locator('.panes'))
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
  for (const viewport of [{ width: 390, height: 844 }, { width: 1716, height: 200 }]) {
    await page.setViewportSize(viewport)
    await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.pane-doc')).toBeVisible()
    if (viewport.width === 390) {
      await expect(page.locator('.pane-list')).toBeHidden()
      await expect(page.locator('.pane-preview')).toBeHidden()
      await expect(page.locator('.ship-save-status')).toBeVisible()
      const head = await page.evaluate(() => {
        const save = document.querySelector('.ship-save-status')!.getBoundingClientRect()
        const actions = document.querySelector('.ship-head-actions')!.getBoundingClientRect()
        return { saveRight: save.right, actionsLeft: actions.left, actionsRight: actions.right, width: window.innerWidth }
      })
      expect(head.saveRight).toBeLessThanOrEqual(head.actionsLeft + 0.5)
      expect(head.actionsRight).toBeLessThanOrEqual(head.width + 0.5)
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

test('视频稿目录点击靠后字段保持该项高亮，正文栏与外层不被滚动', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize(LAPTOP_VIEWPORT)
  await page.goto('/douyin/films/01', { waitUntil: 'domcontentloaded' })
  await settleLaunch(page)
  const scroller = page.locator('.ship-scroll')
  await expect(scroller).toBeVisible()
  await expect.poll(() => scroller.evaluate((el) => el.scrollHeight > el.clientHeight + 2)).toBe(true)
  const read = () =>
    page.evaluate(() => {
      const scroll = document.querySelector<HTMLElement>('.ship-scroll')!
      const box = scroll.getBoundingClientRect()
      return {
        top: Math.round(scroll.scrollTop),
        max: Math.round(scroll.scrollHeight - scroll.clientHeight),
        box: [Math.round(box.top), Math.round(box.bottom)],
        columnTop: document.querySelector<HTMLElement>('.ship-column')!.scrollTop,
        paneTop: document.querySelector<HTMLElement>('.pane-doc-ship')!.scrollTop,
        mainTop: document.querySelector<HTMLElement>('.desk-main')!.scrollTop,
        windowY: window.scrollY,
      }
    })
  const insideScroller = (selector: string) =>
    page.evaluate((sel) => {
      const box = document.querySelector('.ship-scroll')!.getBoundingClientRect()
      const target = document.querySelector(sel)!.getBoundingClientRect()
      return target.top >= box.top - 1 && target.bottom <= box.bottom + 1
    }, selector)
  const before = await read()
  const outline = page.locator('.pick-list > li:has(a[aria-current="page"]) .pick-outline-list')
  const current = outline.locator('.pick-outline-item.is-current')

  for (const name of ['位置', '发布记录']) {
    await outline.getByRole('button', { name, exact: true }).click()
    await expect(current, name).toHaveText(name)
    const after = await read()
    expect(after.columnTop, name).toBe(0)
    expect(after.paneTop, name).toBe(0)
    expect(after.mainTop, name).toBe(0)
    expect(after.windowY, name).toBe(0)
    expect(after.box, name).toEqual(before.box)
    expect(after.top, name).toBeGreaterThan(0)
  }

  // 位置贴近底部时，正文滚动区只滚到自己的极限，位置字段仍在编辑区可视范围内。
  await outline.getByRole('button', { name: '位置', exact: true }).click()
  await expect(current).toHaveText('位置')
  expect((await read()).top).toBe((await read()).max)
  expect(await insideScroller('[data-edit="field.meta.location"]')).toBe(true)
  await outline.getByRole('button', { name: '封面', exact: true }).click()
  await expect(current).toHaveText('封面')
  expect(await insideScroller('[data-edit="field.meta.cover"]')).toBe(true)
})

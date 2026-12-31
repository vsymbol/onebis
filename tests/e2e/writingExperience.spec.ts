import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Browser, type Route } from '@playwright/test'
import { e2eContentRoot } from './contentRootPath.ts'
import { e2eOrigin } from './origin.ts'
import { deskFetch, deskStorageState } from './deskAuth.ts'
import { OUTBOX_LINES, outboxRoute } from '../../src/core/outboxRoutes.ts'
import { isBlockLine, VIDEO_LINES } from '../../src/core/kindBase.ts'
import { LINE_OUTLETS, manuscriptApiOfLine, type StudioLine } from '../../src/core/ship.ts'
import { copyOf } from '../../web/src/lib/copy/index.ts'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'

test.describe.configure({ mode: 'serial' })

const createdLiveItems: { api: string; id: string }[] = []

async function freshDraftContext(browser: Browser) {
  const context = await browser!.newContext({ locale: 'zh-CN', storageState: deskStorageState() })
  await context.addInitScript(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('onebis-draft:')) localStorage.removeItem(key)
    }
  })
  return context
}

test.afterEach(async ({ request }) => {
  const origin = e2eOrigin()
  for (const item of createdLiveItems.splice(0)) {
    await request.delete(`${origin}${item.api}/${encodeURIComponent(item.id)}`, { headers: { origin } }).catch(() => undefined)
  }
})

test('保存状态写在页头，展开能看到上次保存时间与文件位置', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const status = page.locator('.ship-head-center .ship-save-status')
  await expect(status).toBeVisible()
  await expect(status).toContainText('已保存')
  await expect(status.locator('svg.ship-save-check')).toHaveCount(1)
  await expect(status.locator('.ship-save-chip')).toHaveText('已保存')
  const undo = page.getByRole('button', { name: '撤销' })
  const undoBox = await undo.boundingBox()
  const version = page.getByRole('button', { name: '版本' })
  const versionBox = await version.boundingBox()
  const statusBox = await status.boundingBox()
  expect(undoBox).toBeTruthy()
  expect(versionBox).toBeTruthy()
  expect(statusBox).toBeTruthy()
  expect(versionBox!.x).toBeGreaterThan(undoBox!.x)
  expect(statusBox!.x).toBeGreaterThan(versionBox!.x + versionBox!.width - 1)
  expect(Math.abs(statusBox!.height - versionBox!.height)).toBeLessThan(1)
  const stageSize = await page.locator('button.status-picker-trigger').evaluate((el) => getComputedStyle(el).fontSize)
  const statusSize = await status.evaluate((el) => getComputedStyle(el).fontSize)
  expect(statusSize).toBe(stageSize)
  await expect(status).toHaveText('已保存')
  await expect(status.locator('.ship-save-meta')).toHaveCount(0)
  const chipColor = await status.locator('.ship-save-chip').evaluate((el) => getComputedStyle(el).color)
  const versionColor = await version.evaluate((el) => getComputedStyle(el).color)
  expect(chipColor).toBe(versionColor)
  const stageBtn = page.locator('button.status-picker-trigger')
  const savedBefore = {
    stage: await stageBtn.boundingBox(),
    history: await page.locator('.ship-head-center .ship-history').boundingBox(),
    status: statusBox,
  }
  await status.evaluate((el) => {
    const chip = el.querySelector('.ship-save-chip')
    if (chip) chip.textContent = '保存中'
    const icon = document.createElement('span')
    icon.className = 'ship-save-icon'
    icon.setAttribute('aria-hidden', 'true')
    el.append(icon)
  })
  const savedAfter = {
    stage: await stageBtn.boundingBox(),
    history: await page.locator('.ship-head-center .ship-history').boundingBox(),
    status: await status.boundingBox(),
  }
  expect(Math.abs(savedBefore.stage!.x - savedAfter.stage!.x)).toBeLessThan(1)
  expect(Math.abs(savedBefore.stage!.width - savedAfter.stage!.width)).toBeLessThan(1)
  expect(Math.abs(savedBefore.history!.x - savedAfter.history!.x)).toBeLessThan(1)
  expect(Math.abs(savedBefore.status!.width - savedAfter.status!.width)).toBeLessThan(1)
  const title = page.locator('.ship-title')
  await title.fill(`${await title.inputValue()}。`)
  const saved = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().includes('/api/articles/') && res.ok(),
  )
  await saved
  await expect(status).toContainText('已保存')
  await status.click()
  const detail = page.getByRole('dialog', { name: '保存状态' })
  await expect(detail).toBeVisible()
  await expect(detail).not.toContainText('本机内容根')
  await expect(detail).toContainText('上次保存')
  await expect(detail).toContainText('content.json')
  await expect(detail.getByRole('button', { name: '查看版本' })).toHaveCount(0)
  await page.evaluate(() => {
    const el = document.querySelector('.ship-title')
    if (!(el instanceof HTMLTextAreaElement)) return
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    setter?.call(el, `${el.value}。`)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const savedNow = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().includes('/api/articles/') && res.ok(),
  )
  await detail.getByRole('button', { name: '立即保存' }).click()
  await savedNow
  await expect(status).toContainText('已保存')
  await page.keyboard.press('Escape')
  const stage = page.getByRole('combobox', { name: /^阶段 / })
  const copyBtn = page.locator('.ship-head-lead').getByRole('button', { name: '复制全文' })
  const stats = page.locator('.ship-statusbar [data-body-stats]')
  const preview = page.locator('.ship-head-actions').getByRole('button', { name: '预览' })
  await expect(copyBtn).toBeVisible()
  await expect(stats).toBeVisible()
  await expect(stats).toContainText('约')
  await expect(stats).not.toContainText('今日')
  await expect(page.locator('.ship-head-actions [data-body-stats]')).toHaveCount(0)
  await expect(page.locator('.ship-scroll [data-body-stats]')).toHaveCount(0)
  const stageBox = await stage.boundingBox()
  const copyBox = await copyBtn.boundingBox()
  const previewBox = await preview.boundingBox()
  expect(stageBox).toBeTruthy()
  expect(copyBox).toBeTruthy()
  expect(previewBox).toBeTruthy()
  expect(copyBox!.x).toBeGreaterThan(stageBox!.x + stageBox!.width - 1)
  const scroll = page.locator('.ship-scroll')
  const scrollBox = await scroll.boundingBox()
  const before = await stats.boundingBox()
  expect(scrollBox).toBeTruthy()
  expect(before).toBeTruthy()
  expect(before!.y).toBeGreaterThanOrEqual(scrollBox!.y + scrollBox!.height - 1)
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  const after = await stats.boundingBox()
  expect(after).toBeTruthy()
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(1)
})

test('图片稿和视频稿的计数都跟在左侧小节名下方，不在顶栏或状态栏重复', async ({ page }) => {
  await page.goto('/xiaohongshu/notes/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.ship-head-actions [data-body-stats]')).toHaveCount(0)
  const imageCounts = page.locator('.ship-scroll .body-card-name .body-stats')
  await expect(imageCounts).toHaveCount(3)
  await expect(imageCounts.first()).toHaveText(/\/ 9$/)
  await expect(page.locator('.ship-scroll .body-card-actions .body-stats')).toHaveCount(0)
  await expect(page.locator('.publish-info-row-count')).toHaveText(/\d+ \/ 5$/)
  await expect(page.locator('.ship-head-lead').getByRole('button', { name: '复制全文' })).toBeVisible()
  await expect(page.locator('.ship-statusbar [data-body-stats]')).toContainText('字')
  await expect(page.locator('.ship-scroll [data-body-stats]')).toHaveCount(0)
  await page.evaluate(() => {
    const root = document.querySelector('.ship-head-stage')
    document.documentElement.dataset.stageBadge = root?.querySelector('.status-badge') ? '1' : '0'
    if (!root) return
    const see = () => {
      if (root.querySelector('.status-badge')) document.documentElement.dataset.stageBadge = '1'
    }
    new MutationObserver(see).observe(root, { childList: true, subtree: true })
  })
  const title = page.locator('.ship-title')
  const original = await title.inputValue()
  await expect(page.getByText('正在读取操作记录')).toHaveCount(0)
  const savedRows = page.locator('.activity-row')
  const savedBefore = await savedRows.count()
  const card = page.locator('.ship-scroll .body-card').first()
  const cardBefore = await card.boundingBox()
  await title.fill(`${original}。`)
  await page.waitForResponse((res) => res.request().method() === 'PATCH' && res.ok())
  await expect(page.locator('.ship-save-chip')).toContainText('已保存')
  await expect(savedRows).toHaveCount(savedBefore)
  await expect(page.locator('.ship-scroll .watermark, .ship-column .revision-banner')).toHaveCount(0)
  const cardAfter = await card.boundingBox()
  expect(cardBefore).toBeTruthy()
  expect(cardAfter).toBeTruthy()
  expect(Math.abs(cardAfter!.y - cardBefore!.y)).toBeLessThan(1)
  expect(await page.evaluate(() => document.documentElement.dataset.stageBadge)).toBe('0')
  await expect(page.getByRole('combobox', { name: /^阶段 / })).toBeVisible()
  await title.fill(original)
  await page.waitForResponse((res) => res.request().method() === 'PATCH' && res.ok())

  await page.goto('/douyin/films/01', { waitUntil: 'domcontentloaded' })
  const captionCard = page.locator('.ship-scroll .body-card').filter({ has: page.getByRole('textbox', { name: '发布说明', exact: true }) })
  const captionCount = captionCard.locator('.body-card-name .body-stats')
  await expect(page.locator('.ship-scroll .body-stats')).toHaveCount(1)
  await expect(captionCount).toHaveText(/^\d+ \/ 1000$/)
  await expect(captionCard).not.toContainText('这是发布后显示的说明')
  await expect(page.locator('.caption-foot')).toHaveCount(0)
  // 输入框独占槽位，字数不再作为槽位里的第二个 flex 子元素挤窄正文。
  await expect(captionCard.locator('.body-field-slot .body-stats')).toHaveCount(0)
  const slotBox = await captionCard.locator('.body-field-slot').boundingBox()
  const inputBox = await captionCard.locator('.body-field-slot textarea').boundingBox()
  expect(slotBox && inputBox && Math.abs(slotBox.width - inputBox.width)).toBeLessThan(1)
  await expect(page.locator('[data-body-stats]')).toHaveCount(0)
  await expect(page.locator('.ship-statusbar')).toHaveCount(0)
  await expect(page.locator('.ship-head-lead').getByRole('button', { name: '复制全文' })).toBeVisible()
  await expect(page.locator('.ship-scroll [data-body-stats]')).toHaveCount(0)
})

test('图片稿没有配图、视频稿没有视频时，中栏和右栏都给可操作的入口', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/xiaohongshu/notes/01', { waitUntil: 'domcontentloaded' })
  const imageEmpty = page.locator('.body-edit .body-empty')
  await expect(imageEmpty).toContainText('暂无配图')
  await expect(page.locator('.pane-doc').getByRole('button', { name: '添加配图' })).toBeVisible()
  await expect(page.locator('.pane-preview .preview-image-empty')).toContainText('配图')

  await page.goto('/douyin/films/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-doc').getByRole('button', { name: '选择视频' })).toBeVisible()
  await expect(page.locator('.pane-preview').getByRole('button', { name: '选择视频' })).toBeVisible()
  await expect(page.locator('.film-phone-empty')).toContainText('还没有视频')
})

test('当前稿查找条能定位并替换正文', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const field = page.locator('.body-card-paragraph textarea.body-grow').first()
  const original = await field.inputValue()
  const needle = `查找替换样例${Date.now()}`
  await field.fill(`${original}${needle}`)
  await page.keyboard.press('Meta+f')
  const bar = page.locator('.find-bar')
  await expect(bar).toBeVisible()
  await bar.locator('.find-bar-input').first().fill(needle)
  await expect(bar.locator('.find-bar-count')).toContainText('1 / 1')
  await page.keyboard.press('Alt+Meta+f')
  await bar.locator('.find-bar-row.is-replace .find-bar-input').fill('替换后样例')
  await bar.locator('.find-bar-action').first().click()
  await expect(field).toHaveValue(`${original}替换后样例`)
  await field.focus()
  await page.keyboard.press('Meta+z')
  await expect(field).toHaveValue(`${original}${needle}`)
  await field.fill(original)
  await field.blur()
  await page.keyboard.press('Escape')
})

test('跨稿搜索是独立浮层，命中薄染，Enter 打开稿件并定位', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '今日', exact: true })).toBeVisible()
  await page.keyboard.press('Shift+Meta+f')
  const dialog = page.getByRole('dialog', { name: '搜索稿件' })
  await expect(dialog).toBeVisible()
  await dialog.locator('.search-overlay-input').fill('规定')
  await expect(dialog.locator('.search-hit').first()).toBeVisible()
  await dialog.locator('.search-overlay-input').press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(page).not.toHaveURL(/\/$/)
  await expect(page.locator('.find-bar')).toBeVisible()
  await expect(page.locator('.find-bar-input').first()).toHaveValue('规定')
})

test('⌘K Z 进入专注：只静态虚化左右两侧，中栏不重绘，按一次 Esc 退出', { tag: '@smoke' }, async ({ page }) => {
  // 专注态虚化只在默认动效偏好下渲染；减弱动态会去掉 filter，按真实效果验证。
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.ship-title')).toBeVisible()
  const previewToggle = page.locator('.ship-head-actions').getByRole('button', { name: '预览' })
  if ((await previewToggle.getAttribute('aria-expanded')) !== 'true') await previewToggle.click()
  await expect(page.locator('.pane-preview')).toBeVisible()
  await expect(page.locator('.pane-list')).toBeVisible()
  const listWidth = (await page.locator('.pane-list').boundingBox())?.width ?? 0
  const previewWidth = (await page.locator('.pane-preview').boundingBox())?.width ?? 0
  const columnBefore = await page.locator('.ship-column').boundingBox()

  await page.keyboard.press('Meta+k')
  await page.keyboard.press('z')
  const desk = page.locator('.desk.is-focus')
  await expect(desk).toBeVisible()
  // 命令面板退场期间仍登记为模态浮层，Esc 会先让给浮层；等它真正卸载后再测专注态的 Esc。
  await expect(page.locator('.cmd-palette')).toHaveCount(0)
  // 专注模式只有虚化：没有底部浮层、偏好开关或打字机滚动。
  await expect(page.locator('.focus-bar')).toHaveCount(0)
  await expect(page.locator('.desk.is-typewriter')).toHaveCount(0)
  await expect(page.locator('[data-focus-current]')).toHaveCount(0)

  // 三栏布局原样保留：列表和预览不收拢、不隐藏，只静态虚化淡出。
  for (const selector of ['.desk-sidebar', '.pane-list', '.pane-preview']) {
    const panel = page.locator(selector)
    await expect(panel).toBeVisible()
    await expect(panel).toHaveCSS('opacity', '0.14')
    await expect(panel).toHaveCSS('filter', 'blur(4px) saturate(0.7)')
    await expect(panel).toHaveCSS('pointer-events', 'none')
  }
  const masks = await page.evaluate(() => {
    const mask = (selector: string) => {
      const el = document.querySelector(selector)
      return el instanceof HTMLElement ? getComputedStyle(el).maskImage : ''
    }
    return { sidebar: mask('.desk-sidebar'), list: mask('.pane-list'), preview: mask('.pane-preview') }
  })
  expect(masks.sidebar).toBe('none')
  expect(masks.list).not.toBe('none')
  expect(masks.preview).not.toBe('none')
  expect(masks.list).not.toBe(masks.preview)

  const listAfter = (await page.locator('.pane-list').boundingBox())?.width ?? 0
  const previewAfter = (await page.locator('.pane-preview').boundingBox())?.width ?? 0
  expect(Math.abs(listAfter - listWidth)).toBeLessThanOrEqual(1)
  expect(Math.abs(previewAfter - previewWidth)).toBeLessThanOrEqual(1)

  // 中栏不重绘：不缩放、不位移、不加阴影或动画，正文卡片不淡化也不模糊。
  const doc = page.locator('.pane-doc-ship')
  await expect(doc).toHaveCSS('filter', 'none')
  const columnAfter = await page.locator('.ship-column').boundingBox()
  expect(Math.abs((columnAfter?.x ?? 0) - (columnBefore?.x ?? 0))).toBeLessThanOrEqual(0.5)
  expect(Math.abs((columnAfter?.y ?? 0) - (columnBefore?.y ?? 0))).toBeLessThanOrEqual(0.5)
  expect(Math.abs((columnAfter?.width ?? 0) - (columnBefore?.width ?? 0))).toBeLessThanOrEqual(0.5)
  expect(Math.abs((columnAfter?.height ?? 0) - (columnBefore?.height ?? 0))).toBeLessThanOrEqual(0.5)
  const docStyle = await doc.evaluate((el) => {
    const style = getComputedStyle(el)
    const animations = el.getAnimations().filter((animation) => animation.timeline === document.timeline && animation.playState === 'running').length
    return { transform: style.transform, scale: style.scale, boxShadow: style.boxShadow, animations }
  })
  expect(docStyle.transform).toBe('none')
  expect(docStyle.scale).toBe('none')
  expect(docStyle.boxShadow).toBe('none')
  expect(docStyle.animations).toBe(0)
  // 正文列不新增时间轴动画；滚动渐隐绑定滚动时间轴，顶栏保存图标的入场不属于正文列。
  const columnAnimations = await page.locator('.ship-column').evaluate((el) => el.getAnimations({ subtree: true }).filter((animation) => animation.timeline === document.timeline && animation.playState === 'running').length)
  expect(columnAnimations).toBe(0)
  await expect(page.locator('.ship-scroll .body-card[data-kind]').first()).toHaveCSS('opacity', '1')
  await expect(page.locator('.ship-scroll .body-card[data-kind]').nth(1)).toHaveCSS('opacity', '1')
  await expect(page.locator('.ship-head-stage')).toBeVisible()
  await expect(page.locator('.ship-head-center .ship-save-status')).toBeVisible()

  // 顶栏专注按钮在专注态显示为退出。
  const headerFocus = page.locator('.ship-head-actions').getByRole('button', { name: '退出专注模式' })
  await expect(headerFocus).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press('Escape')
  await expect(page.locator('.desk.is-focus')).toHaveCount(0)
  await expect(page.locator('.desk-sidebar')).toHaveCSS('opacity', '1')
  await expect(page.locator('.desk-sidebar')).toHaveCSS('filter', 'none')
  await expect(page.locator('.pane-list')).toHaveCSS('filter', 'none')
  await expect(page.locator('.pane-preview')).toHaveCSS('filter', 'none')
  expect(await page.locator('.pane-list').evaluate((el) => getComputedStyle(el).maskImage)).toBe('none')
  expect(await page.locator('.pane-preview').evaluate((el) => getComputedStyle(el).maskImage)).toBe('none')
})

test('正文栏顶栏的专注按钮进入专注，再点一次退出', async ({ page }) => {
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.ship-title')).toBeVisible()
  const focusButton = page.locator('.ship-head-actions').getByRole('button', { name: '进入专注模式' })
  await expect(focusButton).toBeVisible()
  await focusButton.click()
  await expect(page.locator('.desk.is-focus')).toBeVisible()
  await expect(page.locator('.focus-bar')).toHaveCount(0)
  const exitButton = page.locator('.ship-head-actions').getByRole('button', { name: '退出专注模式' })
  await expect(exitButton).toHaveAttribute('aria-pressed', 'true')
  await exitButton.click()
  await expect(page.locator('.desk.is-focus')).toHaveCount(0)
})

for (const scenario of [
  { name: '公众号', path: '/wechat/articles/01', api: '/api/articles/01' },
  { name: '小红书', path: '/xiaohongshu/notes/01', api: '/api/xiaohongshu/01' },
  { name: '抖音', path: '/douyin/films/01', api: '/api/douyin/01' },
]) {
  test(`连续编辑时，${scenario.name}排队保存使用上一次成功写入的新修订号`, async ({ page }) => {
    await page.goto(scenario.path, { waitUntil: 'domcontentloaded' })
    const title = page.locator('textarea[data-edit="head.title"]').first()
    await expect(title).toBeVisible()

    let firstRoute: Route | null = null
    let releaseFirst: () => void = () => {}
    const firstHeld = new Promise<void>((resolve) => { releaseFirst = resolve })
    const revisions: string[] = []
    const responses: number[] = []
    page.on('response', (res) => {
      if (res.request().method() === 'PATCH' && res.url().includes(scenario.api)) responses.push(res.status())
    })
    await page.route(`**${scenario.api}`, async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue()
      revisions.push((route.request().postDataJSON() as { expectedRevision: string }).expectedRevision)
      if (!firstRoute) {
        firstRoute = route
        await firstHeld
      }
      await route.continue()
    })

    await title.fill('保存队列标题一')
    await expect.poll(() => firstRoute !== null).toBe(true)
    await title.fill(`${await title.inputValue()}第二次`)
    await page.keyboard.press('Meta+s')
    releaseFirst()

    await expect.poll(() => responses.length).toBe(2)
    await expect.poll(() => responses).toEqual([200, 200])
    expect(new Set(revisions).size).toBe(2)
    await expect(page.locator('.ship-save-status .ship-save-chip')).toHaveText('已保存')
  })

  test(`外部修改${scenario.name}稿件时保留我的，解除冲突后可以再次保存`, async ({ page }) => {
    await page.goto(scenario.path, { waitUntil: 'domcontentloaded' })
    const title = page.locator('textarea[data-edit="head.title"]').first()
    await expect(title).toBeVisible()
    const origin = new URL(page.url()).origin
    const initial = await (await deskFetch(`${origin}${scenario.api}`)).json() as { revision: string }

    let firstRoute: Route | null = null
    let releaseFirst: () => void = () => {}
    const firstHeld = new Promise<void>((resolve) => { releaseFirst = resolve })
    await page.route(`**${scenario.api}`, async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue()
      if (!firstRoute) {
        firstRoute = route
        await firstHeld
      }
      await route.continue()
    })

    await title.fill('冲突时保留本地标题')
    await expect.poll(() => firstRoute !== null).toBe(true)
    if (scenario.name === '公众号') {
      const body = page.locator('.body-card-paragraph textarea.body-grow').first()
      await body.fill(`${await body.inputValue()}本地正文保留`)
    } else if (scenario.name === '小红书') {
      const body = page.locator('textarea[data-edit="field.body"], [data-edit="field.body"] textarea').first()
      await body.fill(`${await body.inputValue()}本地正文保留`)
    } else {
      const caption = page.locator('textarea[data-edit="field.caption"]').first()
      await caption.fill(`${await caption.inputValue()}本地说明保留`)
    }
    const external = await deskFetch(`${origin}${scenario.api}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ title: '外部修改的标题', expectedRevision: initial.revision }),
    })
    expect(external.status).toBe(200)
    const conflictResponse = page.waitForResponse(
      (res) => res.request().method() === 'PATCH' && res.url().includes(scenario.api) && res.status() === 409,
    )
    releaseFirst()
    await conflictResponse
    const status = page.locator('.ship-save-status')
    await expect(status.locator('.ship-save-chip')).toHaveText('这篇稿件已在其他地方更新')

    const retrySave = page.waitForResponse(
      (res) => res.request().method() === 'PATCH' && res.url().includes(scenario.api) && res.status() === 200,
    )
    await status.click()
    const dialog = page.getByRole('dialog', { name: '保存状态' })
    await dialog.getByRole('button', { name: '保留我的内容', exact: true }).click()
    await expect(dialog).toHaveCount(0)

    await retrySave
    await expect(status.locator('.ship-save-chip')).toHaveText('已保存')
    const retryPatch = await retrySave.then((res) => res.request().postDataJSON() as Record<string, unknown>)
    expect(retryPatch.title).toBe('冲突时保留本地标题')
    if (scenario.name === '公众号') {
      expect(Array.isArray(retryPatch.blocks)).toBe(true)
      expect(retryPatch.blockEdit).toBeUndefined()
    } else if (scenario.name === '小红书') {
      expect(typeof retryPatch.body).toBe('string')
      expect(Array.isArray(retryPatch.topics)).toBe(true)
    } else {
      expect(typeof retryPatch.caption).toBe('string')
      expect(retryPatch.video).toBe('')
    }
  })
}

for (const scenario of [
  {
    name: '即刻',
    path: '/jike/posts/01',
    api: '/api/jike/01',
    patch: { title: '远端标题', segments: [{ type: 'text', text: '远端正文' }, { type: 'topic', topic: '远端话题' }] },
  },
  {
    name: '抖音',
    path: '/douyin/films/01',
    api: '/api/douyin/01',
    patch: { title: '远端标题', caption: '远端说明', video: 'remote.mp4' },
  },
  {
    name: '小红书',
    path: '/xiaohongshu/notes/01',
    api: '/api/xiaohongshu/01',
    patch: { title: '远端标题', body: '远端正文', topics: ['远端话题'] },
  },
]) {
  test(`载入外部修改的${scenario.name}稿件时，完整替换本机字段并解除冲突`, async ({ page }) => {
    await page.goto(scenario.path, { waitUntil: 'domcontentloaded' })
    const origin = new URL(page.url()).origin
    const title = page.locator('.ship-scroll textarea[data-edit="head.title"]')
    await expect(title).toBeVisible()
    const initial = await (await deskFetch(`${origin}${scenario.api}`)).json() as { revision: string }

    let releaseFirst: () => void = () => {}
    const firstHeld = new Promise<void>((resolve) => { releaseFirst = resolve })
    let first = true
    await page.route(`**${scenario.api}`, async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue()
      if (first) {
        first = false
        await firstHeld
      }
      await route.continue()
    })

    await title.fill('等待外部版本时的本机标题')
    await page.keyboard.press('Meta+s')
    await expect.poll(() => first).toBe(false)
    const external = await deskFetch(`${origin}${scenario.api}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ ...scenario.patch, expectedRevision: initial.revision }),
    })
    expect(external.status).toBe(200)
    const conflictResponse = page.waitForResponse(
      (res) => res.request().method() === 'PATCH' && res.url().includes(scenario.api) && res.status() === 409,
    )
    releaseFirst()
    await conflictResponse

    const status = page.locator('.ship-save-status')
    await status.click()
    const dialog = page.getByRole('dialog', { name: '保存状态' })
    await dialog.getByRole('button', { name: '载入更新内容', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(title).toHaveValue('远端标题')
    if (scenario.name === '抖音') {
      await expect(page.locator('.video-frame video')).toHaveAttribute('src', /remote\.mp4$/)
      await expect(page.getByRole('textbox', { name: '发布说明' })).toHaveValue('远端说明')
    } else if (scenario.name === '即刻') {
      await expect(page.getByRole('textbox', { name: '文字 1', exact: true })).toHaveValue('远端正文')
      await expect(page.getByRole('textbox', { name: '话题 2', exact: true })).toHaveValue('远端话题')
      await expect(page.locator('[data-platform="jike"][data-preview-scene="detail"]')).toContainText('#远端话题')
    } else {
      await expect(page.getByRole('textbox', { name: '正文' })).toHaveValue('远端正文')
      await expect(page.locator('.topic-chip')).toContainText('远端话题')
    }
    await expect(status.locator('.ship-save-chip')).toHaveText('已保存')

    const stageResponse = page.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes(`${scenario.api}/stage`) && res.status() === 200,
    )
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('studio-desk', { detail: 'review' })))
    const response = await stageResponse
    const stagePatch = response.request().postDataJSON() as { expectedRevision: string }
    const detail = await (await deskFetch(`${origin}${scenario.api}`)).json() as { revision: string }
    expect(stagePatch.expectedRevision).toBe(detail.revision)
  })
}

test('外部修改与本地未保存字段不同时，自动合并并按新修订号保存', async ({ page }) => {
  await page.goto('/xiaohongshu/notes/01', { waitUntil: 'domcontentloaded' })
  const origin = new URL(page.url()).origin
  const title = page.locator('textarea[data-edit="head.title"]').first()
  const body = page.locator('textarea[data-edit="field.body"], [data-edit="field.body"] textarea').first()
  await expect(body).toBeVisible()
  const initial = await (await deskFetch(`${origin}/api/xiaohongshu/01`)).json() as { revision: string }
  const localBody = `${await body.inputValue()}本地待合并正文`
  await body.fill(localBody)

  const mergedSave = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().includes('/api/xiaohongshu/01') && res.status() === 200,
  )
  const external = await deskFetch(`${origin}/api/xiaohongshu/01`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ title: 'MCP 改的新标题', expectedRevision: initial.revision }),
  })
  expect(external.status).toBe(200)
  await mergedSave

  await expect(title).toHaveValue('MCP 改的新标题')
  await expect(body).toHaveValue(localBody)
  await expect(page.locator('.ship-save-conflict')).toHaveCount(0)
  const detail = await (await deskFetch(`${origin}/api/xiaohongshu/01`)).json() as { title: string; body: string }
  expect(detail.title).toBe('MCP 改的新标题')
  expect(detail.body).toBe(localBody)
})

test('双方修改同一标题时仍显示差异，不自动覆盖', async ({ page }) => {
  await page.goto('/xiaohongshu/notes/01', { waitUntil: 'domcontentloaded' })
  const origin = new URL(page.url()).origin
  const title = page.locator('textarea[data-edit="head.title"]').first()
  await expect(title).toBeVisible()
  const initial = await (await deskFetch(`${origin}/api/xiaohongshu/01`)).json() as { revision: string }
  await title.fill('本地同字段标题')
  const external = await deskFetch(`${origin}/api/xiaohongshu/01`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ title: 'MCP 同字段标题', expectedRevision: initial.revision }),
  })
  expect(external.status).toBe(200)
  const status = page.locator('.ship-save-status')
  await expect(status).toContainText('这篇稿件已在其他地方更新')
  await status.click()
  await expect(page.getByRole('button', { name: '保留我的内容', exact: true })).toBeVisible()
  await expect(title).toHaveValue('本地同字段标题')
})

test('公众号不同正文块的外部修改自动合并，同块修改仍提示', async ({ page }) => {
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const origin = new URL(page.url()).origin
  const first = page.locator('textarea.body-grow[data-edit="0"]').first()
  await expect(first).toBeVisible()
  const initial = await (await deskFetch(`${origin}/api/articles/01`)).json() as {
    revision: string
    blocks: Array<{ type: string; text?: string }>
  }
  const paragraphIndexes = initial.blocks.flatMap((block, index) => block.type === 'paragraph' ? [index] : [])
  expect(paragraphIndexes.length).toBeGreaterThanOrEqual(3)
  const localIndex = paragraphIndexes[1]
  const remoteIndex = paragraphIndexes[2]
  const localField = page.locator(`textarea.body-grow[data-edit="${localIndex}"]`).first()
  const localText = `${await localField.inputValue()}本地第二块修改`
  await localField.fill(localText)

  const remoteBlocks = structuredClone(initial.blocks)
  remoteBlocks[remoteIndex] = { ...remoteBlocks[remoteIndex], text: `${remoteBlocks[remoteIndex].text ?? ''}MCP 第三块修改` }
  const mergedSave = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().includes('/api/articles/01') && res.status() === 200,
  )
  const external = await deskFetch(`${origin}/api/articles/01`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ blocks: remoteBlocks, expectedRevision: initial.revision }),
  })
  expect(external.status).toBe(200)
  await mergedSave

  const remoteField = page.locator(`textarea.body-grow[data-edit="${remoteIndex}"]`).first()
  await expect(localField).toHaveValue(localText)
  await expect(remoteField).toHaveValue(String(remoteBlocks[remoteIndex].text))
  await expect(page.locator('.ship-save-conflict')).toHaveCount(0)
  const detail = await (await deskFetch(`${origin}/api/articles/01`)).json() as {
    blocks: Array<{ type: string; text?: string }>
  }
  expect(detail.blocks[localIndex].text).toBe(localText)
  expect(detail.blocks[remoteIndex].text).toBe(remoteBlocks[remoteIndex].text)
})

test('首次打开稿件页不回放历史删除事件', async ({ page, request }) => {
  const origin = e2eOrigin()
  const created = await request.post(`${origin}/api/xiaohongshu`, { data: {}, headers: { origin } })
  expect(created.ok()).toBe(true)
  const draft = await created.json() as { id: string }
  const deleted = await request.delete(`${origin}/api/xiaohongshu/${draft.id}`, { headers: { origin } })
  expect(deleted.ok()).toBe(true)

  await page.goto('/xiaohongshu/notes/01', { waitUntil: 'domcontentloaded' })
  const title = page.getByLabel('标题', { exact: true })
  await expect(title).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.pane-doc')).toBeVisible()
  await expect.poll(async () => {
    const response = await request.get(`${origin}/api/xiaohongshu/01`)
    return response.status()
  }).toBe(200)
})

test('SSE 断线期间的外部修改在重连后补拉到当前稿', { tag: '@smoke' }, async ({ page }) => {
  let offline = true
  let aborted = 0
  await page.route('**/api/events', async (route) => {
    if (offline) {
      aborted += 1
      await route.abort('failed')
    } else await route.continue()
  })
  await page.goto('/xiaohongshu/notes/01', { waitUntil: 'domcontentloaded' })
  const origin = new URL(page.url()).origin
  const title = page.locator('textarea[data-edit="head.title"]').first()
  await expect(title).toBeVisible()
  const initial = await (await deskFetch(`${origin}/api/xiaohongshu/01`)).json() as { revision: string }

  // 等初始 SSE 连接确实被断开，再制造断线期间的外部修改。
  await expect.poll(() => aborted).toBeGreaterThan(0)
  const external = await deskFetch(`${origin}/api/xiaohongshu/01`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ title: '断线期间的 MCP 修改', expectedRevision: initial.revision }),
  })
  expect(external.status).toBe(200)
  await expect(title).not.toHaveValue('断线期间的 MCP 修改')
  offline = false
  await expect(title).toHaveValue('断线期间的 MCP 修改', { timeout: 15000 })
})

test('阶段切换先保存当前草稿，并使用刚返回的修订号', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/douyin/films/01', { waitUntil: 'domcontentloaded' })
  const origin = new URL(page.url()).origin
  const title = page.locator('textarea[data-edit="head.title"]').first()
  await expect(title).toBeVisible()

  let releasePatch: () => void = () => {}
  const patchHeld = new Promise<void>((resolve) => { releasePatch = resolve })
  const patches: { expectedRevision: string; title?: string }[] = []
  const stages: { expectedRevision: string; stage: string }[] = []
  await page.route('**/api/douyin/01', async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue()
    const body = route.request().postDataJSON() as { expectedRevision: string; title?: string }
    patches.push(body)
    if (patches.length === 1) await patchHeld
    await route.continue()
  })
  await page.route('**/api/douyin/01/stage', async (route) => {
    const body = route.request().postDataJSON() as { expectedRevision: string; stage: string }
    stages.push(body)
    await route.continue()
  })

  await title.fill('阶段切换前先保存标题')
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('studio-desk', { detail: 'review' })))
  await expect.poll(() => patches.length).toBe(1)
  await expect.poll(() => stages.length).toBe(0)
  releasePatch()

  await expect.poll(() => stages.length).toBe(1)
  const detail = await (await deskFetch(`${origin}/api/douyin/01`)).json() as { revision: string; stage: string }
  expect(stages[0].expectedRevision).toBe(detail.revision)
  expect(stages[0].stage).toBe('review')
  expect(patches[0].title).toBe('阶段切换前先保存标题')
  await expect(page.getByRole('combobox', { name: '阶段 审校' })).toBeVisible()
})

test('阶段操作失败后，正文自动保存成功不会让重试丢失阶段操作', async ({ page }) => {
  await page.goto('/douyin/films/01', { waitUntil: 'domcontentloaded' })
  const title = page.locator('textarea[data-edit="head.title"]').first()
  await expect(title).toBeVisible()

  let stageCalls = 0
  await page.route('**/api/douyin/01/stage', async (route) => {
    stageCalls++
    if (stageCalls === 1) {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: '阶段保存失败' }) })
      return
    }
    await route.continue()
  })

  await page.evaluate(() => window.dispatchEvent(new CustomEvent('studio-desk', { detail: 'review' })))
  await expect.poll(() => stageCalls).toBe(1)
  const retry = page.locator('.ship-save-retry')
  await expect(retry).toBeVisible()

  const bodySaved = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().includes('/api/douyin/01') && res.status() === 200,
  )
  await title.fill('阶段失败后仍会自动保存的标题')
  await bodySaved

  await retry.click()
  await expect.poll(() => stageCalls).toBe(2)
  await expect(page.getByRole('combobox', { name: '阶段 审校' })).toBeVisible()
})

test('发布信息保存不会把请求期间的新正文标记为已保存', async ({ page }) => {
  await page.goto('/xiaohongshu/notes/01', { waitUntil: 'domcontentloaded' })
  const origin = new URL(page.url()).origin
  const body = page.locator('textarea[data-edit="field.body"], [data-edit="field.body"] textarea').first()
  const url = page.getByRole('textbox', { name: '链接' }).first()
  await expect(body).toBeVisible()
  await expect(url).toBeVisible()

  let releaseMeta: () => void = () => {}
  const metaHeld = new Promise<void>((resolve) => { releaseMeta = resolve })
  const patches: Record<string, unknown>[] = []
  await page.route('**/api/xiaohongshu/01', async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue()
    const patch = route.request().postDataJSON() as Record<string, unknown>
    patches.push(patch)
    if (patch.ship) await metaHeld
    await route.continue()
  })

  await url.fill('https://example.com/save-order')
  await url.blur()
  await expect.poll(() => patches.some((patch) => Boolean(patch.ship))).toBe(true)
  await body.fill('元数据请求期间继续输入的正文')
  releaseMeta()

  await expect.poll(() => patches.some((patch) => patch.body === '元数据请求期间继续输入的正文')).toBe(true)
  await expect(page.locator('.ship-save-status .ship-save-chip')).toHaveText('已保存')
  const detail = await (await deskFetch(`${origin}/api/xiaohongshu/01`)).json() as { body: string }
  expect(detail.body).toBe('元数据请求期间继续输入的正文')
  const bodyPatches = patches.filter((patch) => patch.body != null)
  expect(bodyPatches.at(-1)?.body).toBe('元数据请求期间继续输入的正文')
})

const syncScenarios = [
  { line: 'wechat', kind: 'blocks', api: manuscriptApiOfLine('wechat'), path: (id: string) => `/wechat/articles/${id}` },
  ...OUTBOX_LINES.map((line) => ({
    line,
    kind: isBlockLine(line) ? 'blocks' as const : 'plain' as const,
    api: manuscriptApiOfLine(line),
    path: (id: string) => `/${line}/${outboxRoute(line)}/${id}`,
  })),
  ...VIDEO_LINES.map((line) => ({
    line,
    kind: 'video' as const,
    api: `/api/${line}`,
    path: (id: string) => `/${line}/films/${id}`,
  })),
] satisfies { line: StudioLine; kind: 'blocks' | 'plain' | 'video'; api: string; path: (id: string) => string }[]

test('实时同步矩阵覆盖全部稿件产线', () => {
  expect(syncScenarios.map((scenario) => scenario.line).sort()).toEqual(Object.keys(LINE_OUTLETS).sort())
})

for (const scenario of syncScenarios) {
  const name = copyOf('zh').rail[scenario.line]
  test(`外部修改${name}标题时，当前页面自动取稿并载入`, async ({ browser, request }) => {
    const context = await freshDraftContext(browser)
    const page = await context.newPage()
    try {
      const origin = e2eOrigin()
      const created = await request.post(`${origin}${scenario.api}`, { data: {}, headers: { origin } })
      expect(created.status(), await created.text()).toBe(200)
      const detail = await created.json() as { id: string; revision: string }
      createdLiveItems.push({ api: scenario.api, id: detail.id })

      const eventsReady = page.waitForResponse((res) => res.url().includes('/api/events') && res.status() === 200)
      await page.goto(scenario.path(detail.id), { waitUntil: 'domcontentloaded' })
      await eventsReady
      const title = page.locator('textarea[data-edit="head.title"]').first()
      await expect(title).toBeVisible()
      const external = await request.patch(`${origin}${scenario.api}/${encodeURIComponent(detail.id)}`, {
        data: { title: `外部实时标题-${scenario.line}`, expectedRevision: detail.revision },
        headers: { origin },
      })
      expect(external.status(), await external.text()).toBe(200)
      await expect(title).toHaveValue(`外部实时标题-${scenario.line}`, { timeout: 15000 })
      await expect(page.locator('.ship-save-status .ship-save-chip')).toHaveText('已保存')
    } finally {
      await context.close()
    }
  })

  test(`本地正文未保存时，${name}会合并外部标题而不覆盖本地正文`, async ({ browser, request }) => {
    const context = await freshDraftContext(browser)
    const page = await context.newPage()
    try {
      const origin = e2eOrigin()
      const created = await request.post(`${origin}${scenario.api}`, { data: {}, headers: { origin } })
      expect(created.status(), await created.text()).toBe(200)
      const initial = await created.json() as { id: string; revision: string }
      const id = initial.id
      createdLiveItems.push({ api: scenario.api, id })
      const detailApi = `${scenario.api}/${encodeURIComponent(id)}`
      let baseRevision = initial.revision
      if (scenario.kind === 'blocks') {
        const seeded = await request.patch(`${origin}${detailApi}`, {
          data: { blocks: [{ type: 'paragraph', text: '初始正文' }], expectedRevision: baseRevision },
          headers: { origin },
        })
        expect(seeded.status(), await seeded.text()).toBe(200)
        baseRevision = (await seeded.json() as { revision: string }).revision
      }

      const eventsReady = page.waitForResponse((res) => res.url().includes('/api/events') && res.status() === 200)
      await page.goto(scenario.path(id), { waitUntil: 'domcontentloaded' })
      await eventsReady
      const title = page.locator('textarea[data-edit="head.title"]').first()
      await expect(title).toBeVisible()
      if (scenario.line === 'jike') {
        await page.getByRole('button', { name: '添加文字' }).click()
      }
      const body = scenario.kind === 'blocks'
        ? page.locator('textarea.body-grow[data-edit="0"]').first()
        : scenario.line === 'jike'
          ? page.locator('.segment-row textarea').first()
          : page.locator(`textarea[data-edit="${scenario.kind === 'video' ? 'field.caption' : 'field.body'}"], [data-edit="${scenario.kind === 'video' ? 'field.caption' : 'field.body'}"] textarea`).first()
      await expect(body).toBeVisible()

      let releaseFirst: () => void = () => {}
      const firstHeld = new Promise<void>((resolve) => { releaseFirst = resolve })
      let held = false
      await page.route(`**${detailApi}`, async (route) => {
        if (route.request().method() === 'PATCH' && !held) {
          held = true
          await firstHeld
        }
        await route.continue()
      })

      const localText = `本地未保存正文-${scenario.line}`
      await body.fill(localText)
      await page.keyboard.press('Meta+s')
      await expect.poll(() => held).toBe(true)
      const external = await request.patch(`${origin}${detailApi}`, {
        data: { title: `合并后的远端标题-${scenario.line}`, expectedRevision: baseRevision },
        headers: { origin },
      })
      expect(external.status(), await external.text()).toBe(200)
      const conflictResponse = page.waitForResponse(
        (res) => res.request().method() === 'PATCH' && res.url().includes(detailApi) && res.status() === 409,
      )
      releaseFirst()
      await conflictResponse

      await expect(title).toHaveValue(`合并后的远端标题-${scenario.line}`)
      await expect(body).toHaveValue(localText)
      await expect(page.locator('.ship-save-status .ship-save-chip')).toHaveText('已保存', { timeout: 15000 })
      const saved = await (await request.get(`${origin}${detailApi}`)).json() as {
        title: string
        body?: string
        caption?: string
        blocks?: Array<{ text?: string }>
        segments?: Array<{ type: string; text?: string }>
      }
      expect(saved.title).toBe(`合并后的远端标题-${scenario.line}`)
      if (scenario.kind === 'blocks') expect(saved.blocks?.some((block) => block.text === localText)).toBe(true)
      else if (scenario.kind === 'video') expect(saved.caption).toBe(localText)
      else if (scenario.line === 'jike') expect(saved.segments?.some((segment) => segment.type === 'text' && segment.text === localText)).toBe(true)
      else expect(saved.body).toBe(localText)
    } finally {
      await context.close()
    }
  })
}

test('外部编辑器直接改内容文件时，页面按新修订号自动载入', async ({ browser, request }) => {
  const context = await freshDraftContext(browser)
  const page = await context.newPage()
  const origin = e2eOrigin()
  const created = await request.post(`${origin}/api/x`, { data: {}, headers: { origin } })
  expect(created.status(), await created.text()).toBe(200)
  const detail = await created.json() as { id: string }
  const id = detail.id
  createdLiveItems.push({ api: '/api/x', id })
  const file = path.join(e2eContentRoot(), 'x/items', id, 'content.json')
  try {
    const eventsReady = page.waitForResponse((res) => res.url().includes('/api/events') && res.status() === 200)
    await page.goto(`/x/posts/${id}`, { waitUntil: 'domcontentloaded' })
    await eventsReady
    const title = page.locator('textarea[data-edit="head.title"]').first()
    await expect(title).toBeVisible()

    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    raw.title = '外部编辑器直接写入的标题'
    writeFileSync(file, JSON.stringify(raw, null, 2))
    await expect(title).toHaveValue('外部编辑器直接写入的标题', { timeout: 15000 })
  } finally {
    await context.close()
  }
})

test('版本面板写明上限、占用和清理入口', async ({ page }) => {
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const title = page.locator('.ship-title')
  await expect(title).toBeVisible()
  const saved = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().includes('/api/articles/') && res.ok(),
  )
  await title.fill(`${await title.inputValue()}。`)
  await title.blur()
  await saved
  await page.getByRole('button', { name: '版本' }).click()
  await expect(page.getByText('自动清理超过 90 天或超出 100 条上限的未命名版本')).toBeVisible()
  await expect(page.getByText('60 秒内连续保存的内容会合并为一个版本')).toBeVisible()
  await expect(page.getByText(/已用 .* \/ 20\.0 MB/)).toBeVisible()
  await expect(page.getByRole('button', { name: '清理未锁定版本' })).toBeVisible()
  await expect(page.getByRole('button', { name: '命名', exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: '清理未锁定版本' }).click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('将删除')
  await alert.getByRole('button', { name: '取消' }).click()
})

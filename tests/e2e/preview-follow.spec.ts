import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { contentRevision, itemDir } from '../../src/core/itemStore.ts'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'
import { LAPTOP_VIEWPORT, THREE_PANE_VIEWPORT } from './deskViewport.ts'
import { e2eOrigin } from './origin.ts'
import { settleBox, settleLaunch, settleLayout, settleScroll } from './motion.ts'

// 这个文件验证预览平滑跟随和聚焦外框的光学节奏，按默认动效偏好运行。
test.use({ reducedMotion: 'no-preference' })

type PreviewTarget = { anchor: string; top: number; scroll: number }

/** 等右栏聚焦外框挂到宿主并量好四边，再读几何，避免读到 rAF 拟合前的空值。 */
async function focusedFrame(page: Page, anchor: string) {
  const frame = page.locator(`.pane-preview [data-focused-brick][data-preview="${anchor}"]`)
  await expect(frame).toHaveCount(1)
  await expect.poll(() => frame.evaluate((el) => el.closest('.scope-frame-host') !== null)).toBe(true)
  return frame
}

async function findStableStepTarget(page: Page): Promise<PreviewTarget | null> {
  return page.evaluate(async (): Promise<PreviewTarget | null> => {
    const view = document.querySelector('.device-screen-content')
    const editor = document.querySelector('.ship-scroll')
    const list = view?.querySelector('ol')
    if (!(view instanceof HTMLElement) || !(editor instanceof HTMLElement) || !(list instanceof HTMLElement)) return null
    const max = view.scrollHeight - view.clientHeight
    for (let next = 0; next <= max; next += 24) {
      view.scrollTop = next
      const editorTop = editor.getBoundingClientRect().top
      if (list.getBoundingClientRect().top >= editorTop - 1) continue
      const box = view.getBoundingClientRect()
      const hit = [...list.querySelectorAll('li[data-preview]')].find((el): el is HTMLElement => {
        if (!(el instanceof HTMLElement)) return false
        const rect = el.getBoundingClientRect()
        return rect.height > 8 && rect.top > editorTop + 48 && rect.top > box.top + 8 && rect.bottom < box.bottom - 8
      })
      if (!hit) continue
      const snapshot = () => ({ scroll: view.scrollTop, top: hit.getBoundingClientRect().top })
      const before = snapshot()
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      const after = snapshot()
      const rect = hit.getBoundingClientRect()
      if (
        before.scroll !== after.scroll ||
        Math.abs(before.top - after.top) >= 1 ||
        list.getBoundingClientRect().top >= editorTop - 1 ||
        rect.top <= editorTop + 48 ||
        rect.top <= box.top + 8 ||
        rect.bottom >= box.bottom - 8
      ) return null
      return {
        anchor: hit.getAttribute('data-preview') ?? '',
        top: after.top,
        scroll: after.scroll,
      }
    }
    return null
  })
}

function writeItem(channel: string, id: string, content: { title: string }, meta: { contentKind: string; contentType: string; ship?: unknown }) {
  const dir = itemDir(channel, id)
  mkdirSync(dir, { recursive: true })
  const contentPath = `${dir}/content.json`
  writeFileSync(contentPath, `${JSON.stringify({ id, status: 'draft', ...content }, null, 2)}\n`)
  writeFileSync(
    `${dir}/item.json`,
    `${JSON.stringify(
      {
        channel,
        id,
        title: content.title,
        contentKind: meta.contentKind,
        contentType: meta.contentType,
        stage: 'draft',
        revision: contentRevision(contentPath),
        publishedRevision: null,
        publishedAt: null,
        ship: meta.ship ?? {},
        updatedAt: '2026-11-29T00:00:00.000Z',
      },
      null,
      2,
    )}\n`,
  )
  return () => rmSync(dir, { recursive: true, force: true })
}

type FrameState = {
  tag: string
  hostScoped: boolean
  zoom: number
  borderWidth: number
  rawBorderWidth: number
  insets: [string, string, string, string]
  insideHorizontal: boolean
  insideVertical: boolean
  frame: { left: number; right: number; top: number; bottom: number }
  text: { left: number; right: number; top: number; bottom: number } | null
  brickHeight: number
  contentVisibility: string
  markerOutside: boolean
}

/** 读右栏外框（宿主 ::after）与砖内文字行在视口里的位置，手机预览按整体缩放换算。 */
function readFrameState(el: HTMLElement): FrameState | null {
  const host = el.parentElement?.closest<HTMLElement>('.scope-frame-host') ?? el.parentElement
  if (!(host instanceof HTMLElement)) return null
  const phone = el.closest('.device-phone')
  const zoom = phone ? Number.parseFloat(getComputedStyle(phone).zoom) || 1 : 1
  const style = getComputedStyle(host, '::after')
  const box = host.getBoundingClientRect()
  const screen = el.closest('.device-screen-content')?.getBoundingClientRect() ?? null
  const px = (name: string) => Number.parseFloat(style.getPropertyValue(name))
  const frame = {
    left: box.left + px('left') * zoom,
    right: box.right - px('right') * zoom,
    top: box.top + px('top') * zoom,
    bottom: box.bottom - px('bottom') * zoom,
  }
  let rawBorderWidth = px('border-top-width')
  if (phone) {
    const previous = phone.style.zoom
    phone.style.zoom = '1'
    rawBorderWidth = Number.parseFloat(getComputedStyle(host, '::after').borderTopWidth)
    phone.style.zoom = previous
  }
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const range = el.ownerDocument.createRange()
  let text: FrameState['text'] = null
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue
    range.selectNodeContents(node)
    for (const rect of range.getClientRects()) {
      if (rect.width < 1 || rect.height < 1) continue
      text = text
        ? {
            left: Math.min(text.left, rect.left),
            right: Math.max(text.right, rect.right),
            top: Math.min(text.top, rect.top),
            bottom: Math.max(text.bottom, rect.bottom),
          }
        : { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
    }
  }
  return {
    tag: el.tagName,
    hostScoped: host.classList.contains('scope-frame-host'),
    zoom,
    borderWidth: px('border-top-width'),
    rawBorderWidth,
    insets: [style.top, style.right, style.bottom, style.left],
    insideHorizontal: screen ? frame.left >= screen.left && frame.right <= screen.right : true,
    insideVertical: screen ? frame.top >= screen.top && frame.bottom <= screen.bottom : true,
    frame,
    text,
    brickHeight: el.getBoundingClientRect().height,
    contentVisibility: getComputedStyle(el).contentVisibility,
    markerOutside: getComputedStyle(el).listStylePosition === 'outside',
  }
}

function textGaps(state: FrameState) {
  if (!state.text) return null
  return {
    left: state.text.left - state.frame.left,
    right: state.frame.right - state.text.right,
    top: state.text.top - state.frame.top,
    bottom: state.frame.bottom - state.text.bottom,
  }
}

test('窄预览缩放后，短帖正文滚动仍与预览对齐，预览滚动不带动编辑区', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.evaluate(() => document.documentElement.style.setProperty('--spacing-preview', '280px'))
  const id = '_studio-post-follow-e2e'
  const title = '短帖滚动跟随'
  const sentence = '这一句用来把短帖正文撑高，让预览里的正文超出浏览器窗口。'
  const cleanup = writeItem(
    'x',
    id,
    {
      title,
      body: Array.from({ length: 40 }, () => sentence).join('\n'),
      ship: { x: { publishedAt: null, url: '', stats: null } },
    } as { title: string },
    { contentKind: 'text', contentType: 'post' },
  )
  try {
    await page.goto(`/x/posts/${id}`)
    await expect(page.locator('.ship-scroll textarea[data-edit="head.title"]')).toHaveValue(title)
    await expect(page.locator('.device-screen')).toBeVisible()
    const scroll = page.locator('.ship-scroll')
    const moved = await scroll.evaluate((el) => {
      el.scrollTop = Math.min(640, el.scrollHeight - el.clientHeight)
      return el.scrollTop
    })
    expect(moved).toBeGreaterThan(200)
    const gap = () =>
      page.evaluate(() => {
        const scroller = document.querySelector('.ship-scroll')
        const screen = document.querySelector('.device-screen-content')
        const field = scroller?.querySelector('[data-edit="field.body"]')
        const preview = screen?.querySelector('[data-preview="field.body"]')
        if (!(scroller instanceof HTMLElement) || !(screen instanceof HTMLElement) || !(field instanceof HTMLElement) || !(preview instanceof HTMLElement)) return null
        const bar = screen.closest('.device-screen')?.querySelector(':scope > .device-switch')
        const floor = bar instanceof HTMLElement ? bar.getBoundingClientRect().bottom : field.getBoundingClientRect().top
        return {
          gap: Math.abs(preview.getBoundingClientRect().top - Math.max(field.getBoundingClientRect().top, floor)),
          editor: scroller.scrollTop,
          preview: screen.scrollTop,
        }
      })
    await expect.poll(async () => (await gap())?.gap ?? 99).toBeLessThan(3)
    const followed = await gap()
    expect(followed?.preview).toBeGreaterThan(0)
    await expect(page.locator('.pane-preview [data-focused]')).toHaveCount(0)

    const editorTop = followed?.editor ?? 0
    const previewMoved = await page.locator('.device-screen-content').evaluate((el) => {
      const before = el.scrollTop
      el.scrollTop = Math.max(0, before - 120)
      return Math.abs(el.scrollTop - before)
    })
    expect(previewMoved).toBeGreaterThan(40)
    await settleLayout(page)
    expect(await scroll.evaluate((el) => el.scrollTop)).toBe(editorTop)
  } finally {
    cleanup()
  }
})

test('视频稿只显示真实成片和发布字段，不再出现口播与分镜', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const id = '_studio-film-follow-e2e'
  const cleanup = writeItem(
    'douyin',
    id,
    {
      title: '视频发布信息',
      recipe: 'education',
      script: '不应出现在编辑页的口播。',
      caption: '真实发布说明。',
      shots: [{ id: '1', action: '不应出现的分镜', voiceover: '口播', characterId: '', still: '' }],
      video: '',
    } as { title: string },
    { contentKind: 'video', contentType: 'film' },
  )
  try {
    await page.goto(`/douyin/films/${id}`)
    const previewPane = page.getByRole('region', { name: '预览' })
    await expect(previewPane.getByText('真实发布说明。')).toBeVisible()
    await expect(previewPane).not.toContainText('视频发布信息')
    await page.getByRole('textbox', { name: '标题' }).click()
    await expect(previewPane.locator('[data-focused]')).toHaveCount(0)
    await previewPane.locator('.film-phone-meta').click()
    await expect(previewPane.locator('[data-focused][data-preview="field.caption"]')).toHaveCount(1)
    await expect(previewPane.getByRole('button', { name: '分镜' })).toHaveCount(0)
    await expect(page.locator('.storyboard')).toHaveCount(0)
    await expect(page.getByText('不应出现在编辑页的口播。')).toHaveCount(0)
    await expect(page.locator('.pane-doc').getByRole('button', { name: '选择视频' })).toBeVisible()
    await expect(previewPane.getByRole('button', { name: '选择视频' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: '标题' })).toHaveValue('视频发布信息')
  } finally {
    cleanup()
  }
})

test('点右栏一段时右栏不动，中栏只把顶边对齐', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const fixture = createStagedArticle('_studio-preview-pick-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '右栏点选对齐',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: Array.from({ length: 24 }, (_, index) => ({
          type: 'paragraph',
          text: `用于点选预览的第 ${index + 1} 段。这一句写长一点，让两边都需要滚动。`,
        })),
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('右栏点选对齐')
    await expect(page.locator('.device-screen [data-preview]').first()).toBeVisible()
    await expect.poll(() => page.locator('.device-screen-content').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(200)
    const previewScrolled = await page.locator('.device-screen-content').evaluate((el) => {
      el.scrollTop = Math.min(640, el.scrollHeight - el.clientHeight)
      return el.scrollTop
    })
    expect(previewScrolled).toBeGreaterThan(200)
    await settleLayout(page)
    const target = await page.evaluate(() => {
      const view = document.querySelector('.device-screen-content')
      const editor = document.querySelector('.ship-scroll')
      if (!(view instanceof HTMLElement) || !(editor instanceof HTMLElement)) return null
      const box = view.getBoundingClientRect()
      const floor = editor.getBoundingClientRect().top + 48
      const hit = [...view.querySelectorAll('[data-preview]')].find((el): el is HTMLElement => {
        if (!(el instanceof HTMLElement)) return false
        if (!/^\d+$/.test(el.getAttribute('data-preview') ?? '')) return false
        const rect = el.getBoundingClientRect()
        return rect.height > 8 && rect.top > Math.max(box.top + 80, floor) && rect.bottom < box.bottom - 8
      })
      if (!hit) return null
      return {
        anchor: hit.getAttribute('data-preview') ?? '',
        top: hit.getBoundingClientRect().top,
        scroll: view.scrollTop,
      }
    })
    expect(target?.anchor).toBeTruthy()
    const editorBefore = await page.locator('.ship-scroll').evaluate((el) => el.scrollTop)
    await page.evaluate((anchor) => {
      const hit = document.querySelector(`.device-screen [data-preview="${CSS.escape(anchor)}"]`)
      hit?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    }, target!.anchor)
    await expect.poll(async () => page.evaluate(({ anchor, scroll, top, editorBefore: before }) => {
      const view = document.querySelector('.device-screen-content')
      const scroller = document.querySelector('.ship-scroll')
      const preview = view?.querySelector(`[data-preview="${CSS.escape(anchor)}"]`)
      const field = scroller?.querySelector(`[data-edit="${CSS.escape(anchor)}"]`)
      if (!(view instanceof HTMLElement) || !(scroller instanceof HTMLElement) || !(preview instanceof HTMLElement) || !(field instanceof HTMLElement)) return null
      const card = field.closest('.body-card')
      const source = card instanceof HTMLElement ? card : field
      const previewTop = preview.getBoundingClientRect().top
      return {
        aligned: Math.abs(source.getBoundingClientRect().top - previewTop) < 3,
        previewStill: view.scrollTop === scroll && Math.abs(previewTop - top) < 2,
        editorMoved: scroller.scrollTop > before,
        focused: document.activeElement === field,
      }
    }, { anchor: target!.anchor, scroll: target!.scroll, top: target!.top, editorBefore })).toEqual({
      aligned: true,
      previewStill: true,
      editorMoved: true,
      focused: true,
    })
    await expect(page.locator(`.device-screen [data-preview="${target!.anchor}"][data-focused]`)).toBeVisible()

    await page.getByRole('list', { name: '目录' }).getByRole('button', { name: '标题', exact: true }).click()
    await expect.poll(() => page.evaluate(() => {
      const scroller = document.querySelector('.ship-scroll')
      const field = scroller?.querySelector('[data-edit="head.title"]')
      const card = field instanceof Element ? field.closest('.body-card') : null
      if (!(scroller instanceof HTMLElement) || !(card instanceof HTMLElement)) return 99
      return card.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    })).toBeLessThan(40)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('整块顶边高出中栏时，点右栏只对齐当前这一格', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const fixture = createStagedArticle('_studio-preview-pick-step-e2e')
  const step = '这一步写长一点，让整份步骤的顶边滚出中栏之后，后面的步骤仍留在右栏里。'
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '右栏点选当前格',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [{ type: 'steps', items: Array.from({ length: 16 }, (_, index) => `第 ${index + 1} 步。${step}`) }],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('右栏点选当前格')
    await expect(page.locator('.device-screen ol')).toBeVisible()
    await expect(page.locator('.device-screen ol li[data-preview]')).toHaveCount(16)
    const found: { target: PreviewTarget | null } = { target: null }
    await expect.poll(async () => {
      found.target = await findStableStepTarget(page)
      return found.target !== null
    }).toBe(true)
    const target = found.target
    if (!target) throw new Error('未找到位置稳定的预览步骤')
    expect(target.anchor).toMatch(/\.i\d+$/)
    const editorBefore = await page.locator('.ship-scroll').evaluate((el) => el.scrollTop)
    await page.evaluate((anchor) => {
      const hit = document.querySelector(`.device-screen [data-preview="${CSS.escape(anchor)}"]`)
      hit?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    }, target!.anchor)
    await expect.poll(async () => page.evaluate(({ anchor, scroll, top, editorBefore: before }) => {
      const view = document.querySelector('.device-screen-content')
      const scroller = document.querySelector('.ship-scroll')
      const preview = view?.querySelector(`[data-preview="${CSS.escape(anchor)}"]`)
      const field = scroller?.querySelector(`[data-edit="${CSS.escape(anchor)}"]`)
      const list = preview?.closest('ol')
      if (!(view instanceof HTMLElement) || !(scroller instanceof HTMLElement) || !(preview instanceof HTMLElement) || !(field instanceof HTMLElement) || !(list instanceof HTMLElement)) return null
      const row = field.closest('.body-block')
      if (!(row instanceof HTMLElement)) return null
      const previewTop = preview.getBoundingClientRect().top
      return {
        cellAligned: Math.abs(row.getBoundingClientRect().top - previewTop) < 3,
        rowApart: row.getBoundingClientRect().top - list.getBoundingClientRect().top > 12,
        previewStill: view.scrollTop === scroll && Math.abs(previewTop - top) < 2,
        editorMoved: scroller.scrollTop > before,
        focused: document.activeElement === field,
      }
    }, { anchor: target!.anchor, scroll: target!.scroll, top: target!.top, editorBefore })).toEqual({
      cellAligned: true,
      rowApart: true,
      previewStill: true,
      editorMoved: true,
      focused: true,
    })
    const frame = page.locator('.pane-preview [data-focused-brick]')
    await expect(frame).toHaveCount(1)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('列表卡顶边滚出中栏后聚焦一项，右栏外框围住该项并包住编号', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const fixture = createStagedArticle('_studio-list-frame-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '列表项外框',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [
          {
            type: 'steps',
            items: Array.from(
              { length: 8 },
              (_, index) => `第 ${index + 1} 项：${'这一段写长一点，让整张步骤卡的顶边滚出中栏，后面的步骤仍留在右栏里。'.repeat(2)}`,
            ),
          },
          { type: 'paragraph', text: '列表之后的段落。' },
        ],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('列表项外框')
    await settleLaunch(page)
    await expect(page.locator('.ship-scroll [data-edit$=".i7"]').first()).toBeAttached()
    await page.evaluate(() => {
      // 让步骤卡顶边滚出中栏上沿；目标项本身仍留在可视区里可点。
      const scroller = document.querySelector('.ship-scroll')
      const item = scroller?.querySelector('[data-edit$=".i7"]')
      const card = item?.closest('.body-card')
      if (!(scroller instanceof HTMLElement) || !(card instanceof HTMLElement)) return
      const delta = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top + 40
      if (delta > 0) scroller.scrollTop += delta
    })
    await settleScroll(page.locator('.ship-scroll'))
    await expect.poll(() => page.evaluate(() => {
      const view = document.querySelector('.ship-scroll')?.getBoundingClientRect()
      const card = document.querySelector('.ship-scroll .body-card')?.getBoundingClientRect()
      return view && card ? card.top < view.top - 20 : false
    })).toBe(true)
    const field = page.locator('.ship-scroll [data-edit$=".i7"]').first()
    await field.click({ position: { x: 20, y: 14 } })
    const frame = await focusedFrame(page, '0.i7')
    const state = await frame.evaluate(readFrameState)
    expect(state?.tag).toBe('LI')
    expect(state?.hostScoped).toBe(true)
    expect(state?.markerOutside).toBe(true)
    expect(state?.insideHorizontal).toBe(true)
    const gaps = state ? textGaps(state) : null
    expect(gaps).not.toBeNull()
    // 外框左侧多出编号的悬挂缩进，右侧和下方到文字与正文一样留同样的白。
    expect(gaps!.left > gaps!.right + 8).toBe(true)
    expect(Math.round(gaps!.bottom / state!.zoom)).toBe(10)
    expect(Math.round(gaps!.right / state!.zoom)).toBe(10)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('点中列表下方的段落时，右栏外框留在当前段落而不是被顶部列表项抢走', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const fixture = createStagedArticle('_studio-focus-frame-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '聚焦外框落点',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [
          {
            type: 'steps',
            items: Array.from(
              { length: 3 },
              (_, index) => `第 ${index + 1} 步。${'这一段写长一点，让步骤卡片和下方段落之间拉开足够的滚动距离。'.repeat(2)}`,
            ),
          },
          { type: 'paragraph', text: '列表之后的段落被点中时，右栏外框应该围住这一段，不能停在视口上沿的列表项。' },
        ],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('聚焦外框落点')
    await page.locator('.ship-scroll [data-edit="1"]').click({ position: { x: 20, y: 14 } })
    const brick = page.locator('.pane-preview [data-focused-brick]')
    await expect(brick).toHaveCount(1)
    await expect(brick).toHaveAttribute('data-preview', '1')
    expect(await brick.evaluate((el) => el.tagName)).toBe('P')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('聚焦字段滚出中栏后，右栏改按上沿继续跟随，外框仍留在聚焦字段', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const fixture = createStagedArticle('_studio-focus-scroll-follow-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '聚焦后滚动跟随',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: Array.from({ length: 24 }, (_, index) => ({
          type: 'paragraph',
          text: `第 ${index + 1} 段。这一段写长一点，让中栏和右栏都滚出足够的高度。`,
        })),
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('聚焦后滚动跟随')
    await settleLaunch(page)
    const field = page.locator('.ship-scroll textarea[data-edit="0"]')
    await expect(field).toBeVisible()
    await field.focus()
    const frame = page.locator('.pane-preview [data-focused-brick]')
    await expect(frame).toHaveCount(1)
    await expect(frame).toHaveAttribute('data-preview', '0')

    const box = await page.locator('.ship-scroll').boundingBox()
    if (!box) throw new Error('没有中栏滚动区')
    const previewBefore = await page.locator('.device-screen-content').evaluate((el) => el.scrollTop)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    for (let step = 0; step < 12; step += 1) await page.mouse.wheel(0, 240)

    await expect.poll(() => page.locator('.device-screen-content').evaluate((el) => el.scrollTop)).toBeGreaterThan(previewBefore + 120)
    await expect(frame).toHaveAttribute('data-preview', '0')
    await expect.poll(() => page.evaluate(() => {
      const brick = document.querySelector('.pane-preview [data-focused-brick]')
      const editor = document.querySelector('.ship-scroll')
      const field = document.querySelector('.ship-scroll [data-edit="0"]')
      if (!(brick instanceof HTMLElement) || !(editor instanceof HTMLElement)) return false
      const editorBox = editor.getBoundingClientRect()
      const fieldBox = field instanceof HTMLElement ? field.getBoundingClientRect() : null
      // 聚焦字段已经滚出中栏，右栏外框仍留在它上面，没有换给视口上沿的其他段落。
      const fieldLeft = fieldBox === null || fieldBox.bottom <= editorBox.top || fieldBox.top >= editorBox.bottom
      return fieldLeft && brick.getAttribute('data-preview') === '0'
    })).toBe(true)
    await settleScroll(page.locator('.device-screen-content'))
    const settled = await page.locator('.device-screen-content').evaluate((el) => el.scrollTop)
    await settleLayout(page)
    expect(await page.locator('.device-screen-content').evaluate((el) => el.scrollTop)).toBeCloseTo(settled, 0)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('长文按 End 滚到底后，聚焦卡片仍挂载，焦点和右栏外框都不掉', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const fixture = createStagedArticle('_studio-focus-window-keep-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '窗口化保留聚焦卡片',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: Array.from({ length: 24 }, (_, index) => ({
          type: 'paragraph',
          text: `第 ${index + 1} 段原文，用来检查长文窗口化下滚出视口后焦点和右栏外框是否还在。`,
        })),
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('窗口化保留聚焦卡片')
    const field = page.locator('.ship-scroll textarea[data-edit="0"]')
    await field.click({ position: { x: 30, y: 14 } })
    const frame = page.locator('.pane-preview [data-focused-brick]')
    await expect(frame).toHaveCount(1)
    await expect(frame).toHaveAttribute('data-preview', '0')

    // macOS Chromium 里 End 会把最近的滚动容器滚到底；聚焦卡片若被虚拟列表卸下，焦点会掉回 body、右栏撤框。
    await page.keyboard.press('End')
    await expect.poll(() => page.locator('.ship-scroll').evaluate((el) => Math.round(el.scrollTop))).toBeGreaterThan(600)
    await settleScroll(page.locator('.ship-scroll'))
    const kept = await page.evaluate(() => {
      const active = document.activeElement
      const scroller = document.querySelector('.ship-scroll')
      return {
        active: active instanceof HTMLTextAreaElement ? active.getAttribute('data-edit') : active?.tagName ?? '',
        mounted: Boolean(document.querySelector('.body-card-list [data-index="0"]')),
        top: scroller instanceof HTMLElement ? Math.round(scroller.scrollTop) : -1,
      }
    })
    expect(kept.active).toBe('0')
    expect(kept.mounted).toBe(true)
    await expect(frame).toHaveCount(1)
    await expect(frame).toHaveAttribute('data-preview', '0')

    // 继续打字仍写进原字段；自动保存落定后滚动位置不被带回上沿。
    const original = '第 1 段原文，用来检查长文窗口化下滚出视口后焦点和右栏外框是否还在。'
    const autosaved = page.waitForResponse((response) =>
      response.request().method() === 'PATCH' && response.url().includes(fixture.id) && response.ok())
    await page.keyboard.type('续')
    await expect.poll(() => field.inputValue()).toContain('续')
    expect((await field.inputValue()).replace('续', '')).toBe(original)
    await autosaved
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
    expect(await page.locator('.ship-scroll').evaluate((el) => Math.round(el.scrollTop))).toBe(kept.top)
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-edit') ?? '')).toBe('0')
    await expect(frame).toHaveAttribute('data-preview', '0')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('聚焦下方段落时，滚动不会把右栏外框换给上方的块', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const id = '_studio-focus-frame-hold-e2e'
  const cleanup = writeItem(
    'sspai',
    id,
    {
      title: '外框留在聚焦字段',
      blocks: [
        { type: 'quote', text: '利益相关声明：本文介绍的应用由作者本人独立开发，无第三方赞助。' },
        ...Array.from({ length: 10 }, (_, index) => ({
          type: 'paragraph',
          text: `第 ${index + 1} 段。把引用块滚到中栏上沿后聚焦这一段，滚动时右栏外框不能换给上面的引用块。`,
        })),
      ],
    } as { title: string },
    { contentKind: 'text', contentType: 'article' },
  )
  try {
    await page.goto(`/sspai/articles/${id}`)
    await expect(page.locator('.ship-title')).toHaveValue('外框留在聚焦字段')
    // 引用块压在中栏上沿，下面一段是当前编辑的字段。
    await page.evaluate(() => {
      const scroller = document.querySelector('.ship-scroll')
      const quote = scroller?.querySelector('[data-edit="0"]')
      if (!(scroller instanceof HTMLElement) || !(quote instanceof HTMLElement)) return
      scroller.scrollTop += quote.getBoundingClientRect().top - scroller.getBoundingClientRect().top + 12
    })
    const field = page.locator('.ship-scroll [data-edit="1"]')
    await field.click({ position: { x: 30, y: 14 } })
    const frame = page.locator('.pane-preview [data-focused-brick]')
    await expect(frame).toHaveAttribute('data-preview', '1')
    await settleScroll(page.locator('.device-screen-content'))

    const box = await page.locator('.ship-scroll').boundingBox()
    if (!box) throw new Error('没有中栏滚动区')
    await page.mouse.move(box.x + 40, box.y + 200)
    const before = await page.locator('.device-screen-content').evaluate((el) => el.scrollTop)
    await page.mouse.wheel(0, 1)
    await settleScroll(page.locator('.device-screen-content'))
    const after = await page.locator('.device-screen-content').evaluate((el) => el.scrollTop)
    // 微滚动时右栏仍对齐当前字段，外框仍围住这一段，没有跳到上面的引用块。
    await expect(frame).toHaveAttribute('data-preview', '1')
    expect(after - before).toBeGreaterThanOrEqual(0)
    expect(after - before).toBeLessThan(4)
    const gap = await page.evaluate(() => {
      const scroller = document.querySelector('.ship-scroll')
      const screen = document.querySelector('.device-screen-content')
      const field = scroller?.querySelector('[data-edit="1"]')
      const preview = screen?.querySelector('[data-preview="1"]')
      if (!(scroller instanceof HTMLElement) || !(field instanceof HTMLElement) || !(preview instanceof HTMLElement)) return 99
      const card = field.closest('.body-card')
      const source =
        card instanceof HTMLElement && card.getBoundingClientRect().top >= scroller.getBoundingClientRect().top - 1
          ? card
          : (field.closest('.body-block') ?? field)
      return Math.abs(preview.getBoundingClientRect().top - source.getBoundingClientRect().top)
    })
    expect(gap).toBeLessThan(4)
  } finally {
    cleanup()
  }
})

/** 把包含指定首项的步骤卡顶边对齐到编辑区上沿，聚焦时才应围住整张步骤卡。 */
async function scrollStepsCardToTop(page: Page) {
  await page.evaluate(() => {
    const scroller = document.querySelector('.ship-scroll')
    const field = scroller?.querySelector('[data-edit$=".i0"]')
    const card = field?.closest('.body-card')
    if (!(scroller instanceof HTMLElement) || !(card instanceof HTMLElement)) return
    const delta = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    if (delta < 0) scroller.scrollTop += delta
  })
  await settleScroll(page.locator('.ship-scroll'))
}

test('浏览器预览里排在第四块的步骤卡，聚焦后右栏外框完整可见', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const id = '_studio-sspai-list-frame-e2e'
  const cleanup = writeItem(
    'sspai',
    id,
    {
      title: '少数派列表外框',
      blocks: [
        ...Array.from({ length: 3 }, (_, index) => ({
          type: 'paragraph',
          text: `第 ${index + 1} 段。把步骤卡推到正文第四个块，检查浏览器预览里的外框不会被按需渲染裁掉。`,
        })),
        {
          type: 'steps',
          ordered: true,
          items: [
            '合作方在项目群里发消息：“这个小改动今天能顺便加上吗？应该不费事。”',
            '伴侣晚间带着情绪问：“你根本不在乎我怎么想，对吧？”',
            '导购在旁边催促：“这款今天最后一天打 9 折，现在开单吗？”',
          ],
        },
      ],
    } as { title: string },
    { contentKind: 'text', contentType: 'article' },
  )
  try {
    await page.goto(`/sspai/articles/${id}`)
    await expect(page.locator('.ship-title')).toHaveValue('少数派列表外框')
    await settleLaunch(page)
    const field = page.locator('.ship-scroll [data-edit$=".i0"]').first()
    await field.scrollIntoViewIfNeeded()
    await scrollStepsCardToTop(page)
    await expect(field).toBeVisible()
    await field.click({ position: { x: 20, y: 14 } })
    const brick = page.locator('.pane-preview [data-focused-brick]')
    await expect(brick).toHaveCount(1)
    await expect(page.locator('.pane-preview [data-focused][data-preview="3.i0"]')).toHaveCount(1)
    const frame = await brick.evaluate(readFrameState)
    expect(frame?.tag).toBe('OL')
    expect(frame?.contentVisibility).toBe('visible')
    expect(frame?.hostScoped).toBe(true)
    expect(frame?.borderWidth).toBe(2)
    expect(frame?.insideHorizontal).toBe(true)
    expect(frame?.insideVertical).toBe(true)
  } finally {
    cleanup()
  }
})

test('手机预览里排在第四块的步骤卡，聚焦后右栏外框完整可见', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const fixture = createStagedArticle('_studio-wechat-list-frame-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '公众号列表外框',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [
          ...Array.from({ length: 3 }, (_, index) => ({
            type: 'paragraph',
            text: `第 ${index + 1} 段。把步骤卡推到正文第四个块，检查手机预览里的外框不会被按需渲染裁掉。`,
          })),
          {
            type: 'steps',
            ordered: true,
            items: [
              '合作方在项目群里发消息：“这个小改动今天能顺便加上吗？应该不费事。”',
              '伴侣晚间带着情绪问：“你根本不在乎我怎么想，对吧？”',
              '导购在旁边催促：“这款今天最后一天打 9 折，现在开单吗？”',
            ],
          },
        ],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('公众号列表外框')
    await settleLaunch(page)
    const field = page.locator('.ship-scroll [data-edit$=".i0"]').first()
    await field.scrollIntoViewIfNeeded()
    await scrollStepsCardToTop(page)
    await expect(field).toBeVisible()
    await field.click({ position: { x: 20, y: 14 } })
    const brick = page.locator('.pane-preview [data-focused-brick]')
    await expect(brick).toHaveCount(1)
    await expect(page.locator('.pane-preview [data-focused][data-preview="3.i0"]')).toHaveCount(1)
    const frame = await brick.evaluate(readFrameState)
    expect(frame?.tag).toBe('OL')
    expect(frame?.contentVisibility).toBe('visible')
    expect(frame?.hostScoped).toBe(true)
    expect(frame?.insideHorizontal).toBe(true)
    expect(frame?.insideVertical).toBe(true)
    // 手机外框会按预览缩放整体缩放；rawBorderWidth 按未缩放的 CSS 线宽核对与中栏同为 2px。
    expect(frame?.rawBorderWidth).toBe(2)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('浏览器预览里中栏滚动时右栏持续跟随，聚焦字段滚出中栏后改跟上沿', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const id = '_studio-sspai-scroll-follow-e2e'
  const cleanup = writeItem(
    'sspai',
    id,
    {
      title: '浏览器预览跟随',
      blocks: Array.from({ length: 30 }, (_, index) => ({
        type: 'paragraph',
        text: `第 ${index + 1} 段。中栏滚动时右栏应该持续跟随，聚焦字段滚出中栏后再改按上沿跟随。`,
      })),
    } as { title: string },
    { contentKind: 'text', contentType: 'article' },
  )
  try {
    await page.goto(`/sspai/articles/${id}`)
    await expect(page.locator('.ship-title')).toHaveValue('浏览器预览跟随')
    await settleLaunch(page)
    const previewScroll = () => page.locator('.device-screen-content').evaluate((el) => el.scrollTop)
    const box = await page.locator('.ship-scroll').boundingBox()
    if (!box) throw new Error('没有中栏滚动区')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 600)
    await expect.poll(previewScroll).toBeGreaterThan(100)
    const first = await previewScroll()
    await page.mouse.wheel(0, 600)
    await expect.poll(previewScroll).toBeGreaterThan(first + 100)
    const field = page.locator('.ship-scroll [data-edit="12"]')
    await field.scrollIntoViewIfNeeded()
    await expect(field).toBeVisible()
    await field.click({ position: { x: 30, y: 14 } })
    await expect(page.locator('.pane-preview [data-focused-brick]')).toHaveCount(1)
    await settleScroll(page.locator('.device-screen-content'))
    const focused = await previewScroll()
    await page.mouse.wheel(0, 600)
    await expect.poll(previewScroll).toBeGreaterThan(focused + 100)
    await settleScroll(page.locator('.device-screen-content'))
    const bar = await previewScroll()
    await settleLayout(page)
    expect(await previewScroll()).toBeCloseTo(bar, 0)
  } finally {
    cleanup()
  }
})

test('点中长文后半段时，预览只平滑跟随且不出现逐帧回跳', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const id = '_studio-preview-jitter-e2e'
  const cleanup = writeItem(
    'sspai',
    id,
    {
      title: '预览不抖动',
      blocks: Array.from({ length: 24 }, (_, index) => ({
        type: 'paragraph',
        text: `第 ${index + 1} 段。点击中栏这一段时，右栏预览里对应的文字只能平滑跟随，不能在排版切换时回跳。`,
      })),
    } as { title: string },
    { contentKind: 'text', contentType: 'article' },
  )
  try {
    await page.goto(`/sspai/articles/${id}`)
    await expect(page.locator('.ship-title')).toHaveValue('预览不抖动')
    await settleLaunch(page)
    await settleLayout(page)
    const field = page.locator('.ship-scroll [data-edit="12"]')
    await field.scrollIntoViewIfNeeded()
    await expect(field).toBeVisible()
    await settleBox(field)
    await settleScroll(page.locator('.device-screen-content'))
    await page.evaluate(() => {
      const view = document.querySelector('.device-screen-content') as HTMLElement
      const liveTarget = () => document.querySelector<HTMLElement>('.device-screen [data-preview="12"]')
      const initial = liveTarget()
      if (!initial) throw new Error('预览里没有第 12 段')
      const samples: { scroll: number; top: number }[] = []
      ;(window as unknown as { __jitterSamples: typeof samples }).__jitterSamples = samples
      const started = performance.now()
      let previousScroll = view.scrollTop
      let stableFrames = 0
      let lastTop = initial.getBoundingClientRect().top
      const tick = () => {
        const scroll = view.scrollTop
        if (Math.abs(scroll - previousScroll) < 0.5) stableFrames += 1
        else {
          previousScroll = scroll
          stableFrames = 0
        }
        // 焦点切换可能重排预览 DOM，每帧按同一语义锚点取位置，避免抓住旧节点得到 0 高度。
        const target = liveTarget()
        if (target) lastTop = target.getBoundingClientRect().top
        samples.push({ scroll, top: lastTop })
        // 至少采 800ms；滚动停下后再补 10 帧，避免慢机器上固定时长结束时动画还没停。
        if (performance.now() - started < 800 || stableFrames < 10) requestAnimationFrame(tick)
        else (window as unknown as { __jitterDone: boolean }).__jitterDone = true
      }
      requestAnimationFrame(tick)
    })
    await field.click({ position: { x: 40, y: 16 } })
    await page.waitForFunction(() => (window as unknown as { __jitterDone?: boolean }).__jitterDone === true)
    const brick = page.locator('.pane-preview [data-focused-brick]')
    await expect(brick).toHaveAttribute('data-preview', '12')
    const samples = await page.evaluate(
      () => (window as unknown as { __jitterSamples: { scroll: number; top: number }[] }).__jitterSamples,
    )
    let movedUp = false
    let reversals = 0
    let previous = samples[0]?.top ?? 0
    for (const sample of samples.slice(1)) {
      if (sample.top < previous - 2) movedUp = true
      else if (movedUp && sample.top > previous + 2) reversals += 1
      previous = sample.top
    }
    expect(reversals).toBe(0)
    const tail = samples.slice(-10).map((sample) => sample.top)
    expect(Math.max(...tail) - Math.min(...tail)).toBeLessThan(2)
  } finally {
    cleanup()
  }
})

test('短帖正文聚焦时右栏描出聚焦外框', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const id = '_studio-post-frame-e2e'
  const cleanup = writeItem(
    'x',
    id,
    { title: '短帖外框', body: '正文聚焦后，右栏的文字外面应该有一圈圆角外框。' } as { title: string },
    { contentKind: 'text', contentType: 'post' },
  )
  try {
    await page.goto(`/x/posts/${id}`)
    const body = page.locator('.ship-scroll [data-edit="field.body"] textarea')
    await expect(body).toBeVisible()
    await body.click({ position: { x: 30, y: 12 } })
    const brick = page.locator('.pane-preview [data-focused-brick]')
    await expect(brick).toHaveCount(1)
    const frame = await brick.evaluate(readFrameState)
    expect(frame?.hostScoped).toBe(true)
    expect(frame?.rawBorderWidth).toBe(2)
    // 四周都有按内容量出的内缩量，不是挂在砖盒上的旧固定值。
    for (const inset of frame?.insets ?? []) {
      expect(inset).toMatch(/^-?\d+(\.\d+)?px$/)
    }
  } finally {
    cleanup()
  }
})

test('中栏取消聚焦后右栏撤掉聚焦外框，随后落定的保存也不会把它描回来', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const id = '_studio-blur-frame-e2e'
  const cleanup = writeItem(
    'sspai',
    id,
    {
      title: '取消聚焦撤框',
      blocks: [
        { type: 'quote', text: '上方的引用块。' },
        ...Array.from({ length: 6 }, (_, index) => ({
          type: 'paragraph',
          text: `第 ${index + 1} 段：取消聚焦后右栏应该撤掉聚焦外框，保存落定也不能把它描回来。`,
        })),
      ],
    } as { title: string },
    { contentKind: 'text', contentType: 'article' },
  )
  try {
    await page.goto(`/sspai/articles/${id}`)
    await expect(page.locator('.ship-title')).toHaveValue('取消聚焦撤框')
    const frame = page.locator('.pane-preview [data-focused-brick]')
    const field = page.locator('.ship-scroll [data-edit="1"]')
    await field.click({ position: { x: 30, y: 14 } })
    await expect(frame).toHaveAttribute('data-preview', '1')
    await page.keyboard.press('End')
    await page.keyboard.type('改')
    // 点中栏页头空白：焦点离开卡片，中栏蓝框和右栏外框一起撤掉。
    const head = await page.locator('.ship-head').boundingBox()
    if (!head) throw new Error('没有中栏页头')
    const saved = page.waitForResponse((response) =>
      response.request().method() === 'PATCH' && response.url().includes(id))
    await page.mouse.click(head.x + 8, head.y + 8)
    await expect(page.locator('.body-card:focus-within')).toHaveCount(0)
    await expect(frame).toHaveCount(0)
    // 失焦提交的保存落定后，外框仍停在右栏之外。
    expect((await saved).ok()).toBe(true)
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
    await expect(frame).toHaveCount(0)
    // 重新聚焦这一块，外框回到它上面。
    await field.click({ position: { x: 30, y: 14 } })
    await expect(frame).toHaveAttribute('data-preview', '1')
  } finally {
    cleanup()
  }
})

test('卡片里打开写浮层再关掉，右栏外框跟着中栏卡片的焦点走', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const fixture = createStagedArticle('_studio-card-overlay-frame-e2e')
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('Origin 测试稿')
    const frame = page.locator('.pane-preview [data-focused-brick]')
    await page.locator('.ship-title').click()
    await expect(frame).toHaveAttribute('data-preview', 'head.title')
    await page.locator('.llm-write-trigger').first().click()
    await expect(page.locator('.llm-write-pop')).toBeVisible()
    // 焦点进浮层后卡片不再有焦点蓝框，右栏外框同步撤掉；关掉浮层焦点回到卡片里的触发按钮，两边一起回来。
    await expect(page.locator('.body-card:focus-within')).toHaveCount(0)
    await expect(frame).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.locator('.llm-write-pop')).toHaveCount(0)
    await expect(page.locator('.body-card:focus-within')).toHaveCount(1)
    await expect(frame).toHaveAttribute('data-preview', 'head.title')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('标题和引用块的外框按可见内容四边等距，不把平台的 padding 和折行余量算进外框', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const id = '_studio-frame-bounds-e2e'
  const cleanup = writeItem(
    'sspai',
    id,
    {
      title: '外框四边留白',
      blocks: [
        { type: 'quote', text: '利益相关声明：本文介绍的应用“帷幄锦囊”由作者本人独立开发，无第三方赞助。' },
        { type: 'section', no: '一', title: '不借助工具，怎么处理高难度的即时沟通？' },
        { type: 'paragraph', text: '很多人觉得表达能力靠的是即兴措辞，事实恰恰相反。人在压力下，最容易退回到习惯的书面表达。' },
        { type: 'heading', text: '第一步：不按话题分类，先判断沟通关系' },
        { type: 'paragraph', text: '很多沟通教程喜欢按话题分类，比如议价、汇报、道歉。但这种分类方法经常失效。' },
      ],
    } as { title: string },
    { contentKind: 'text', contentType: 'article' },
  )
  try {
    await page.goto(`/sspai/articles/${id}`)
    await expect(page.locator('.ship-title')).toHaveValue('外框四边留白')
    const readFrame = async (anchor: string) => {
      const field = page.locator(`.ship-scroll [data-edit="${anchor}"]`).first()
      await field.scrollIntoViewIfNeeded()
      await field.click({ position: { x: 30, y: 14 } })
      const brick = page.locator(`.pane-preview [data-focused-brick][data-preview="${anchor}"]`)
      await expect(brick).toHaveCount(1)
      return await brick.evaluate(readFrameState)
    }

    // 二级标题：平台自带的 24px padding-top 和折行余量都不进外框，四边到文字都是同一份留白。
    const section = await readFrame('1')
    expect(section?.tag).toBe('H2')
    expect(section?.borderWidth).toBe(2)
    for (const gap of Object.values(textGaps(section!)!)) expect(Math.abs(gap - 10)).toBeLessThanOrEqual(1.5)

    // 三级标题：16px padding-top 同样不算进外框。
    const heading = await readFrame('3')
    expect(heading?.tag).toBe('H3')
    for (const gap of Object.values(textGaps(heading!)!)) expect(Math.abs(gap - 10)).toBeLessThanOrEqual(1.5)

    // 引用块：外框围住竖线、引号和文字本身，上下不再跟着块级 padding 撑大。
    // 竖线从 padding 区里向上、向下各伸出一段，下沿可能比最后一行文字再低几像素，但远小于 24px 的块底 padding。
    const quote = await readFrame('0')
    expect(quote?.tag).toBe('BLOCKQUOTE')
    const quoteGaps = textGaps(quote!)!
    expect(Math.abs(quoteGaps.right - 10)).toBeLessThanOrEqual(1.5)
    expect(quoteGaps.bottom).toBeGreaterThanOrEqual(8)
    expect(quoteGaps.bottom).toBeLessThanOrEqual(16)
    // 窄预览按少数派移动端令牌：引号和竖线从块内 16px 起，外框跟着可见装饰收在上、下留白里，不占满整块 44+16 的 padding。
    expect(quote!.frame.bottom - quote!.frame.top).toBeLessThanOrEqual(quote!.brickHeight - 12)
  } finally {
    cleanup()
  }
})

test('视频号预览的话题跨行时由聚焦层分片描边，点击标题不绘制预览焦点', async ({ page }) => {
  await page.setViewportSize(LAPTOP_VIEWPORT)
  const origin = e2eOrigin()
  const response = await page.request.post(`${origin}/api/wechat-channels`, { data: {}, headers: { origin } })
  expect(response.ok()).toBe(true)
  const draft = await response.json()
  try {
    const patch = await page.request.patch(`${origin}/api/wechat-channels/${draft.id}`, {
      data: {
        title: '我的第一个安卓 App，上架应用宝了！',
        caption: '我的第一个安卓 App，上架应用宝了！',
        topics: ['App推荐', '帷幄锦囊'],
        expectedRevision: draft.revision,
      },
      headers: { origin },
    })
    expect(patch.ok()).toBe(true)
    await page.goto(`/wechat-channels/films/${draft.id}`)
    await expect(page.locator('.pane-preview .film-phone-desc')).toContainText('#App推荐#帷幄锦囊')

    await page.locator('.ship-scroll [data-edit="field.topics"]').first().click()
    const topics = page.locator('.pane-preview [data-focused][data-preview="field.topics"]')
    await expect(topics).toHaveCount(1)
    await expect(page.locator('.pane-preview [data-focused-brick]')).toHaveAttribute('data-preview', 'field.topics')
    await expect(page.locator('.pane-preview .scope-frame-host')).toHaveCount(0)
    const geometry = await topics.evaluate((el) => {
      const rects = (node: Element) => [...node.getClientRects()].map((rect) => rect.toJSON())
      const layer = document.querySelector('.pane-preview .preview-focus-layer')
      const fragments = [...document.querySelectorAll('.pane-preview .scope-frame-fragment')]
      return {
        topicRects: rects(el),
        fragmentRects: fragments.map((node) => node.getBoundingClientRect().toJSON()),
        fragmentShadows: fragments.map((node) => getComputedStyle(node).boxShadow),
        layerParent: layer?.parentElement?.className ?? '',
        fragmentsInsideClip: fragments.some((node) => node.closest('.film-phone-desc') !== null),
      }
    })
    // 话题在同一段里跨行，聚焦层按实际文字行分片描边；描边不放在会截断段落的元素里，四边不会被裁掉。
    expect(geometry.topicRects.length).toBeGreaterThan(1)
    expect(geometry.fragmentRects).toHaveLength(geometry.topicRects.length)
    expect(geometry.fragmentShadows.every((shadow) => /0px 0px 0px 2(?:\.\d+)?px/.test(shadow))).toBe(true)
    expect(geometry.layerParent).toContain('device-screen-content')
    expect(geometry.fragmentsInsideClip).toBe(false)
    geometry.topicRects.forEach((topic, index) => {
      const fragment = geometry.fragmentRects[index]
      expect(Math.abs(fragment.left - topic.left)).toBeLessThanOrEqual(1)
      expect(Math.abs(fragment.top - topic.top)).toBeLessThanOrEqual(1)
      expect(Math.abs(fragment.width - topic.width)).toBeLessThanOrEqual(1)
      expect(Math.abs(fragment.height - topic.height)).toBeLessThanOrEqual(1)
    })

    // 发布说明与短标题同文时预览只显示一份文字，但这一份是发布说明，点击发布说明能直接聚焦。
    await page.locator('.ship-scroll [data-edit="field.caption"]').click()
    const caption = page.locator('.pane-preview [data-focused][data-preview="field.caption"]')
    await expect(caption).toHaveCount(1)
    const captionGeometry = await caption.evaluate((el) => ({
      rects: [...el.getClientRects()].length,
      fragments: document.querySelectorAll('.pane-preview .scope-frame-fragment').length,
    }))
    expect(captionGeometry.fragments).toBe(captionGeometry.rects)
    await expect(page.locator('.pane-preview .scope-frame-fragment')).not.toHaveCount(0)
    await expect(page.locator('.pane-preview [data-focused][data-preview="field.topics"]')).toHaveCount(0)

    // 短标题只在搜索等入口使用，不出现在视频下方描述里；聚焦标题不会在描述里画错框。
    await page.locator('.ship-scroll [data-edit="head.title"]').click()
    await expect(page.locator('.pane-preview [data-focused]')).toHaveCount(0)
    await expect(page.locator('.pane-preview .scope-frame-fragment')).toHaveCount(0)

    await page.locator('.ship-scroll [data-edit="field.topics"]').first().click()
    await expect(page.locator('.pane-preview .scope-frame-fragment')).not.toHaveCount(0)
    const head = await page.locator('.ship-head').boundingBox()
    if (!head) throw new Error('没有中栏页头')
    await page.mouse.click(head.x + 8, head.y + 8)
    await expect(page.locator('.pane-preview .scope-frame-fragment')).toHaveCount(0)
    await expect(page.locator('.pane-preview [data-focused]')).toHaveCount(0)
  } finally {
    await page.request.delete(`${origin}/api/wechat-channels/${draft.id}`, { headers: { origin } }).catch(() => undefined)
  }
})

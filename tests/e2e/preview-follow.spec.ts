import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { contentRevision, itemDir } from '../../src/core/itemStore.ts'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'

type PreviewTarget = { anchor: string; top: number; scroll: number }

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

test('窄预览缩放后，短帖正文滚动仍与预览对齐，预览滚动不带动编辑区', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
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
      ship: { x: { publishedAt: null, url: '', stats: '' } },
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
    await expect(page.locator('.pane-preview .is-focused')).toHaveCount(0)

    const editorTop = followed?.editor ?? 0
    const previewMoved = await page.locator('.device-screen-content').evaluate((el) => {
      const before = el.scrollTop
      el.scrollTop = Math.max(0, before - 120)
      return Math.abs(el.scrollTop - before)
    })
    expect(previewMoved).toBeGreaterThan(40)
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(await scroll.evaluate((el) => el.scrollTop)).toBe(editorTop)
  } finally {
    cleanup()
  }
})

test('视频稿只显示真实成片和发布字段，不再出现口播与分镜', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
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
  await page.setViewportSize({ width: 1440, height: 900 })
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
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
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
    await expect(page.locator(`.device-screen [data-preview="${target!.anchor}"].is-focused`)).toBeVisible()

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
  await page.setViewportSize({ width: 1440, height: 900 })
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
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

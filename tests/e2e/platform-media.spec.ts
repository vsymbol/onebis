import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'
import { e2eOrigin } from './origin.ts'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZrXsAAAAASUVORK5CYII=', 'base64')
const VIDEO = path.resolve(import.meta.dirname, '../fixtures/preview-video.webm')
const LANDSCAPE_VIDEO = path.resolve(import.meta.dirname, '../fixtures/preview-video-landscape.webm')
const created: { line: string; id: string }[] = []

test.use({ permissions: ['clipboard-read', 'clipboard-write'], viewport: THREE_PANE_VIEWPORT })

async function createDraft(page: Page, line: 'xiaohongshu' | 'jike' | 'douyin' | 'wechat-channels' | 'juejin') {
  const prefix = `/api/${line}`
  const response = await page.request.post(prefix, { data: {}, headers: { origin: e2eOrigin() } })
  expect(response.ok()).toBe(true)
  const detail = await response.json()
  created.push({ line, id: detail.id })
  return detail.id as string
}

test.afterEach(async ({ request }) => {
  for (const item of created.splice(0)) {
    await request.delete(`/api/${item.line}/${encodeURIComponent(item.id)}`, { headers: { origin: e2eOrigin() } }).catch(() => undefined)
  }
})

test('图片上传后可以横滑翻页，并与中栏缩略图双向定位', async ({ page, request }) => {
  await page.setViewportSize({ width: 1716, height: 1000 })
  const id = await createDraft(page, 'xiaohongshu')
  await page.goto(`/xiaohongshu/notes/${id}`)
  const upload = page.getByRole('button', { name: '添加配图' })
  await expect(upload).toBeVisible()
  const input = page.locator('input[type=file][accept*="image/png"]').last()
  await input.setInputFiles([
    { name: '封面 第一张.png', mimeType: 'image/png', buffer: PNG },
    { name: '02-second.webp', mimeType: 'image/webp', buffer: PNG },
    { name: '03-third.png', mimeType: 'image/png', buffer: PNG },
  ])
  await expect(page.locator('.xhs-thumb')).toHaveCount(3)
  await expect(page.locator('.xhs-thumb .xhs-thumb-no')).toHaveText(['封面', '图 2', '图 3'])
  await expect(page.locator('.xhs-thumb-add')).toBeVisible()
  const gridBox = await page.locator('.xhs-thumbs').boundingBox()
  const noteBox = await page.locator('.xhs-image-note').boundingBox()
  expect(gridBox).not.toBeNull()
  expect(noteBox).not.toBeNull()
  // 生图说明收在缩略图网格下方一行，与网格同宽，不和网格并排。
  expect(noteBox!.y).toBeGreaterThanOrEqual(gridBox!.y + gridBox!.height)
  expect(Math.abs(noteBox!.x - gridBox!.x)).toBeLessThan(1)
  expect(Math.abs(noteBox!.width - gridBox!.width)).toBeLessThan(1)
  const xhsNoteLabel = await page.locator('.xhs-image-note .body-col').boundingBox()
  const xhsNoteAdd = await page.locator('.xhs-image-note .field-row-add').boundingBox()
  const xhsInfoRow = page.locator('.publish-info .publish-info-row').first()
  const xhsInfoLabel = await xhsInfoRow.locator('.publish-info-row-label').boundingBox()
  const xhsInfoControl = await xhsInfoRow.locator('.publish-info-row-control').boundingBox()
  if (!xhsNoteLabel || !xhsNoteAdd || !xhsInfoLabel || !xhsInfoControl) throw new Error('配图说明或发布信息行未渲染')
  expect(Math.abs(xhsNoteLabel.x - xhsInfoLabel.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(xhsNoteAdd.x - xhsInfoControl.x)).toBeLessThanOrEqual(1)
  expect(await page.locator('.xhs-image-note .body-col').evaluate((el) => getComputedStyle(el).fontSize)).toBe('12px')
  expect(await page.locator('.xhs-image-note .body-col').evaluate((el) => getComputedStyle(el).fontWeight)).toBe('600')
  await page.locator('.xhs-thumb').first().hover()
  await expect(page.locator('.xhs-thumb .image-actions-remove').first().locator('svg')).toBeVisible()
  await expect(page.locator('.xhs-thumb .image-actions-remove').first()).toHaveAttribute('aria-label', '删除')
  await expect.poll(async () => {
    const response = await request.get(`/api/xiaohongshu/${id}`)
    const detail = await response.json()
    return detail.images?.[0] ?? ''
  }).toBe('封面 第一张.png')
  await expect(page.locator('.image-carousel-count')).toHaveText('1 / 3')
  const noteField = page.locator('.xhs-image-note .field-row')
  await noteField.hover()
  await expect(noteField).toHaveCSS('box-shadow', 'none')
  await expect.poll(() => noteField.evaluate((el) => getComputedStyle(el.closest('.body-card') ?? el).boxShadow)).toMatch(/0px 0px 0px 2px/)
  await noteField.click()
  await expect(noteField).toHaveCSS('box-shadow', 'none')
  await expect.poll(() => noteField.evaluate((el) => getComputedStyle(el.closest('.body-card') ?? el).boxShadow)).toMatch(/0px 0px 0px 2px/)
  await page.locator('.xhs-image-note textarea').fill('暖色窗光，桌面俯拍。')
  await page.locator('.xhs-image-note textarea').blur()
  await expect.poll(async () => {
    const response = await request.get(`/api/xiaohongshu/${id}`)
    return (await response.json()).imageNotes?.[0] ?? ''
  }).toBe('暖色窗光，桌面俯拍。')
  await expect(page.locator('.xhs-image-note button.field-row')).toContainText('封面 · 1 行')
  const secondImage = page.locator('.image-carousel-slide[data-image-index="1"] img')
  await expect(secondImage).toHaveAttribute('src', new RegExp(`/media/xiaohongshu/${id}/assets/02-second\\.webp`))
  const imageResponse = await request.get(`/media/xiaohongshu/${id}/assets/02-second.webp`)
  expect(imageResponse.status()).toBe(200)
  expect(imageResponse.headers()['content-type']).toBe('image/webp')

  await page.locator('[data-image-edit-index="1"]').click()
  await expect(page.locator('.image-carousel-count')).toHaveText('2 / 3')
  await expect(page.locator('[data-image-edit-index="1"] .xhs-thumb-select')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.xhs-image-note button.field-row')).toContainText('图 2 · ')
  await expect(page.locator('.xhs-image-note button.field-row')).toContainText('＋ 添加')

  const track = page.locator('.image-carousel-track')
  await track.evaluate((element) => { element.scrollLeft = element.clientWidth * 2 })
  await expect(page.locator('.image-carousel-count')).toHaveText('3 / 3')
  await expect(page.locator('[data-image-edit-index="2"] .xhs-thumb-select')).toHaveAttribute('aria-pressed', 'true')

  await track.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.image-carousel-count')).toHaveText('2 / 3')
  await page.reload()
  await expect(page.locator('.xhs-thumb')).toHaveCount(3)
  await expect(page.locator('.xhs-image-note button.field-row')).toContainText('封面 · 1 行')
  await page.locator('[data-image-edit-index="2"] .xhs-thumb-select').click()
  await expect(page.locator('.image-carousel-count')).toHaveText('3 / 3')

  const third = page.locator('[data-image-edit-index="2"]')
  await third.hover()
  await third.locator('.image-actions-remove').click()
  await expect(page.locator('.xhs-thumb')).toHaveCount(2)
  await expect(page.locator('.image-carousel-count')).toHaveText('2 / 2')
  await expect.poll(async () => {
    const response = await request.get(`/api/xiaohongshu/${id}`)
    const detail = await response.json()
    return response.ok() ? { images: detail.images.length, notes: detail.imageNotes?.length } : { images: -1, notes: -1 }
  }).toEqual({ images: 2, notes: 2 })
  await page.reload()
  await expect(page.locator('.xhs-thumb')).toHaveCount(2)
  await expect(page.locator('.image-carousel-count')).toHaveText('1 / 2')
})

test('即刻图片、文字和话题按片段顺序保存，移动后预览同步', async ({ page, request }) => {
  const id = await createDraft(page, 'jike')
  await page.goto(`/jike/posts/${id}`)
  await page.getByRole('textbox', { name: '文字 1', exact: true }).fill('第一段')
  await page.getByRole('button', { name: '提及 1', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '文字 1', exact: true })).toHaveValue('第一段@')
  await page.getByRole('textbox', { name: '文字 1', exact: true }).fill('第一段')
  await page.getByRole('button', { name: '添加话题', exact: true }).click()
  await page.getByRole('textbox', { name: '话题 2', exact: true }).fill('效率')
  await page.locator('input[type=file][accept*="image/png"]').last().setInputFiles({ name: 'jike-first.png', mimeType: 'image/png', buffer: PNG })
  await expect.poll(async () => {
    const response = await request.get(`/api/jike/${id}`)
    const detail = await response.json()
    return detail.segments?.length
  }).toBe(3)
  await page.locator('.segment-note button.field-row').click()
  await page.locator('.segment-note textarea').fill('人物侧影，暖色背景。')
  await page.locator('.segment-note textarea').blur()
  await expect.poll(async () => {
    const response = await request.get(`/api/jike/${id}`)
    const detail = await response.json()
    return detail.segments?.find((segment: { type: string }) => segment.type === 'image')?.note
  }).toBe('人物侧影，暖色背景。')
  await expect(page.locator('.segment-note button.field-row')).toContainText('1 行')
  await page.getByRole('button', { name: '下移内容片段', exact: true }).first().click()
  await expect.poll(async () => {
    const response = await request.get(`/api/jike/${id}`)
    const detail = await response.json()
    return detail.segments?.map((segment: { type: string }) => segment.type)
  }).toEqual(['topic', 'text', 'image'])
  const preview = page.locator('[data-platform="jike"][data-preview-scene="detail"]')
  await expect(preview.locator('.preview-segments > *').first()).toContainText('#效率')
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '文字 1', exact: true })).toHaveValue('第一段')
  await expect(page.getByRole('textbox', { name: '话题 2', exact: true })).toHaveValue('效率')
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '话题 1', exact: true })).toHaveValue('效率')
  await expect(page.getByRole('textbox', { name: '文字 2', exact: true })).toHaveValue('第一段')
  await expect.poll(async () => {
    const response = await request.get(`/api/jike/${id}`)
    return (await response.json()).segments?.length
  }).toBe(3)
  await page.reload()
  await expect(page.getByRole('textbox', { name: '话题 1', exact: true })).toHaveValue('效率')
  await expect(page.getByRole('textbox', { name: '文字 2', exact: true })).toHaveValue('第一段')

  await page.getByRole('button', { name: '版本', exact: true }).click()
  const currentRow = page.locator('.revision-version-item').first()
  await page.getByRole('button', { name: '命名最近一版', exact: true }).click()
  await page.getByRole('textbox', { name: '给这个版本起个名字' }).fill('片段排序')
  await page.getByRole('button', { name: '保存名称' }).click()
  await expect(currentRow).toContainText('片段排序')
  await page.getByRole('button', { name: '版本', exact: true }).click()

  await page.getByRole('button', { name: '上移内容片段', exact: true }).nth(1).click()
  await expect.poll(async () => {
    const response = await request.get(`/api/jike/${id}`)
    return (await response.json()).segments?.map((segment: { type: string }) => segment.type)
  }).toEqual(['text', 'topic', 'image'])

  await page.getByRole('button', { name: '版本', exact: true }).click()
  const oldRow = page.locator('.revision-version-item').filter({ hasText: '片段排序' })
  await oldRow.getByRole('button', { name: /^恢复此版本/ }).click()
  await expect(page.getByRole('textbox', { name: '话题 1', exact: true })).toHaveValue('效率')
  await expect(page.getByRole('textbox', { name: '文字 2', exact: true })).toHaveValue('第一段')
  await expect.poll(async () => {
    const response = await request.get(`/api/jike/${id}`)
    return (await response.json()).segments?.map((segment: { type: string }) => segment.type)
  }).toEqual(['topic', 'text', 'image'])

  const media = page.locator('.segment-media')
  await media.hover()
  await media.getByRole('button', { name: '删除图片', exact: true }).click()
  await expect.poll(async () => {
    const response = await request.get(`/api/jike/${id}`)
    return (await response.json()).segments?.map((segment: { type: string }) => segment.type)
  }).toEqual(['topic', 'text'])
})

test('普通稿件封面上传后保存到当前稿件，刷新仍显示', async ({ page, request }) => {
  const id = await createDraft(page, 'juejin')
  await page.goto(`/juejin/articles/${id}`)
  const input = page.locator('input[type=file][accept*="image/png"]').last()
  await input.setInputFiles({ name: 'e2e-cover.png', mimeType: 'image/png', buffer: PNG })
  await expect.poll(async () => {
    const response = await request.get(`/api/juejin/${id}`)
    return response.ok() ? (await response.json()).coverFile : ''
  }).toBe('e2e-cover.png')
  await page.reload()
  const cover = page.locator('.outbox-block-preview .article-cover')
  await expect(cover).toBeVisible()
  await expect(cover).toHaveAttribute('src', new RegExp(`/media/juejin/${id}/assets/e2e-cover\\.png`))
})

test('长文封面上传期间修改摘要，上传完成不会覆盖摘要', async ({ page }) => {
  const id = await createDraft(page, 'juejin')
  await page.goto(`/juejin/articles/${id}`)
  let releaseUpload = () => {}
  const gate = new Promise<void>((resolve) => { releaseUpload = resolve })
  await page.route('**/api/media/juejin/**/image', async (route) => {
    await gate
    await route.continue()
  })
  const coverInput = page.locator('input[type=file][accept*="image/png"]').last()
  await coverInput.setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG })
  const summary = page.getByRole('textbox', { name: '摘要', exact: true })
  await summary.fill('上传期间写下的摘要')
  releaseUpload()
  await expect.poll(async () => {
    const response = await page.request.get(`/api/juejin/${id}`)
    const detail = await response.json()
    return detail.coverFile ? detail.summary : ''
  }).toBe('上传期间写下的摘要')
  await expect(summary).toHaveValue('上传期间写下的摘要')
  await page.reload()
  await expect(summary).toHaveValue('上传期间写下的摘要')
  expect(await page.evaluate(() => {
    const coverNode = document.querySelector('[data-edit="head.cover"]')
    const summaryNode = document.querySelector('[data-edit="field.meta.summary"]')
    const settings = document.querySelector('.publish-info')
    return Boolean(coverNode && summaryNode && settings)
      && Boolean(coverNode!.compareDocumentPosition(summaryNode!) & Node.DOCUMENT_POSITION_FOLLOWING)
      && Boolean(summaryNode!.compareDocumentPosition(settings!) & Node.DOCUMENT_POSITION_FOLLOWING)
  })).toBe(true)
  await expect(page.getByRole('region', { name: '发布信息' }).locator('.publish-info-row-label')).toHaveText(['分类', '标签'])
  await expect(page.locator('.publish-info select')).toHaveCount(0)
})

test('标签输入成签，失焦后按中英文逗号和空白拆分并保存', async ({ page, request }) => {
  const id = await createDraft(page, 'juejin')
  await page.goto(`/juejin/articles/${id}`)
  const tags = page.getByRole('textbox', { name: '标签', exact: true })
  await tags.fill('React，效率')
  await tags.blur()
  await expect(tags).toHaveValue('')
  await expect(page.locator('.topic-chip')).toHaveText(['React', '效率'])
  await expect.poll(async () => {
    const response = await request.get(`/api/juejin/${id}`)
    const detail = await response.json()
    return detail.tags
  }).toEqual(['React', '效率'])
  await expect(page.getByRole('button', { name: '删除标签 React' })).toBeVisible()
})

test('即刻提供图片和话题片段，不显示虚构的数量上限', async ({ page }) => {
  const id = await createDraft(page, 'jike')
  await page.goto(`/jike/posts/${id}`)
  await expect(page.getByRole('button', { name: '添加配图' })).toBeVisible()
  await expect(page.getByRole('button', { name: '添加话题', exact: true })).toBeVisible()
  await expect(page.locator('.topic-count')).toHaveCount(0)
})

test('视频上传后可拖动播放，刷新后保留真实成片和发布字段', async ({ page, request }) => {
  const id = await createDraft(page, 'douyin')
  await page.goto(`/douyin/films/${id}`)
  await expect(page.getByRole('button', { name: '复制全文' })).toBeDisabled()
  const videoStage = await page.locator('.video-field .media-stage').boundingBox()
  const emptyPick = await page.locator('.video-field .video-pick').boundingBox()
  const videoCard = page.locator('.body-card').filter({ has: page.locator('.video-field') })
  await expect(videoCard.locator('.body-card-name')).toHaveText('视频')
  await expect(videoCard.locator('.video-cover')).toHaveCount(1)
  await expect(page.locator('.body-card-name', { hasText: /^封面$/ })).toHaveCount(0)
  const coverPanel = await videoCard.locator('.video-cover').boundingBox()
  const coverLabel = await videoCard.locator('.video-cover-label').boundingBox()
  const coverCore = await videoCard.locator('.video-cover-core').boundingBox()
  const noteLabel = await videoCard.locator('.video-cover-note .body-col').boundingBox()
  const noteAdd = await videoCard.locator('.video-cover-note .field-row-add').boundingBox()
  const videoInfoRow = page.locator('.publish-info .publish-info-row').first()
  const videoInfoLabel = await videoInfoRow.locator('.publish-info-row-label').boundingBox()
  const videoInfoControl = await videoInfoRow.locator('.publish-info-row-control').boundingBox()
  if (!videoStage || !emptyPick || !coverPanel || !coverLabel || !coverCore || !noteLabel || !noteAdd || !videoInfoLabel || !videoInfoControl) {
    throw new Error('视频或封面区域未渲染')
  }
  expect(Math.abs(coverLabel.x - videoInfoLabel.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(noteLabel.x - videoInfoLabel.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(coverCore.x - videoInfoControl.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(noteAdd.x - videoInfoControl.x)).toBeLessThanOrEqual(1)
  expect(await videoCard.locator('.video-cover-label').evaluate((el) => getComputedStyle(el).fontSize)).toBe('12px')
  expect(await videoCard.locator('.video-cover-label').evaluate((el) => getComputedStyle(el).fontWeight)).toBe('600')
  // 发布信息卡与发布记录卡共用同一条内容列和标签列：两张卡的左缘、行标题列与控件列都同线。
  const cardAlign = await page.evaluate(() => {
    const box = (el: Element | null) => (el ? el.getBoundingClientRect() : null)
    const info = document.querySelector('.publish-info:not(.ship-record)')
    const record = document.querySelector('.publish-info.ship-record')
    if (!info || !record) return null
    const infoRow = info.querySelector('.publish-info-row')
    const recordRow = record.querySelector('.publish-info-row')
    return {
      infoCardX: box(info.querySelector('.publish-info-card'))?.x,
      recordCardX: box(record.querySelector('.publish-info-card'))?.x,
      infoLabelX: box(infoRow?.querySelector('.publish-info-row-label') ?? null)?.x,
      recordLabelX: box(recordRow?.querySelector('.publish-info-row-label') ?? null)?.x,
      infoControlX: box(infoRow?.querySelector('.publish-info-row-control') ?? null)?.x,
      recordControlX: box(recordRow?.querySelector('.publish-info-row-control') ?? null)?.x,
    }
  })
  if (!cardAlign) throw new Error('发布信息或发布记录卡未渲染')
  expect(Math.abs((cardAlign.recordCardX ?? 0) - (cardAlign.infoCardX ?? 0))).toBeLessThanOrEqual(1)
  expect(Math.abs((cardAlign.recordLabelX ?? 0) - (cardAlign.infoLabelX ?? 0))).toBeLessThanOrEqual(1)
  expect(Math.abs((cardAlign.recordControlX ?? 0) - (cardAlign.infoControlX ?? 0))).toBeLessThanOrEqual(1)
  expect(Math.abs(emptyPick.y - videoStage.y - 8)).toBeLessThanOrEqual(1)
  expect(Math.abs(videoStage.height - emptyPick.height - 16)).toBeLessThanOrEqual(1)
  expect(Math.abs(emptyPick.x + emptyPick.width / 2 - (videoStage.x + videoStage.width / 2))).toBeLessThanOrEqual(1)
  expect(coverPanel.y).toBeGreaterThanOrEqual(videoStage.y + videoStage.height)
  expect(Math.abs(coverLabel.x - noteLabel.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(coverCore.x - noteAdd.x)).toBeLessThanOrEqual(1)
  expect(coverCore.x - coverLabel.x).toBeGreaterThanOrEqual(60)
  await expect(videoCard.locator('.video-cover').getByRole('button', { name: '上传封面' })).toBeVisible()
  await expect(videoCard.locator('.video-cover').getByRole('button', { name: '选帧' })).toHaveCount(0)
  await expect(videoCard.locator('.video-cover').getByRole('toolbar', { name: '图片操作' })).toHaveCount(0)
  await page.locator('input[type=file][accept*="video/webm"]').setInputFiles({
    name: '成片 最终版.webm',
    mimeType: 'video/webm',
    buffer: readFileSync(VIDEO),
  })
  await expect(page.locator('.video-frame .video-skin-frame')).toBeVisible()
  const filledFrame = await page.locator('.video-field .video-frame').boundingBox()
  if (!filledFrame) throw new Error('视频框未渲染')
  expect(Math.abs(filledFrame.width - emptyPick.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(filledFrame.height - emptyPick.height)).toBeLessThanOrEqual(1)
  expect(Math.abs(filledFrame.x + filledFrame.width / 2 - (videoStage.x + videoStage.width / 2))).toBeLessThanOrEqual(1)
  await page.locator('.video-frame').hover()
  const fieldSkin = page.locator('.video-frame .video-skin-frame')
  await expect(fieldSkin.getByRole('button', { name: '播放', exact: true }).first()).toBeVisible()
  await expect(fieldSkin.locator('button.vf-fullscreen')).toHaveCount(1)
  await expect(fieldSkin.locator('button.media-pip-button')).toHaveCount(0)
  await expect(fieldSkin.getByRole('button', { name: /画中画/ })).toHaveCount(0)
  await expect.poll(async () => fieldSkin.locator('video').evaluate((element: HTMLVideoElement) => element.disablePictureInPicture)).toBe(true)
  await expect(fieldSkin).toHaveAttribute('data-tone', 'dark')
  const actions = page.locator('.video-field > .video-actions')
  await expect(actions).toBeVisible()
  const actionsBox = await actions.boundingBox()
  if (!actionsBox) throw new Error('视频悬浮工具条未渲染')
  const overlapsFrame =
    actionsBox.x < filledFrame.x + filledFrame.width &&
    actionsBox.x + actionsBox.width > filledFrame.x &&
    actionsBox.y < filledFrame.y + filledFrame.height &&
    actionsBox.y + actionsBox.height > filledFrame.y
  expect(overlapsFrame, 'onebis 工具条不应压在视频画面上').toBe(false)
  await page.setViewportSize({ width: 600, height: 900 })
  await expect.poll(async () => page.evaluate(() => {
    const actions = document.querySelector('.video-field > .video-actions')?.getBoundingClientRect()
    const frame = document.querySelector('.video-frame')?.getBoundingClientRect()
    if (!actions || !frame) return null
    return !(actions.x < frame.x + frame.width && actions.x + actions.width > frame.x && actions.y < frame.y + frame.height && actions.y + actions.height > frame.y)
  })).toBe(true)
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.locator('.video-frame').hover()
  const playerButtons = await fieldSkin.locator('button').evaluateAll((buttons) =>
    buttons
      .map((button) => button.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0)
      .map((rect) => ({ x: rect.x, y: rect.y, width: rect.width, height: rect.height })),
  )
  expect(playerButtons.length).toBeGreaterThan(0)
  for (const button of playerButtons) {
    const overlaps =
      button.x < actionsBox.x + actionsBox.width &&
      button.x + button.width > actionsBox.x &&
      button.y < actionsBox.y + actionsBox.height &&
      button.y + button.height > actionsBox.y
    expect(overlaps, 'Video.js 按钮不应与 onebis 悬浮工具条重叠').toBe(false)
  }
  const fieldVideo = page.locator('.video-frame video')
  await fieldSkin.locator('.vf-center-play').click()
  await expect.poll(async () => fieldVideo.evaluate((element: HTMLVideoElement) => element.paused)).toBe(false)
  await page.locator('.video-frame').hover()
  await fieldSkin.locator('button.vf-fullscreen').click()
  await expect.poll(async () => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
  await expect.poll(async () => page.evaluate(() => {
    const player = document.fullscreenElement
    const video = document.querySelector<HTMLVideoElement>('.video-frame video')
    if (!player || !video) return null
    const playerBox = player.getBoundingClientRect()
    const videoBox = video.getBoundingClientRect()
    return {
      fitsWidth: videoBox.width <= playerBox.width + 1,
      fitsHeight: Math.abs(videoBox.height - playerBox.height) <= 1,
      objectFit: getComputedStyle(video).objectFit,
    }
  })).toEqual({ fitsWidth: true, fitsHeight: true, objectFit: 'contain' })
  await page.evaluate(() => document.exitFullscreen())
  await expect.poll(async () => page.evaluate(() => document.fullscreenElement === null)).toBe(true)
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).video : `HTTP ${response.status()}`
  }, { timeout: 15000 }).toBe('成片 最终版.webm')
  const video = page.locator('.film-preview video').first()
  await expect(video).toBeVisible({ timeout: 30000 })
  await expect.poll(async () => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(1)
  await video.evaluate((element: HTMLVideoElement) => { element.currentTime = 0.2; void element.play() })
  await expect.poll(async () => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.2)
  await video.click()
  await expect.poll(async () => video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true)
  await video.press('Space')
  await expect.poll(async () => video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(false)
  await expect(video).toHaveJSProperty('controls', false)

  const title = page.getByLabel('标题', { exact: true })
  await title.fill('视频发布标题')
  await title.blur()
  const caption = page.getByLabel('发布说明', { exact: true })
  await caption.fill('真实发布说明')
  await caption.blur()
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).caption : ''
  }).toBe('真实发布说明')

  const coverRow = page.locator('.video-cover')
  await coverRow.getByRole('button', { name: '选帧' }).click()
  const coverDialog = page.getByRole('dialog', { name: '从视频选帧' })
  await expect(coverDialog).toBeVisible()
  await expect(coverDialog.getByRole('button', { name: /上传/ })).toHaveCount(0)
  const confirmCover = coverDialog.getByRole('button', { name: '设为封面' })
  await expect(confirmCover).toBeEnabled({ timeout: 15000 })
  const frameStrip = coverDialog.getByRole('radiogroup', { name: '选择封面帧' })
  const frameOptions = frameStrip.getByRole('radio')
  await expect(frameOptions).toHaveCount(16)
  await expect(coverDialog.locator('.cover-frame-option img').first()).toBeVisible({ timeout: 15000 })
  await expect(coverDialog.getByRole('button', { name: '上一帧' })).toHaveCount(0)
  await expect(coverDialog.getByRole('button', { name: '下一帧' })).toHaveCount(0)
  await expect(coverDialog.getByRole('slider', { name: '封面时间轴' })).toBeVisible()
  const timeLabel = coverDialog.locator('.cover-frame-time')
  await expect(timeLabel).toContainText('/ 0:01.19')
  const initialTime = (await timeLabel.textContent()) ?? ''
  await frameStrip.locator('.cover-frame-option').nth(2).click()
  await expect(frameOptions.nth(2)).toBeChecked()
  await expect(timeLabel).not.toHaveText(initialTime)
  const thirdTime = (await timeLabel.textContent()) ?? ''
  await frameOptions.nth(2).focus()
  await frameOptions.nth(2).press('ArrowLeft')
  await expect(frameOptions.nth(1)).toBeChecked()
  await expect(timeLabel).not.toHaveText(thirdTime)
  await expect(confirmCover).toBeEnabled()
  await confirmCover.click()
  await expect(coverDialog).toBeHidden()
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).cover : ''
  }, { timeout: 15000 }).toBe('cover-frame.jpg')
  await expect(video).toHaveAttribute('poster', new RegExp(`/media/douyin/${id}/assets/cover-frame\\.jpg`))
  await expect(page.locator('.video-frame .media-poster-image')).toHaveAttribute('src', new RegExp(`/media/douyin/${id}/assets/cover-frame\\.jpg$`))
  const coverActions = coverRow.getByRole('toolbar', { name: '图片操作' })
  await expect(coverActions).toHaveCount(1)
  await page.mouse.move(0, 0)
  await expect.poll(async () => coverActions.evaluate((element) => getComputedStyle(element).opacity)).toBe('0')
  await coverRow.hover()
  await expect.poll(async () => coverActions.evaluate((element) => getComputedStyle(element).opacity)).toBe('1')
  await expect(coverActions.getByRole('button', { name: '选帧' })).toBeVisible()
  await expect(coverActions.getByRole('button', { name: '上传封面' })).toBeVisible()
  await expect(coverActions.getByRole('button', { name: '替换图片' })).toHaveCount(0)
  await expect(coverActions.getByRole('button', { name: '删除' })).toBeVisible()
  await coverRow.locator('input[type="file"]').setInputFiles({ name: 'e2e-video-cover.png', mimeType: 'image/png', buffer: PNG })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).cover : ''
  }, { timeout: 15000 }).toBe('e2e-video-cover.png')
  await expect(video).toHaveAttribute('poster', new RegExp(`/media/douyin/${id}/assets/e2e-video-cover\\.png`))
  await expect(page.locator('.video-frame .media-poster-image')).toHaveAttribute('src', new RegExp(`/media/douyin/${id}/assets/e2e-video-cover\\.png$`))
  const filledCover = await page.locator('.video-cover-frame img').boundingBox()
  if (!filledCover) throw new Error('封面缩略图未渲染')
  expect(filledCover.width / filledCover.height).toBeCloseTo(3 / 4, 1)
  await expect(fieldSkin).toHaveAttribute('data-tone', 'light')
  await coverRow.hover()
  await expect(coverActions.getByRole('button', { name: '在文件管理器中显示' })).toBeVisible()
  await expect(coverActions.getByRole('button', { name: '复制图' })).toBeVisible()
  await caption.fill('封面上传后继续修改的说明')
  await caption.blur()
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).caption : ''
  }).toBe('封面上传后继续修改的说明')

  const beforeStage = await request.get(`/api/douyin/${id}`)
  const saved = await beforeStage.json()
  expect(saved.video).toBe('成片 最终版.webm')
  expect(saved.title).toBe('视频发布标题')
  expect(saved.caption).toBe('封面上传后继续修改的说明')
  const stage = await request.post(`/api/douyin/${id}/stage`, {
    data: { stage: 'review', expectedRevision: saved.revision },
    headers: { origin: e2eOrigin() },
  })
  expect(stage.ok()).toBe(true)
  await page.reload()
  await expect(page.locator('button.status-picker-trigger')).toContainText('审校')
  await page.getByRole('button', { name: '复制全文' }).click()
  await expect(page.locator('.studio-toast-viewport').getByText('已复制', { exact: true })).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toContain('视频发布标题')
  expect(copied).toContain('封面上传后继续修改的说明')
  expect(copied).not.toContain('分镜')

  await page.goto('/')
  await expect(page.locator('.home-platform-card').first()).toBeVisible()

  const range = await request.get(`/media/douyin/${id}/assets/成片 最终版.webm`, { headers: { range: 'bytes=0-1023' } })
  expect(range.status()).toBe(206)
  expect(range.headers()['content-range']).toContain('bytes 0-1023/')

  await page.goto(`/douyin/films/${id}`)
  await expect(page.locator('.video-frame video')).toHaveAttribute('src', new RegExp(`/media/douyin/${id}/assets/`))
  await expect(page.getByLabel('标题', { exact: true })).toHaveValue('视频发布标题')
  await expect(page.getByLabel('发布说明', { exact: true })).toHaveValue('封面上传后继续修改的说明')
  await expect(page.locator('.film-preview video')).toHaveAttribute('poster', /e2e-video-cover\.png/)
})

test('视频选帧用时间滚动条与可滚动帧带，按需解码且不出现上一帧下一帧按钮', async ({ page }) => {
  const id = await createDraft(page, 'douyin')
  await page.goto(`/douyin/films/${id}`)
  await page.locator('input[type=file][accept*="video/webm"]').setInputFiles({
    name: '20帧成片.webm',
    mimeType: 'video/webm',
    buffer: readFileSync(LANDSCAPE_VIDEO),
  })
  await expect(page.locator('.video-frame .video-skin-frame')).toBeVisible()
  await page.locator('.video-cover').getByRole('button', { name: '选帧' }).click()
  const coverDialog = page.getByRole('dialog', { name: '从视频选帧' })
  await expect(coverDialog.getByRole('button', { name: '设为封面' })).toBeEnabled({ timeout: 15000 })
  const frameOptions = coverDialog.getByRole('radiogroup', { name: '选择封面帧' }).getByRole('radio')
  await expect(frameOptions).toHaveCount(16)
  await expect(coverDialog.locator('.cover-frame-option img').first()).toBeVisible({ timeout: 15000 })
  const timeLabel = coverDialog.locator('.cover-frame-time')
  await expect(timeLabel).toContainText('0:00.00')
  await expect(timeLabel).toContainText('/ 0:00.55')
  await coverDialog.locator('.cover-frame-option').nth(1).click()
  await expect(frameOptions.nth(1)).toBeChecked()
  await expect(timeLabel).toContainText('0:00.04')
  const scrubber = coverDialog.getByRole('slider', { name: '封面时间轴' })
  await expect(scrubber).toBeVisible()
  await scrubber.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => Number(await scrubber.inputValue())).toBeGreaterThan(0.02)
  await expect(coverDialog.getByRole('button', { name: '上一帧' })).toHaveCount(0)
  await expect(coverDialog.getByRole('button', { name: '下一帧' })).toHaveCount(0)
  const strip = coverDialog.locator('.cover-frame-strip')
  await scrubber.press('End')
  await expect(frameOptions.last()).toBeChecked()
  await expect.poll(async () => strip.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
  await expect(coverDialog.locator('.cover-frame-option img')).toHaveCount(16, { timeout: 20000 })
  await expect(coverDialog.locator('.cover-frame-option').last().locator('img')).toBeVisible()
})

test('视频号稿件台共用同一视频字段与居中舞台', async ({ page }) => {
  const id = await createDraft(page, 'wechat-channels')
  await page.goto(`/wechat-channels/films/${id}`)
  await expect(page.locator('.video-field .media-stage .video-pick')).toBeVisible()
  await expect(page.locator('.video-field .video-pick .image-pick-label')).toHaveText('选择视频')
  await page.locator('input[type=file][accept*="video/webm"]').setInputFiles({
    name: '视频号成片.webm',
    mimeType: 'video/webm',
    buffer: readFileSync(VIDEO),
  })
  await expect(page.locator('.video-field .video-frame .video-skin-frame')).toBeVisible()
  await page.locator('.video-field .video-frame').hover()
  const toolbar = page.getByRole('toolbar', { name: '视频操作' })
  await expect(toolbar.getByRole('button', { name: '替换视频' })).toBeVisible()
  await expect(toolbar.getByRole('button', { name: '移除视频' })).toBeVisible()
})

test('视频上传期间修改说明，上传完成后仍会自动保存', async ({ page, request }) => {
  const id = await createDraft(page, 'douyin')
  await page.goto(`/douyin/films/${id}`)
  let releaseUpload = () => {}
  const gate = new Promise<void>((resolve) => { releaseUpload = resolve })
  await page.route('**/api/media/douyin/**/video', async (route) => {
    await gate
    await route.continue()
  })
  await page.locator('input[type=file][accept*="video/webm"]').setInputFiles({
    name: 'autosave.webm', mimeType: 'video/webm', buffer: readFileSync(VIDEO),
  })
  const caption = page.getByLabel('发布说明', { exact: true })
  await caption.fill('上传期间写下的说明')
  releaseUpload()
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    const detail = await response.json()
    return detail.video && detail.caption ? detail.caption : ''
  }, { timeout: 15000 }).toBe('上传期间写下的说明')
  await page.reload()
  await expect(page.getByLabel('发布说明', { exact: true })).toHaveValue('上传期间写下的说明')
})

test('替换、移除和上传失败都保留明确的成片状态', async ({ page, request }) => {
  const id = await createDraft(page, 'douyin')
  await page.goto(`/douyin/films/${id}`)
  const input = page.locator('input[type=file][accept*="video/mp4"]')
  await expect(input).toHaveCount(1)
  await input.setInputFiles({ name: 'first.mp4', mimeType: 'video/mp4', buffer: Buffer.from('first-video') })
  await expect(page.locator('.video-frame video')).toHaveCount(1)
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).video : ''
  }).toBe('first.mp4')
  const inline = page.locator('.video-frame video')
  await expect(inline).toHaveCount(1)
  await expect(inline).toHaveAttribute('src', new RegExp(`/media/douyin/${id}/assets/first\\.mp4$`))
  expect(await inline.evaluate((element: HTMLVideoElement) => element.controls)).toBe(false)
  await expect(page.locator('.video-frame .video-skin-frame')).toHaveCount(1)

  await input.setInputFiles({ name: 'second.mp4', mimeType: 'video/mp4', buffer: Buffer.from('second-video') })
  await expect(inline).toHaveAttribute('src', new RegExp(`/media/douyin/${id}/assets/second\\.mp4$`))
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).video : ''
  }).toBe('second.mp4')

  let failUpload = true
  await page.route('**/api/media/douyin/**/video', async (route) => {
    if (failUpload) await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: '上传失败，请重试' }) })
    else await route.continue()
  })
  const failed = page.waitForResponse((response) => response.url().includes('/api/media/douyin/') && response.url().endsWith('/video') && response.status() === 500)
  await input.setInputFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('broken-video') })
  await failed
  await expect(page.getByText(/上传失败，请重试/)).toBeVisible()
  await expect(inline).toHaveAttribute('src', new RegExp(`/media/douyin/${id}/assets/second\\.mp4$`))
  await expect(page.locator('.video-uploading')).toHaveCount(0)
  failUpload = false
  await page.unroute('**/api/media/douyin/**/video')

  await page.locator('.video-frame').hover()
  const remove = page.getByRole('button', { name: '移除视频', exact: true })
  await remove.click()
  await expect(page.locator('.video-frame')).toHaveCount(0)
  await expect(page.locator('.video-field .video-pick')).toBeVisible()
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).video : 'missing'
  }).toBe('')
})

test('视频标题、说明和成片进入撤销序列，版本恢复包含完整媒体快照', async ({ page, request }) => {
  const id = await createDraft(page, 'douyin')
  await page.goto(`/douyin/films/${id}`)
  const input = page.locator('input[type=file][accept*="video/mp4"]')
  await expect(input).toHaveCount(1)
  await input.setInputFiles({ name: 'version-one.mp4', mimeType: 'video/mp4', buffer: Buffer.from('version-one') })
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).video : ''
  }).toBe('version-one.mp4')
  const title = page.getByLabel('标题', { exact: true })
  await title.fill('第一版标题')
  await title.blur()
  const caption = page.getByLabel('发布说明', { exact: true })
  await caption.fill('第一版说明')
  await caption.blur()
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(caption).toHaveValue('')
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(caption).toHaveValue('第一版说明')
  await page.getByRole('button', { name: '版本', exact: true }).click()
  const currentRow = page.locator('.revision-version-item').first()
  await page.getByRole('button', { name: '命名最近一版', exact: true }).click()
  await page.getByRole('textbox', { name: '给这个版本起个名字' }).fill('第一版成片')
  await page.getByRole('button', { name: '保存名称' }).click()
  await expect(currentRow).toContainText('第一版成片')
  await page.getByRole('button', { name: '版本', exact: true }).click()

  await input.setInputFiles({ name: 'version-two.mp4', mimeType: 'video/mp4', buffer: Buffer.from('version-two') })
  await expect(page.locator('.video-frame video')).toHaveAttribute('src', new RegExp(`/media/douyin/${id}/assets/version-two\\.mp4$`))
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).video : ''
  }).toBe('version-two.mp4')
  await page.getByRole('button', { name: '版本', exact: true }).click()
  const oldRow = page.locator('.revision-version-item').filter({ hasText: '第一版成片' })
  const restore = oldRow.getByRole('button', { name: /^恢复此版本/ })
  await expect(restore).toBeEnabled()
  await restore.click()
  await expect(page.locator('.video-frame video')).toHaveAttribute('src', new RegExp(`/media/douyin/${id}/assets/version-one\\.mp4$`))
  await expect(title).toHaveValue('第一版标题')
  await expect(caption).toHaveValue('第一版说明')
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).video : ''
  }).toBe('version-one.mp4')
})

test('390px 视口打开移动预览，可以翻页并播放本地视频', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const imageId = await createDraft(page, 'xiaohongshu')
  await page.goto(`/xiaohongshu/notes/${imageId}`)
  await page.locator('input[type=file][accept*="image/png"]').last().setInputFiles([
    { name: 'mobile-first.png', mimeType: 'image/png', buffer: PNG },
    { name: 'mobile-second.png', mimeType: 'image/png', buffer: PNG },
  ])
  await expect(page.locator('.xhs-thumb')).toHaveCount(2)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const preview = page.locator('#desk-preview')
  await expect(preview).toBeVisible()
  await expect(preview.locator('.image-carousel-count')).toHaveText('1 / 2')
  await preview.getByRole('button', { name: '下一张图片' }).click()
  await expect(preview.locator('.image-carousel-count')).toHaveText('2 / 2')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(preview).not.toBeVisible()

  const filmId = await createDraft(page, 'douyin')
  await page.goto(`/douyin/films/${filmId}`)
  await page.locator('input[type=file][accept*="video/webm"]').setInputFiles({ name: 'mobile-video.webm', mimeType: 'video/webm', buffer: readFileSync(VIDEO) })
  await expect(page.locator('.video-frame video')).toHaveCount(1)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const video = preview.locator('video').first()
  await expect(video).toBeVisible({ timeout: 30000 })
  await expect.poll(async () => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
})

test('图片翻页不重挂载稿件标题输入', async ({ page, request }) => {
  const id = await createDraft(page, 'xiaohongshu')
  await page.goto(`/xiaohongshu/notes/${id}`)
  const input = page.locator('input[type=file][accept*="image/png"]').last()
  await expect(input).toHaveCount(1)
  await input.setInputFiles([
    { name: 'render-first.png', mimeType: 'image/png', buffer: PNG },
    { name: 'render-second.png', mimeType: 'image/png', buffer: PNG },
  ])
  const title = page.getByLabel('标题', { exact: true })
  await expect(title).toBeVisible()
  await expect.poll(async () => {
    const response = await request.get(`/api/xiaohongshu/${id}`)
    return response.ok() ? (await response.json()).images?.length ?? -1 : -2
  }).toBe(2)
  await expect(page.locator('[data-image-edit-index]')).toHaveCount(2)
  // 输入节点的身份在翻页前后保持不变，证明页码变化没有重挂载编辑区。
  const handle = await title.evaluateHandle((element) => element)
  await page.locator('[data-image-edit-index="1"] .xhs-thumb-select').click()
  await expect(page.locator('.image-carousel-count')).toHaveText('2 / 2')
  const sameNode = await title.evaluate((element, previous) => element === previous, handle)
  expect(sameNode).toBe(true)
})

test('公众号正文配图位共用四动作工具条，上传后保存生图说明、替换与删除图片', async ({ page, request }) => {
  const fixture = createStagedArticle('_e2e-image-field-wechat')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify({
      id: fixture.id,
      title: '配图位测试稿',
      status: 'draft',
      cover: { art: 'cover.png' },
      blocks: [{ type: 'figure', file: '', script: '', caption: '图注保留' }],
    }, null, 2)}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    const coverNote = page.locator('.image-field-note')
    await expect(coverNote.locator('button.field-row')).toContainText('生图说明')
    await expect(coverNote.locator('button.field-row')).not.toContainText('封面 · ')
    const wechatInfoRow = page.locator('.publish-info .publish-info-row').first()
    const wechatInfoLabel = await wechatInfoRow.locator('.publish-info-row-label').boundingBox()
    const wechatInfoControl = await wechatInfoRow.locator('.publish-info-row-control').boundingBox()
    const coverNoteLabel = await coverNote.locator('.body-col').boundingBox()
    const coverNoteAdd = await coverNote.locator('.field-row-add').boundingBox()
    if (!wechatInfoLabel || !wechatInfoControl || !coverNoteLabel || !coverNoteAdd) throw new Error('公众号封面说明或发布信息行未渲染')
    expect(Math.abs(coverNoteLabel.x - wechatInfoLabel.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(coverNoteAdd.x - wechatInfoControl.x)).toBeLessThanOrEqual(1)
    expect(await coverNote.locator('.body-col').evaluate((el) => getComputedStyle(el).fontSize)).toBe('12px')
    await coverNote.locator('button.field-row').click()
    await coverNote.locator('textarea').fill('封面只留暖色窗光。')
    await coverNote.locator('textarea').blur()
    await expect.poll(async () => {
      const response = await request.get(`/api/articles/${fixture.id}`)
      return (await response.json()).coverNote
    }).toBe('封面只留暖色窗光。')
    const figure = page.locator('.body-figure').first()
    await expect(figure.locator('.image-pick')).toBeVisible()
    await figure.locator('.image-field input[type=file]').setInputFiles({ name: 'figure.png', mimeType: 'image/png', buffer: PNG })
    await expect(figure.locator('.image-frame')).toBeVisible()
    await expect.poll(async () => {
      const response = await request.get(`/api/articles/${fixture.id}`)
      const detail = await response.json()
      return detail.blocks?.find((block: { type: string }) => block.type === 'figure')?.file
    }).toBe('figure.png')

    const frame = figure.locator('.image-frame')
    const field = figure.locator('.image-field')
    await frame.hover()
    await expect(field.getByRole('button', { name: '替换图片' })).toBeVisible()
    await expect(field.getByRole('button', { name: '在文件管理器中显示' })).toBeVisible()
    await expect(field.getByRole('button', { name: '复制图' })).toBeVisible()
    await expect(field.getByRole('button', { name: '删除图片' })).toBeVisible()

    await figure.locator('.body-figure-note button.field-row').click()
    await figure.locator('.body-figure-note textarea').fill('一张桌面俯拍的素材图。')
    await figure.locator('.body-figure-note textarea').blur()
    await expect.poll(async () => {
      const response = await request.get(`/api/articles/${fixture.id}`)
      const detail = await response.json()
      return detail.blocks?.find((block: { type: string }) => block.type === 'figure')?.script
    }).toBe('一张桌面俯拍的素材图。')
    await page.reload()
    await expect(coverNote.locator('button.field-row')).not.toContainText('封面 · ')
    await expect(coverNote.locator('button.field-row')).toContainText('1 行')
    await expect(figure.locator('.body-figure-note button.field-row')).toContainText('1 行')
    const captionLabel = await figure.locator('.body-figure-caption .body-col').boundingBox()
    const figureNoteLabel = await figure.locator('.body-figure-note .body-col').boundingBox()
    const frameBox = await figure.locator('.image-frame').boundingBox()
    if (!captionLabel || !figureNoteLabel || !frameBox) throw new Error('配图或图注未渲染')
    expect(Math.abs(figureNoteLabel.x - wechatInfoLabel.x)).toBeLessThanOrEqual(1)
    // 纵向图注的标签与图注文字、配图共用配图左缘，不为凑行标题列单独缩进。
    expect(Math.abs(captionLabel.x - frameBox.x)).toBeLessThanOrEqual(1)
    expect(await figure.locator('.body-figure-caption .body-col').evaluate((el) => getComputedStyle(el).fontSize)).toBe('12px')
    expect(await figure.locator('.body-figure-caption .body-col').evaluate((el) => getComputedStyle(el).fontWeight)).toBe('600')

    await figure.locator('.image-frame').hover()
    await figure.locator('.image-field input[type=file]').setInputFiles({ name: 'figure-2.png', mimeType: 'image/png', buffer: PNG })
    await expect.poll(async () => {
      const response = await request.get(`/api/articles/${fixture.id}`)
      const detail = await response.json()
      const block = detail.blocks?.find((item: { type: string }) => item.type === 'figure')
      return { file: block?.file, script: block?.script, caption: block?.caption }
    }).toEqual({ file: 'figure-2.png', script: '一张桌面俯拍的素材图。', caption: '图注保留' })

    await figure.locator('.image-frame').hover()
    await figure.locator('.image-field .image-actions-remove').click()
    await expect(figure.locator('.image-pick')).toBeVisible()
    await expect.poll(async () => {
      const response = await request.get(`/api/articles/${fixture.id}`)
      const detail = await response.json()
      const block = detail.blocks?.find((item: { type: string }) => item.type === 'figure')
      return { file: block?.file, script: block?.script, caption: block?.caption }
    }).toEqual({ file: '', script: '一张桌面俯拍的素材图。', caption: '图注保留' })
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('发布记录修改进入同一条撤销重做序列并随撤销落盘', async ({ page, request }) => {
  const cases = [
    { line: 'xiaohongshu' as const, path: (id: string) => `/xiaohongshu/notes/${id}`, outlet: 'xiaohongshu' },
    { line: 'juejin' as const, path: (id: string) => `/juejin/articles/${id}`, outlet: 'juejin' },
    { line: 'douyin' as const, path: (id: string) => `/douyin/films/${id}`, outlet: 'douyin' },
  ]
  for (const item of cases) {
    const id = await createDraft(page, item.line)
    const readShip = async () => {
      const response = await request.get(`/api/${item.line}/${id}`)
      return (await response.json()).ship[item.outlet]
    }
    await page.goto(item.path(id))
    const url = page.locator('.ship-url-input')
    await expect(url).toBeVisible()
    const link = `https://example.com/${item.line}`
    await url.fill(link)
    await url.blur()
    await expect.poll(async () => (await readShip()).url).toBe(link)
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')

    const metric = page.locator('.ship-metrics input').first()
    await metric.fill('12')
    await metric.blur()
    await expect.poll(async () => Object.values((await readShip()).stats?.metrics ?? {})[0]).toBe(12)
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')

    const undo = page.getByRole('button', { name: '撤销', exact: true })
    const redo = page.getByRole('button', { name: '重做', exact: true })
    await expect(undo).toBeEnabled()
    await undo.click()
    await expect.poll(async () => (await readShip()).stats).toBeNull()
    await expect(metric).toHaveValue('')
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')

    await expect(undo).toBeEnabled()
    await undo.click()
    await expect.poll(async () => (await readShip()).url).toBe('')
    await expect(url).toHaveValue('')
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')

    await expect(redo).toBeEnabled()
    await redo.click()
    await expect.poll(async () => (await readShip()).url).toBe(link)
    await expect(url).toHaveValue(link)
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')

    await expect(redo).toBeEnabled()
    await redo.click()
    await expect.poll(async () => Object.values((await readShip()).stats?.metrics ?? {})[0]).toBe(12)
    await expect(metric).toHaveValue('12')
  }
})

test('公众号封面换图和发布链接撤销重做后同步显示并落盘', async ({ page, request }) => {
  const fixture = createStagedArticle('_e2e-cover-undo-wechat')
  try {
    // 临时稿默认只写占位字节；这里放一张能正常解码的封面，验证图片元素与 src 同步变化。
    writeFileSync(path.join(path.dirname(fixture.sourcePath), 'assets', 'cover.png'), PNG)
    await page.goto(`/wechat/articles/${fixture.id}`)
    const field = page.locator('.pane-doc .image-field').filter({ has: page.locator('[data-edit="head.cover"]') })
    const cover = field.locator('img[data-edit="head.cover"]')
    await expect(cover).toBeVisible()
    await expect(cover).toHaveAttribute('src', /cover\.png$/)
    await field.locator('input[type=file]').first().setInputFiles({ name: 'cover-undo.png', mimeType: 'image/png', buffer: PNG })
    await expect.poll(async () => {
      const response = await request.get(`/api/articles/${fixture.id}`)
      return (await response.json()).cover?.art
    }).toBe('cover-undo.png')
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')

    const undo = page.getByRole('button', { name: '撤销', exact: true })
    const redo = page.getByRole('button', { name: '重做', exact: true })
    await expect(undo).toBeEnabled()
    await undo.click()
    await expect.poll(async () => {
      const response = await request.get(`/api/articles/${fixture.id}`)
      return (await response.json()).cover?.art
    }).toBe('cover.png')
    await expect(cover).toHaveAttribute('src', /cover\.png$/)
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')

    await expect(redo).toBeEnabled()
    await redo.click()
    await expect.poll(async () => {
      const response = await request.get(`/api/articles/${fixture.id}`)
      return (await response.json()).cover?.art
    }).toBe('cover-undo.png')
    await expect(cover).toHaveAttribute('src', /cover-undo\.png$/)
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')

    const url = page.locator('.ship-url-input')
    await url.fill('https://mp.weixin.qq.com/s/cover-undo')
    await url.blur()
    await expect.poll(async () => {
      const response = await request.get(`/api/articles/${fixture.id}`)
      return (await response.json()).ship?.wechat?.url
    }).toBe('https://mp.weixin.qq.com/s/cover-undo')
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
    await expect(undo).toBeEnabled()
    await undo.click()
    await expect.poll(async () => {
      const response = await request.get(`/api/articles/${fixture.id}`)
      return (await response.json()).ship?.wechat?.url
    }).toBe('')
    await expect(url).toHaveValue('')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

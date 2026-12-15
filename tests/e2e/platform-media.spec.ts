import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { e2eOrigin } from './origin.ts'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZrXsAAAAASUVORK5CYII=', 'base64')
const VIDEO = path.resolve(import.meta.dirname, '../fixtures/preview-video.webm')
const created: { line: string; id: string }[] = []

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

async function createDraft(page: Page, line: 'xiaohongshu' | 'jike' | 'douyin' | 'juejin') {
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
  await page.setViewportSize({ width: 1440, height: 1000 })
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
  await expect.poll(async () => {
    const response = await request.get(`/api/xiaohongshu/${id}`)
    const detail = await response.json()
    return detail.images?.[0] ?? ''
  }).toBe('封面 第一张.png')
  await expect(page.locator('.image-carousel-count')).toHaveText('1 / 3')
  const secondImage = page.locator('.image-carousel-slide[data-image-index="1"] img')
  await expect(secondImage).toHaveAttribute('src', new RegExp(`/media/xiaohongshu/${id}/assets/02-second\\.webp`))
  const imageResponse = await request.get(`/media/xiaohongshu/${id}/assets/02-second.webp`)
  expect(imageResponse.status()).toBe(200)
  expect(imageResponse.headers()['content-type']).toBe('image/webp')

  await page.locator('[data-image-edit-index="1"]').click()
  await expect(page.locator('.image-carousel-count')).toHaveText('2 / 3')
  await expect(page.locator('[data-image-edit-index="1"] .xhs-thumb-select')).toHaveAttribute('aria-pressed', 'true')

  const track = page.locator('.image-carousel-track')
  await track.evaluate((element) => { element.scrollLeft = element.clientWidth * 2 })
  await expect(page.locator('.image-carousel-count')).toHaveText('3 / 3')
  await expect(page.locator('[data-image-edit-index="2"] .xhs-thumb-select')).toHaveAttribute('aria-pressed', 'true')

  await track.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.image-carousel-count')).toHaveText('2 / 3')
  await page.reload()
  await expect(page.locator('.xhs-thumb')).toHaveCount(3)
  await page.locator('[data-image-edit-index="2"] .xhs-thumb-select').click()
  await expect(page.locator('.image-carousel-count')).toHaveText('3 / 3')

  await page.locator('[data-image-edit-index="2"] .xhs-thumb-remove').click()
  await expect(page.locator('.xhs-thumb')).toHaveCount(2)
  await expect(page.locator('.image-carousel-count')).toHaveText('2 / 2')
  await expect.poll(async () => {
    const response = await request.get(`/api/xiaohongshu/${id}`)
    return response.ok() ? (await response.json()).images.length : -1
  }).toBe(2)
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
})

test('标签输入保留正在键入的分隔符，失焦后解析并保存', async ({ page, request }) => {
  const id = await createDraft(page, 'juejin')
  await page.goto(`/juejin/articles/${id}`)
  const tags = page.getByRole('textbox', { name: '标签', exact: true })
  await tags.focus()
  await page.keyboard.type('React，效率', { delay: 20 })
  await expect(tags).toHaveValue('React，效率')
  await tags.blur()
  await expect(tags).toHaveValue('React，效率')
  await expect.poll(async () => {
    const response = await request.get(`/api/juejin/${id}`)
    const detail = await response.json()
    return detail.tags
  }).toEqual(['React', '效率'])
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
  await expect(page.getByRole('button', { name: '复制发布内容' })).toBeDisabled()
  await page.locator('input[type=file][accept*="video/webm"]').setInputFiles({
    name: '成片 最终版.webm',
    mimeType: 'video/webm',
    buffer: readFileSync(VIDEO),
  })
  await expect(page.locator('.video-file-name')).toHaveText(/成片 最终版\.webm/)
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

  const coverInput = page.locator('input[type=file][accept*="image/png"]').last()
  await caption.fill('真实发布说明')
  await coverInput.setInputFiles({ name: 'e2e-video-cover.png', mimeType: 'image/png', buffer: PNG })
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).cover : ''
  }).toBe('e2e-video-cover.png')
  await expect(video).toHaveAttribute('poster', new RegExp(`/media/douyin/${id}/assets/e2e-video-cover\\.png`))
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
  await page.getByRole('button', { name: '复制发布内容' }).click()
  await expect(page.locator('.studio-toast-viewport').getByText('已复制', { exact: true })).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toContain('视频发布标题')
  expect(copied).toContain('封面上传后继续修改的说明')
  expect(copied).not.toContain('分镜')

  await page.goto('/')
  const queueRow = page.locator('.queue-row').filter({ has: page.getByRole('link', { name: /视频发布标题/ }) }).first()
  await expect(queueRow).toBeVisible()
  await queueRow.getByRole('button', { name: '复制全文' }).click()
  await expect(page.locator('.studio-toast-viewport').getByText('已复制', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('封面上传后继续修改的说明')

  const range = await request.get(`/media/douyin/${id}/assets/成片 最终版.webm`, { headers: { range: 'bytes=0-1023' } })
  expect(range.status()).toBe(206)
  expect(range.headers()['content-range']).toContain('bytes 0-1023/')

  await page.goto(`/douyin/films/${id}`)
  await expect(page.locator('.video-file-name')).toHaveText(/成片 最终版\.webm/)
  await expect(page.getByLabel('标题', { exact: true })).toHaveValue('视频发布标题')
  await expect(page.getByLabel('发布说明', { exact: true })).toHaveValue('封面上传后继续修改的说明')
  await expect(page.locator('.film-preview video')).toHaveAttribute('poster', /e2e-video-cover\.png/)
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
  await expect(page.locator('.video-file-name')).toHaveText('first.mp4')
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).video : ''
  }).toBe('first.mp4')

  await input.setInputFiles({ name: 'second.mp4', mimeType: 'video/mp4', buffer: Buffer.from('second-video') })
  await expect(page.locator('.video-file-name')).toHaveText('second.mp4')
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
  await expect(page.locator('.video-file-name')).toHaveText('second.mp4')
  failUpload = false
  await page.unroute('**/api/media/douyin/**/video')

  const remove = page.getByRole('button', { name: '移除视频', exact: true })
  await remove.click()
  await expect(page.locator('.video-file-name')).toHaveCount(0)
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
  await expect(page.locator('.video-file-name')).toHaveText('version-two.mp4')
  await expect.poll(async () => {
    const response = await request.get(`/api/douyin/${id}`)
    return response.ok() ? (await response.json()).video : ''
  }).toBe('version-two.mp4')
  await page.getByRole('button', { name: '版本', exact: true }).click()
  const oldRow = page.locator('.revision-version-item').filter({ hasText: '第一版成片' })
  const restore = oldRow.getByRole('button', { name: /^恢复此版本/ })
  await expect(restore).toBeEnabled()
  await restore.click()
  await expect(page.locator('.video-file-name')).toHaveText('version-one.mp4')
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
  await expect(page.locator('.video-file-name')).toHaveText('mobile-video.webm')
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

import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'
import { e2eOrigin } from './origin.ts'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'

const created: { line: string; id: string }[] = []

test.use({ viewport: { width: THREE_PANE_VIEWPORT.width, height: 1000 } })
const paragraph = (text: string) => [{ type: 'paragraph', text }]
const evidenceImage = readFileSync(path.resolve('examples/xiaohongshu/items/01/assets/01-1.png'))
const evidenceVideo = path.resolve(import.meta.dirname, '../fixtures/preview-video.webm')

async function createDraft(page: Page, line: string) {
  const response = await page.request.post(`/api/${line}`, { data: {}, headers: { origin: e2eOrigin() } })
  expect(response.ok(), await response.text()).toBe(true)
  const detail = await response.json()
  created.push({ line, id: detail.id })
  return detail as { id: string; revision: string }
}

async function patch(page: Page, line: string, id: string, revision: string, data: Record<string, unknown>) {
  const response = await page.request.patch(`/api/${line}/${id}`, {
    data: { ...data, expectedRevision: revision },
    headers: { origin: e2eOrigin() },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return response.json()
}

async function uploadEvidence(page: Page, line: string, id: string, kind: 'image' | 'video', name: string, buffer: Buffer): Promise<string> {
  const response = await page.request.post(`/api/media/${line}/${id}/${kind}`, {
    headers: {
      origin: e2eOrigin(),
      'content-type': kind === 'image' ? 'image/png' : 'video/webm',
      'x-file-name': encodeURIComponent(name),
    },
    data: buffer,
  })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json() as { file: string }).file
}

/** 发布信息标题写在编辑区左侧块名槽：挂在卡片外，与正文块名共用同一条右缘，右距 10 像素；标题与首行行标题同中线（卡片上内边距 6 + (行最小高 54 − 行高 16.2) ÷ 2 ≈ 25 像素），白卡 12 像素圆角、行 8 像素圆角。 */
async function expectGutterInfoTitle(page: Page, name = '发布信息') {
  const section = page.getByRole('region', { name, exact: true })
  const title = section.locator('.publish-info-title')
  await expect(title).toHaveText(name)
  await expect(page.locator('.publish-info-card .publish-info-title')).toHaveCount(0)
  await expect(title).toHaveCSS('font-size', '12px')
  await expect(title).toHaveCSS('font-weight', '600')
  await expect(section.locator('.publish-info-row-label').first()).toHaveCSS('font-size', '12px')
  await expect(section.locator('.publish-info-row-label').first()).toHaveCSS('font-weight', '600')
  const box = await section.evaluate((section) => {
    const title = section.querySelector(':scope > .publish-info-title')!.getBoundingClientRect()
    const cardEl = section.querySelector('.publish-info-card')!
    const card = cardEl.getBoundingClientRect()
    const rowEl = section.querySelector('.publish-info-row')!
    const rowLabel = section.querySelector('.publish-info-row-label')!.getBoundingClientRect()
    const name = document.querySelector('.ship-scroll .body-card-name')!.getBoundingClientRect()
    const boxCard = document.querySelector('.ship-scroll .body-card')!
    return {
      titleRight: title.right,
      titleTop: title.top,
      rowLabelTop: rowLabel.top,
      cardLeft: card.left,
      cardTop: card.top,
      nameRight: name.right,
      cardRadius: parseFloat(getComputedStyle(cardEl).borderTopLeftRadius),
      rowRadius: parseFloat(getComputedStyle(rowEl).borderTopLeftRadius),
      bodyCardRadius: parseFloat(getComputedStyle(boxCard).borderTopLeftRadius),
    }
  })
  expect(Math.round(box.titleRight)).toBe(Math.round(box.nameRight))
  expect(Math.round(box.cardLeft - box.titleRight)).toBe(10)
  expect(Math.abs(box.titleTop - box.rowLabelTop)).toBeLessThanOrEqual(1)
  expect(Math.round(box.titleTop - box.cardTop)).toBe(25)
  expect(box.cardRadius).toBe(12)
  expect(box.rowRadius).toBe(8)
  expect(box.cardRadius).toBe(box.bodyCardRadius)
}

async function seedVisualMedia(page: Page, line: string, id: string, revision: string, blocks?: unknown[]): Promise<string> {
  if (!captureVisualEvidence && line !== 'appinn') return revision
  const data: Record<string, unknown> = {}
  if (line === 'xiaohongshu' || line === 'wechat-pic') {
    data.images = [
      await uploadEvidence(page, line, id, 'image', 'evidence-one.png', evidenceImage),
      await uploadEvidence(page, line, id, 'image', 'evidence-two.png', evidenceImage),
    ]
  }
  if (line === 'x' || line === 'weibo' || line === 'threads' || line === 'bluesky' || line === 'mastodon') {
    data.images = [
      await uploadEvidence(page, line, id, 'image', 'evidence-one.png', evidenceImage),
      await uploadEvidence(page, line, id, 'image', 'evidence-two.png', evidenceImage),
    ]
  }
  if (line === 'jike') {
    const first = await uploadEvidence(page, line, id, 'image', 'evidence-one.png', evidenceImage)
    const second = await uploadEvidence(page, line, id, 'image', 'evidence-two.png', evidenceImage)
    const current = await page.request.get(`/api/jike/${id}`)
    const detail = await current.json() as { segments: unknown[] }
    data.segments = [detail.segments[0], { type: 'image', file: first }, detail.segments[1], { type: 'image', file: second }]
  }
  if (line === 'juejin' || line === 'sspai') {
    data.coverFile = await uploadEvidence(page, line, id, 'image', 'evidence-cover.png', evidenceImage)
  }
  if (line === 'appinn' && blocks) {
    const file = await uploadEvidence(page, line, id, 'image', 'evidence-screenshot.png', evidenceImage)
    data.blocks = [{ type: 'figure', file, script: '', caption: '软件界面截图' }, ...blocks]
  }
  if (line === 'douyin' || line === 'wechat-channels') {
    data.video = await uploadEvidence(page, line, id, 'video', 'evidence-video.webm', readFileSync(evidenceVideo))
    data.cover = await uploadEvidence(page, line, id, 'image', 'evidence-video-cover.png', evidenceImage)
  }
  if (Object.keys(data).length === 0) return revision
  const saved = await patch(page, line, id, revision, data)
  return saved.revision as string
}

async function expectMediaReady(page: Page) {
  const pane = page.locator('#desk-preview')
  await expect.poll(() => pane.locator('img').evaluateAll((images) => images.every((element) => {
    const image = element as HTMLImageElement
    return image.complete && image.naturalWidth > 0
  }))).toBe(true)
  await expect.poll(() => pane.locator('video').evaluateAll((videos) => videos.every((element) => (element as HTMLVideoElement).readyState >= 1))).toBe(true)
}

async function openDraft(page: Page, line: string, id: string) {
  const route = line === 'x' || line === 'weibo' || line === 'threads' || line === 'bluesky' || line === 'mastodon' || line === 'jike' ? 'posts' : line === 'xiaohongshu' || line === 'wechat-pic' ? 'notes' : line === 'douyin' || line === 'wechat-channels' ? 'films' : 'articles'
  await page.goto(`/${line}/${route}/${id}`)
  await expect(page.locator(`[data-platform="${line}"]`).first()).toBeVisible({ timeout: 20000 })
}

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  expect(overflow, '页面不应出现横向溢出').toBe(false)
}

const visualEvidence = path.resolve(import.meta.dirname, '../../.tmp/platform-visual')
const captureVisualEvidence = process.env.PLATFORM_VISUAL_EVIDENCE === '1'

async function inspectWidths(page: Page, line: string) {
  for (const width of [1100, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    await expectNoOverflow(page)
  }
  await page.setViewportSize({ width: 1716, height: 1000 })
  if (captureVisualEvidence) {
    await expectMediaReady(page)
    mkdirSync(visualEvidence, { recursive: true })
    await page.screenshot({ path: path.join(visualEvidence, `${line}-1716.png`), fullPage: false, animations: 'disabled' })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  const listToggle = page.locator('.pane-list-toggle')
  if (await listToggle.getAttribute('aria-expanded') === 'true') await listToggle.click()
  await expect.poll(async () => page.locator('#desk-list').evaluate((element) => Math.round(element.getBoundingClientRect().right))).toBeLessThanOrEqual(80)
  const toggle = page.getByRole('button', { name: '预览', exact: true })
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
  const pane = page.locator('#desk-preview')
  await expect(pane).toBeVisible()
  await expect.poll(async () => pane.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return Math.round(rect.right) === innerWidth && Math.round(rect.left) >= 0
  })).toBe(true)
  await expectNoOverflow(page)
  if (captureVisualEvidence) {
    await expectMediaReady(page)
    await page.screenshot({ path: path.join(visualEvidence, `${line}-390.png`), fullPage: false, animations: 'disabled' })
  }
  await page.setViewportSize({ width: 1716, height: 1000 })
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
}

test.afterEach(async ({ request }) => {
  for (const item of created.splice(0)) {
    await request.delete(`/api/${item.line}/${encodeURIComponent(item.id)}`, { headers: { origin: e2eOrigin() } }).catch(() => undefined)
  }
})

for (const line of ['x', 'weibo', 'threads', 'bluesky', 'mastodon', 'jike']) {
  test(`${line} 不公开内部标题，正文和平台字段进入对应场景`, async ({ page }) => {
    const draft = await createDraft(page, line)
    const saved = await patch(page, line, draft.id, draft.revision, line === 'jike' ? {
      title: '只给编辑看的管理标题',
      segments: [{ type: 'text', text: '可以直接发布的正文。' }, { type: 'topic', topic: '效率' }],
    } : {
      title: '只给编辑看的管理标题',
      body: '可以直接发布的正文。',
    })
    await seedVisualMedia(page, line, draft.id, saved.revision)
    await openDraft(page, line, draft.id)
    const preview = page.locator(`[data-platform="${line}"][data-preview-scene="detail"]`)
    await expect(preview).toContainText('可以直接发布的正文。')
    await expect(preview).not.toContainText('只给编辑看的管理标题')
    await expect(preview).toHaveClass(/is-timeline/)
    const mainAvatar = preview.locator('.preview-avatar[data-preview-role="avatar"]')
    await expect(mainAvatar).toBeVisible()
    await expect(preview.locator('.preview-post-content')).toBeVisible()
    const avatarBox = await mainAvatar.boundingBox()
    const bodyBox = await preview.locator('.preview-post-content').boundingBox()
    const authorAboveBody = line === 'x' || line === 'weibo' || line === 'bluesky' || line === 'mastodon' || line === 'jike'
    expect(avatarBox && bodyBox && (authorAboveBody ? avatarBox.y < bodyBox.y : avatarBox.x < bodyBox.x)).toBe(true)
    const actionCount = await preview.locator('.social-actions .social-action').count()
    const expectedActions = { x: 6, weibo: 3, threads: 4, bluesky: 6, mastodon: 6, jike: 4 }[line]
    expect(actionCount).toBe(expectedActions)
    await expect(page.locator('.body-card .body-stats')).toHaveCount(0)
    await expect(page.locator('.ship-head-actions .manuscript-status')).toHaveCount(0)
    await expect(page.locator('.ship-statusbar .manuscript-status')).toContainText(/10 字/)
    if (line === 'jike') await expect(preview).toContainText('#效率')
    expect(saved.title).toBe('只给编辑看的管理标题')
    await inspectWidths(page, line)
    await page.getByRole('button', { name: '信息流', exact: true }).click()
    const feed = page.locator(`[data-platform="${line}"][data-preview-scene="feed"]`)
    await expect(feed).toContainText('可以直接发布的正文。')
    await expect(feed).not.toContainText('只给编辑看的管理标题')
  })
}

for (const line of ['x', 'weibo', 'threads', 'bluesky', 'mastodon']) {
  test(`${line} 的正文工具插入平台话题和提及，配图随稿保存并进入预览`, async ({ page, request }) => {
    const draft = await createDraft(page, line)
    await openDraft(page, line, draft.id)
    await expect(page.locator('[data-edit="field.images"]')).toHaveCount(0)
    const body = page.getByRole('textbox', { name: '正文', exact: true })
    await body.fill('今天记录一个发现')
    await body.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(2, 4))
    await page.getByRole('toolbar', { name: '插入发布内容' }).getByRole('button', { name: '话题', exact: true }).click()
    const closing = line === 'weibo' ? '#' : ''
    await expect(body).toHaveValue(`今天#记录${closing}一个发现`)
    await expect.poll(() => body.evaluate((element: HTMLTextAreaElement) => element.selectionStart)).toBe(`今天#记录${closing}`.length)
    await body.evaluate((element: HTMLTextAreaElement) => {
      element.setSelectionRange(element.value.indexOf('#'), element.value.indexOf('一个'))
    })
    await page.getByRole('toolbar', { name: '插入发布内容' }).getByRole('button', { name: '话题', exact: true }).click()
    await expect(body).toHaveValue(`今天#记录${closing}一个发现`)
    await expect.poll(() => body.evaluate((element: HTMLTextAreaElement) => element.selectionStart)).toBe(`今天#记录${closing}`.length)
    await body.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(element.value.length, element.value.length))
    await page.getByRole('toolbar', { name: '插入发布内容' }).getByRole('button', { name: '提及', exact: true }).click()
    await expect(body).toHaveValue(`今天#记录${closing}一个发现@`)

    const input = page.locator('input[type=file][accept*="image/png"]').last()
    await input.setInputFiles([
      { name: 'post-one.png', mimeType: 'image/png', buffer: evidenceImage },
      { name: 'post-two.png', mimeType: 'image/png', buffer: evidenceImage },
    ])
    await expect(page.locator('.post-thumbs .xhs-thumb')).toHaveCount(2)
    const firstThumb = page.locator('.post-thumbs .xhs-thumb').first()
    const thumbImage = firstThumb.locator('img')
    const removeThumb = firstThumb.getByRole('button', { name: '删除', exact: true })
    await expect(thumbImage).toBeVisible()
    await firstThumb.hover()
    await expect(removeThumb).toBeVisible()
    await expect(firstThumb.locator('.image-actions')).toHaveCSS('opacity', '1')
    const imageBox = await thumbImage.boundingBox()
    const removeBox = await removeThumb.boundingBox()
    expect(imageBox && removeBox).toBeTruthy()
    expect(removeBox!.y).toBeGreaterThanOrEqual(imageBox!.y)
    expect(removeBox!.y).toBeLessThan(imageBox!.y + imageBox!.height)
    expect(removeBox!.x + removeBox!.width).toBeLessThanOrEqual(imageBox!.x + imageBox!.width)
    await expect(page.locator('.preview-post-content img').first()).toBeVisible()
    await expect(page.locator('[data-edit="field.images"]')).toBeVisible()
    await expect.poll(async () => {
      const response = await request.get(`/api/${line}/${draft.id}`)
      const detail = await response.json()
      return { body: detail.body, images: detail.images }
    }).toEqual({ body: `今天#记录${closing}一个发现@`, images: ['post-one.png', 'post-two.png'] })
    await expect(page.locator('.post-thumbs .xhs-thumb').first().locator('img')).toHaveAttribute('alt', '动态配图 1')
    await expect(page.locator('.post-thumbs .xhs-thumb').nth(1).locator('img')).toHaveAttribute('alt', '动态配图 2')

    await page.reload()
    await expect(page.getByRole('textbox', { name: '正文', exact: true })).toHaveValue(`今天#记录${closing}一个发现@`)
    await expect(page.locator('.post-thumbs .xhs-thumb')).toHaveCount(2)
    await expect(page.locator('.preview-post-content img')).toHaveCount(2)
    const remaining = page.locator('.post-thumbs .xhs-thumb').first()
    await remaining.hover()
    await remaining.locator('.image-actions-remove').click()
    await expect(page.locator('.post-thumbs .xhs-thumb')).toHaveCount(1)
    const last = page.locator('.post-thumbs .xhs-thumb').first()
    await last.hover()
    await last.locator('.image-actions-remove').click()
    await expect(page.locator('.post-thumbs .xhs-thumb')).toHaveCount(0)
    await expect(page.locator('[data-edit="field.images"]')).toHaveCount(0)
    await expect.poll(async () => {
      const response = await request.get(`/api/${line}/${draft.id}`)
      return (await response.json()).images
    }).toEqual([])
  })
}

for (const line of ['xiaohongshu', 'wechat-pic']) {
  test(`${line} 显示公开标题、正文、图片和话题`, async ({ page }) => {
    const draft = await createDraft(page, line)
    const saved = await patch(page, line, draft.id, draft.revision, {
      title: '公开笔记标题',
      body: '笔记正文。',
      topics: line === 'xiaohongshu' ? ['沟通'] : undefined,
    })
    await seedVisualMedia(page, line, draft.id, saved.revision)
    await openDraft(page, line, draft.id)
    const preview = page.locator(`[data-platform="${line}"][data-preview-scene="detail"]`)
    await expect(preview).toContainText('公开笔记标题')
    await expect(preview).toContainText('笔记正文。')
    if (line === 'xiaohongshu') {
      await expect(preview).toContainText('#沟通')
      // 只有一项发布信息也收进同一张白卡，不再用淡填充单行；签面仍只显示词条，不带 #。
      await expectGutterInfoTitle(page)
      const info = page.getByRole('region', { name: '发布信息', exact: true })
      const single = info.locator('.publish-info-row-topics')
      await expect(single).toHaveCount(1)
      expect(await single.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
      const chip = info.locator('.topic-chip').first()
      await expect(chip).toHaveText('沟通')
      await expect(chip).toHaveCSS('height', '28px')
      await expect(info.locator('.topic-chip-input')).toHaveAttribute('placeholder', '添加话题')
    }
    expect(saved.images).toEqual([])
    await inspectWidths(page, line)
    await page.getByRole('button', { name: '信息流', exact: true }).click()
    const feed = page.locator(`[data-platform="${line}"][data-preview-scene="feed"]`)
    await expect(feed).toContainText('公开笔记标题')
    if (line === 'xiaohongshu') {
      expect(await page.locator('.note-feed-card').count()).toBeGreaterThan(0)
      const columns = await page.locator('.note-feed-grid').evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)
      expect(columns).toBe(2)
      await expect(page.locator('.note-feed-card .note-feed-like').first()).toHaveAttribute('aria-label', '赞')
    }
    if (captureVisualEvidence) await page.screenshot({ path: path.join(visualEvidence, `${line}-feed.png`), animations: 'disabled' })
  })
}

const articleCases = [
  { line: 'zhihu', fields: { title: '公开问题：如何推进？', blocks: paragraph('回答正文。') }, text: ['公开问题：如何推进？', '回答正文。'] },
  { line: 'v2ex', fields: { title: '公开帖子标题', node: '程序员', blocks: paragraph('节点帖正文。') }, text: ['程序员', '公开帖子标题', '节点帖正文。'] },
  { line: 'juejin', fields: { title: '掘金文章标题', category: '前端', tags: ['React'], summary: '掘金摘要', coverFile: '', blocks: paragraph('掘金正文。') }, text: ['前端', '掘金文章标题', 'React', '掘金正文。'], feedText: ['掘金摘要', 'React'] },
  { line: 'sspai', fields: { title: '少数派标题', tags: ['效率'], declaration: 'direct-interest', blocks: paragraph('少数派正文。') }, text: ['少数派标题', '效率', '存在直接利益关系', '少数派正文。'] },
  { line: 'appinn', fields: { title: '小众软件标题', category: '效率', tags: ['工具'], summary: '一句简介', websiteUrl: 'https://example.com/app', price: '免费', blocks: paragraph('小众软件正文。') }, text: ['效率', '小众软件标题', '工具', '小众软件正文。', '一句简介', 'https://example.com/app', '免费'], feedText: ['一句简介'] },
] as const

for (const testCase of articleCases) {
  test(`${testCase.line} 按公开字段渲染详情、信息流和分享`, async ({ page }) => {
    const draft = await createDraft(page, testCase.line)
    const saved = await patch(page, testCase.line, draft.id, draft.revision, testCase.fields as Record<string, unknown>)
    const fields = testCase.fields as Record<string, unknown>
    await seedVisualMedia(page, testCase.line, draft.id, saved.revision, fields.blocks as unknown[])
    if (testCase.line === 'zhihu') {
      await page.route(`**/api/zhihu/${draft.id}`, async (route) => {
        const response = await route.fetch()
        const json = await response.json() as Record<string, unknown>
        json.tags = ['跨平台残留']
        json.summary = '不应显示的摘要'
        json.coverFile = 'residual.png'
        await route.fulfill({ response, json })
      })
    }
    await openDraft(page, testCase.line, draft.id)
    if (testCase.line === 'zhihu') {
      await expect(page.getByRole('region', { name: '发布信息', exact: true })).toHaveCount(0)
      await expectGutterInfoTitle(page, '发布记录')
    } else {
      await expectGutterInfoTitle(page)
    }
    if (testCase.line === 'v2ex') {
      const info = page.getByRole('region', { name: '发布信息', exact: true })
      await expect(info.locator('.publish-info-row')).toHaveCount(1)
      await expect(info.locator('.publish-info-row-label')).toHaveText('节点')
    }
    if (testCase.line === 'appinn') {
      // 发布信息分组卡：标题写在左侧块名槽不占卡片，只保留行间分隔线；整卡悬浮描外框、字段行不重复描边，聚焦只在行底画 2 像素强调色指示线。
      const info = page.getByRole('region', { name: '发布信息', exact: true })
      const controlLefts = await info.locator('.publish-info-row').evaluateAll((rows) => rows.map((row) => Math.round(row.querySelector('.publish-info-row-control')!.getBoundingClientRect().left)))
      expect(controlLefts.length).toBeGreaterThan(1)
      expect(new Set(controlLefts).size).toBe(1)
      const firstSetting = info.locator('.publish-info-row').first()
      const labelOffset = await firstSetting.evaluate((row) => {
        const label = row.querySelector('.publish-info-row-label')!.getBoundingClientRect()
        const control = row.querySelector('.publish-info-row-control')!.getBoundingClientRect()
        return Math.round(control.left - label.left)
      })
      expect(labelOffset).toBeGreaterThanOrEqual(73)
      const tagChip = info.locator('.topic-chip').first()
      await expect(tagChip).toContainText('工具')
      await expect(tagChip).not.toContainText('#')
      await expect(tagChip).toHaveCSS('height', '28px')
      expect(await tagChip.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThan(100)
      await expect(info.locator('.topic-chip-input')).toHaveAttribute('placeholder', '添加标签')
      const firstInput = firstSetting.locator('.ship-input').first()
      await expect(firstInput).toHaveCSS('border-bottom-width', '0px')
      await firstSetting.hover()
      await expect(firstSetting).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await expect(firstSetting).toHaveCSS('box-shadow', 'none')
      await expect.poll(() => info.locator('.publish-info-card').evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(/0px 0px 0px 2px/)
      await firstInput.focus()
      await expect.poll(() => firstSetting.evaluate((el) => getComputedStyle(el).boxShadow)).toContain('inset')
      await expect.poll(() => firstSetting.evaluate((el) => getComputedStyle(el).boxShadow)).toContain('-2px')
      await expect.poll(() => firstSetting.evaluate((el) => getComputedStyle(el).boxShadow)).toContain('rgb(53, 88, 200)')
      await firstInput.blur()
    }
    if (testCase.line === 'sspai') {
      // 发布信息里的利益声明下拉是行内无边框变体，不能落回字段下拉的填充胶囊外观。
      const declaration = page.getByRole('region', { name: '发布信息', exact: true }).locator('.publish-info-row-select')
      await expect(declaration).toHaveCSS('height', '36px')
      await expect(declaration).toHaveCSS('border-top-width', '0px')
      await expect(declaration).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    }
    const preview = page.locator(`[data-platform="${testCase.line}"][data-preview-scene="detail"]`)
    for (const text of testCase.text) await expect(preview).toContainText(text)
    if (testCase.line === 'zhihu') {
      await expect(preview.locator('.outbox-block-body')).toContainText('回答正文。')
      await expect(preview.locator('.zhihu-question > span')).toHaveCount(0)
      await expect(preview.locator('.preview-actions-answer .sr-only')).toHaveCount(0)
      await expect(preview.locator('.preview-actions-answer > .preview-action-button').first()).toHaveAttribute('aria-label', '赞同')
    }
    if (testCase.line === 'v2ex') {
      await expect(preview.locator('.preview-actions')).toHaveCount(0)
      await expect(preview.locator('.v2ex-reply-entry')).toHaveText('回复')
    }
    if (testCase.line === 'zhihu') {
      await expect(preview).not.toContainText('跨平台残留')
      await expect(preview).not.toContainText('不应显示的摘要')
      await expect(preview.locator('.article-cover')).toHaveCount(0)
    }
    if (testCase.line === 'appinn') {
      await expect(preview.locator('.preview-author-name')).toHaveCount(0)
      await expect(preview.locator('.preview-submission > div')).toHaveCount(3)
      await expect(preview.locator('.preview-submission a')).toHaveAttribute('href', 'https://example.com/app')
    } else await expect(preview.locator('.preview-author-name')).not.toBeEmpty()
    const avatar = preview.locator('.preview-avatar img')
    if (await avatar.count()) {
      await avatar.evaluate((element) => element.dispatchEvent(new Event('error')))
      await expect(preview.locator('.preview-avatar:not(img)')).toHaveCount(1)
      await expect(preview.locator('.preview-avatar img')).toHaveCount(0)
    }
    await inspectWidths(page, testCase.line)
    const scenes = await page.locator('.outbox-scene-switch button').allTextContents()
    const list = page.locator(`[data-platform="${testCase.line}"][data-preview-scene="${testCase.line === 'v2ex' ? 'node-list' : 'feed'}"]`)
    if (scenes.includes('信息流') || scenes.includes('节点列表')) {
      await page.getByRole('button', { name: scenes.includes('节点列表') ? '节点列表' : '信息流', exact: true }).click()
      await expect(list).toContainText(testCase.fields.title)
      for (const text of 'feedText' in testCase ? testCase.feedText : []) await expect(list).toContainText(text)
      await expect(list.locator('.outbox-block-body')).toHaveCount(0)
      if (testCase.line === 'zhihu') await expect(list).not.toContainText('不应显示的摘要')
      if (testCase.line === 'appinn') {
        await expect(list.locator('.platform-feed-cover')).toHaveCount(1)
        await expect(list.locator('.preview-submission')).toHaveCount(0)
        await expect(list).not.toContainText('https://example.com/app')
        await expect(list).not.toContainText('免费')
      }
      if (captureVisualEvidence) await page.screenshot({ path: path.join(visualEvidence, `${testCase.line}-${testCase.line === 'v2ex' ? 'node-list' : 'feed'}.png`), animations: 'disabled' })
    }
    expect(scenes).not.toContain('分享卡片')
    expect(scenes).not.toContain('转发卡片')
    if (testCase.line === 'v2ex') {
      const input = page.getByLabel('节点', { exact: true })
      await input.fill('节点修改后')
      await input.blur()
      await expect(list).toContainText('节点修改后')
      await page.getByRole('button', { name: '撤销', exact: true }).click()
      await expect(input).toHaveValue('程序员')
      await page.getByRole('button', { name: '重做', exact: true }).click()
      await expect(input).toHaveValue('节点修改后')
      await page.getByRole('button', { name: '详情', exact: true }).click()
      await expect(preview).toContainText('节点修改后')
    }
  })
}

test('wechat 长文保留块编辑，原文链接可保存并进入详情和分享卡片', async ({ page }) => {
  const fixture = createStagedArticle('_studio-wechat-source-e2e')
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    const input = page.getByLabel('原文链接', { exact: true })
    await expect(input).toBeVisible()
    const info = page.getByRole('region', { name: '发布信息', exact: true })
    await expect(info.locator('.publish-info-title')).toHaveText('发布信息')
    await expect(info.locator('.publish-info-row-label')).toHaveText('原文链接')
    await input.fill('https://example.com/original')
    await input.blur()
    await expect.poll(async () => {
      const response = await page.request.get(`/api/articles/${fixture.id}`)
      const detail = await response.json()
      return detail.sourceUrl
    }).toBe('https://example.com/original')
    await page.reload()
    await expect(page.getByLabel('原文链接', { exact: true })).toHaveValue('https://example.com/original')
    await expect(page.locator('.phone-source-link')).toHaveAttribute('href', 'https://example.com/original')
    await expect(page.locator('.phone-body')).toContainText('一段可核对的测试内容。')
    await expect(page.locator('.article-cover')).toHaveCount(0)
    await page.getByLabel('摘要', { exact: true }).fill('转发卡摘要')
    await page.getByLabel('摘要', { exact: true }).blur()
    await expect.poll(async () => {
      const response = await page.request.get(`/api/articles/${fixture.id}`)
      const detail = await response.json()
      return detail.digest
    }).toBe('转发卡摘要')
    await inspectWidths(page, 'wechat')
    await page.getByRole('button', { name: '消息列表', exact: true }).click()
    const messages = page.locator('.feed-card:visible')
    await expect(messages).toContainText('Origin 测试稿')
    await expect(messages).not.toContainText('转发卡摘要')
    await expect(messages.locator('.feed-card-head, .feed-card-digest')).toHaveCount(0)
    if (captureVisualEvidence) await page.screenshot({ path: path.join(visualEvidence, 'wechat-messages.png'), animations: 'disabled' })
    await page.getByRole('button', { name: '公众号主页', exact: true }).click()
    await expect(page.locator('.wechat-home, .phone-feed, .preview-scene')).toContainText('Origin 测试稿')
    if (captureVisualEvidence) await page.screenshot({ path: path.join(visualEvidence, 'wechat-home.png'), animations: 'disabled' })
    await page.getByRole('button', { name: '转发卡片', exact: true }).click()
    await expect(page.locator('.share-card:visible')).toContainText('Origin 测试稿')
    await expect(page.locator('.share-card:visible .share-digest')).toHaveText('转发卡摘要')
    await expect(page.locator('.share-card:visible .share-from .channel-mark')).toHaveAttribute('data-channel', 'wechat')
    if (captureVisualEvidence) await page.screenshot({ path: path.join(visualEvidence, 'wechat-share.png'), animations: 'disabled' })
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

for (const line of ['douyin', 'wechat-channels']) {
  test(`${line} 显示视频封面、发布字段和场景`, async ({ page }) => {
    const draft = await createDraft(page, line)
    const saved = await patch(page, line, draft.id, draft.revision, {
      title: '视频公开标题', caption: '视频发布说明', topics: ['效率'], location: '杭州',
    })
    await seedVisualMedia(page, line, draft.id, saved.revision)
    if (!captureVisualEvidence) expect(saved.video).toBe('')
    await openDraft(page, line, draft.id)
    const preview = page.locator(`[data-platform="${line}"]`)
    // 抖音与视频号的视频下方都只显示发布说明，短标题不混进描述。
    await expect(preview).not.toContainText('视频公开标题')
    await expect(preview).toContainText('视频发布说明')
    if (line === 'wechat-channels') {
      // 视频号发布说明按实机统一为 80% 白（#CCC），在纯黑底上合成 204。
      const captionRgb = await preview.locator('.film-phone-meta').evaluate((element) => {
        const canvas = document.createElement('canvas')
        canvas.width = 1
        canvas.height = 1
        const context = canvas.getContext('2d')!
        context.fillStyle = '#000'
        context.fillRect(0, 0, 1, 1)
        context.fillStyle = getComputedStyle(element).color
        context.fillRect(0, 0, 1, 1)
        return [...context.getImageData(0, 0, 1, 1).data]
      })
      expect(captionRgb).toEqual([204, 204, 204, 255])
    } else {
      await expect(preview.locator('.film-phone-meta')).toHaveCSS('color', 'rgb(255, 255, 255)')
    }
    if (line === 'wechat-channels') {
      // 视频号把作者放在底部栏左侧，互动按钮在右侧。
      await expect(preview.locator('.film-phone-bar')).toHaveCSS('color', 'rgb(255, 255, 255)')
      await expect(preview.locator('.film-phone-bar .film-phone-actions')).toHaveCount(1)
    } else {
      // 抖音把作者头像和互动按钮排在右侧竖栏。
      await expect(preview.locator('.film-phone-account')).toHaveCSS('color', 'rgb(255, 255, 255)')
      await expect(preview.locator('.film-phone-actions .film-phone-rail-avatar')).toHaveCount(1)
    }
    await expect(preview).toContainText('#效率')
    await expect(preview).toContainText('杭州')
    // 暗色预览底板上的未选中场景悬停：白色字与白色外描，不能沿用浅色画布的墨色。
    const sceneBar = page.locator(`.device-channel-${line} .device-switch`)
    const unselectedScene = sceneBar.locator('.seg__item', { hasText: '信息流' })
    await expect(sceneBar.locator('.seg__item[aria-current="page"]')).toHaveText('详情')
    await unselectedScene.hover()
    await expect(unselectedScene).toHaveCSS('color', 'rgb(255, 255, 255)')
    await expect.poll(() => unselectedScene.evaluate((el) => getComputedStyle(el).boxShadow)).toContain('0.64')
    await expect.poll(() => unselectedScene.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none')
    await expectGutterInfoTitle(page)
    const info = page.getByRole('region', { name: '发布信息', exact: true })
    await expect(info.locator('.publish-info-row-label')).toHaveText(['话题', '位置'])
    await expect(info.locator('.publish-info-row .ship-input')).toHaveCSS('border-bottom-width', '0px')
    // 分组卡的标签槽至少保留 62 像素，话题签是 28 像素胶囊且签面不带 #。
    const labelOffset = await info.locator('.publish-info-row').first().evaluate((row) => {
      const label = row.querySelector('.publish-info-row-label')!.getBoundingClientRect()
      const control = row.querySelector('.publish-info-row-control')!.getBoundingClientRect()
      return Math.round(control.left - label.left)
    })
    expect(labelOffset).toBeGreaterThanOrEqual(73)
    const topicChip = info.locator('.topic-chip').first()
    await expect(topicChip).toContainText('效率')
    await expect(topicChip).not.toContainText('#')
    await expect(topicChip).toHaveCSS('height', '28px')
    await expect(info.locator('.topic-chip-input')).toHaveAttribute('placeholder', '添加话题')
    await expect(page.locator('.ship-statusbar')).toHaveCount(0)
    await expect(page.locator('.ship-head [data-body-stats]')).toHaveCount(0)
    await inspectWidths(page, line)
    await page.getByRole('button', { name: '信息流', exact: true }).click()
    const feed = page.locator(`[data-platform="${line}"][data-preview-scene="feed"]`)
    await expect(feed).not.toContainText('视频公开标题')
    await expect(feed).toContainText('视频发布说明')
    await expect(feed.locator('video, .film-phone-empty')).toHaveCount(1)
    await expect(page.getByRole('button', { name: '分享卡片', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '转发卡片', exact: true })).toHaveCount(0)
  })
}

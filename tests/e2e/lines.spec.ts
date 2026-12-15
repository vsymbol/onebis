import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { e2eContentRoot } from './contentRootPath.ts'

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

const FIXTURE_ID = '_studio-lines-spec'

const CONTENT_TYPE = { xiaohongshu: 'note', x: 'post', zhihu: 'answer' } as const
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

/** 出箱各线用一次性台架稿驱动，不依赖仓库真实稿件的状态。 */
function writeFixture(line: 'xiaohongshu' | 'x' | 'zhihu', content: Record<string, unknown>): void {
  const dir = path.join(e2eContentRoot(), line, 'items', FIXTURE_ID)
  mkdirSync(dir, { recursive: true })
  const text = `${JSON.stringify(content, null, 2)}\n`
  writeFileSync(path.join(dir, 'content.json'), text)
  const revision = createHash('sha256').update(text).digest('hex').slice(0, 16)
  const images = Array.isArray(content.images) ? content.images.filter((name) => typeof name === 'string') : []
  if (images.length > 0) {
    const assets = path.join(dir, 'assets')
    mkdirSync(assets, { recursive: true })
    for (const name of images) writeFileSync(path.join(assets, name), TINY_PNG)
  }
  writeFileSync(
    path.join(dir, 'item.json'),
    `${JSON.stringify({
      channel: line,
      id: FIXTURE_ID,
      title: content.title,
      contentKind: 'text',
      contentType: CONTENT_TYPE[line],
      stage: 'draft',
      revision,
      publishedRevision: null,
      publishedAt: null,
      ship: { [line]: { publishedAt: null, url: '', stats: '' } },
      updatedAt: new Date().toISOString(),
    }, null, 2)}\n`,
  )
}

function dropFixture(line: 'xiaohongshu' | 'x' | 'zhihu'): void {
  rmSync(path.join(e2eContentRoot(), line, 'items', FIXTURE_ID), { recursive: true, force: true })
}

async function editField(page: Page, name: string, next: string) {
  const field = page.getByRole('textbox', { name })
  const original = await field.inputValue()
  await field.fill(next)
  await expect(page.locator('.pane-preview')).toContainText(next)
  const saved = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.ok(),
  )
  await field.blur()
  await saved
  return original
}

async function restoreField(page: Page, name: string, original: string) {
  const field = page.getByRole('textbox', { name })
  if ((await field.inputValue()) === original) return
  const saved = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.ok(),
  )
  await field.fill(original)
  await field.blur()
  await saved
}

function statusTrigger(page: Page, label: string) {
  return page.getByRole('combobox', { name: label })
}

async function markAndCopy(page: Page, copyName: string, copied: string) {
  await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
  const trigger = statusTrigger(page, '阶段 起草')
  await expect(trigger).toBeEnabled()
  await trigger.click()
  await page.getByRole('option', { name: '审校' }).click()
  await expect(statusTrigger(page, '阶段 审校')).toBeVisible()
  await page.getByRole('button', { name: copyName }).click()
  const toast = page.locator('.studio-toast-viewport').getByText('已复制', { exact: true })
  await expect(toast).toBeVisible()
  await expect(toast).toHaveCount(1)
  await expect(page.getByRole('button', { name: copyName, exact: true })).toBeVisible()
  await page.getByRole('button', { name: copyName, exact: true }).click()
  await expect(toast).toHaveCount(2)
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(copied)
  await statusTrigger(page, '阶段 审校').click()
  await page.getByRole('option', { name: '起草' }).click()
  await expect(statusTrigger(page, '阶段 起草')).toBeVisible()
}

test('小红书改稿、标为审校并复制正文', async ({ page }) => {
  writeFixture('xiaohongshu', {
    id: FIXTURE_ID,
    title: '台架标题',
    kind: 'make',
    work: '示例',
    body: '一段可核对的小红书正文。',
    images: ['cover.png'],
  })
  try {
    await page.goto('/xiaohongshu/notes/_studio-lines-spec', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.desk-col > header h1')).toHaveCount(0)
    await expect(page.locator('.desk-sidebar-link__label').filter({ hasText: '小红书' }).first()).toHaveText('小红书')
    const original = await editField(page, '正文', '预览里应该出现这句小红书正文。')
    await markAndCopy(page, '复制正文', '预览里应该出现这句小红书正文。')
    const activity = page.locator('.activity-log')
    await expect(activity).toContainText('复制了这篇稿件')
    await expect(activity).toContainText('稿纸')
    const undone = page.waitForResponse((res) => res.request().method() === 'PATCH' && res.ok())
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(page.getByRole('textbox', { name: '正文' })).toHaveValue(original)
    await undone
  } finally {
    dropFixture('xiaohongshu')
  }
})

test('X 改稿、标为审校并复制正文', async ({ page }) => {
  writeFixture('x', {
    id: FIXTURE_ID,
    title: '短帖台架',
    body: '一段可核对的短帖正文。',
  })
  try {
    await page.goto('/x/posts/_studio-lines-spec', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.desk-col > header h1')).toHaveCount(0)
    await expect(page.locator('.desk-sidebar-link__label').getByText('X', { exact: true })).toHaveText('X')
    const original = await editField(page, '正文', '预览里应该出现这句短帖。')
    await markAndCopy(page, '复制正文', '预览里应该出现这句短帖。')
    await restoreField(page, '正文', original)
  } finally {
    dropFixture('x')
  }
})

test('知乎改稿、标为审校并复制带格式的正文', async ({ page }) => {
  writeFixture('zhihu', {
    id: FIXTURE_ID,
    title: '知乎台架稿',
    blocks: [
      { type: 'paragraph', text: '一段可核对的知乎正文。' },
      { type: 'section', no: '', title: '收尾前确认' },
      { type: 'steps', items: ['先核对编号', '再确认流程'], ordered: true },
    ],
  })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/zhihu/articles/_studio-lines-spec', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.desk-col > header h1')).toHaveCount(0)
    await expect(page.locator('.desk-sidebar-link__label').filter({ hasText: '知乎' }).first()).toHaveText('知乎')
    await expect(page.locator('.outbox-block-preview .outbox-block-body p').first()).toBeVisible()
    // 字段式块编辑：改正文段落，预览实时跟随，blur 落盘
    const field = page.locator('[data-edit="0"]')
    await field.fill('预览里应该出现这句知乎正文。')
    await expect(page.locator('.outbox-block-preview .outbox-block-body')).toContainText('预览里应该出现这句知乎正文。')
    const saved = page.waitForResponse((res) => res.request().method() === 'PATCH' && res.ok())
    await field.blur()
    await saved
    await markAndCopy(page, '复制带格式的正文', '预览里应该出现这句知乎正文。')
    // 撤销与公众号编辑器同源：回到保存前的文本并写回
    const undone = page.waitForResponse((res) => res.request().method() === 'PATCH' && res.ok())
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(field).toHaveValue('一段可核对的知乎正文。')
    await undone
  } finally {
    dropFixture('zhihu')
  }
})

test('小红书正文计数与话题标签输入', async ({ page }) => {
  writeFixture('xiaohongshu', {
    id: FIXTURE_ID,
    title: '台架标题',
    kind: 'make',
    work: '示例',
    body: '一段可核对的小红书正文。',
    topics: ['职场沟通'],
  })
  try {
    await page.goto('/xiaohongshu/notes/_studio-lines-spec', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('textbox', { name: '正文' })).toBeVisible()
    await expect(page.getByText('/ 1000')).toBeVisible()
    await expect(page.locator('.ship-count-over')).toHaveCount(0)

    const topicInput = page.getByRole('textbox', { name: '话题' })
    const chips = page.locator('.topic-chip')
    await expect(page.locator('.topic-chips .muted')).toHaveText('1 / 5')
    await topicInput.fill('开口练习')
    await topicInput.press('Enter')
    await expect(chips.filter({ hasText: '#开口练习' })).toBeVisible()
    await expect(page.locator('.topic-chips .muted')).toHaveText('2 / 5')
    // 退格删签，回到原话题数；不落盘，不触发状态回退
    await topicInput.press('Backspace')
    await expect(chips).toHaveCount(1)
    await expect(page.locator('.topic-chips .muted')).toHaveText('1 / 5')
  } finally {
    dropFixture('xiaohongshu')
  }
})

test('出箱 ⌘S 保存脏字段', async ({ page }) => {
  writeFixture('x', {
    id: FIXTURE_ID,
    title: '短帖台架',
    body: '初始短帖。',
  })
  try {
    await page.goto('/x/posts/_studio-lines-spec', { waitUntil: 'domcontentloaded' })
    const body = page.getByRole('textbox', { name: '正文' })
    const saved = page.waitForResponse((res) => res.request().method() === 'PATCH' && res.ok())
    await body.fill('⌘S 应当立即落盘这句短帖。')
    await page.keyboard.press('Meta+s')
    await saved
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
  } finally {
    dropFixture('x')
  }
})

test('公众号贴图和视频号能打开并返回', async ({ page }) => {
  await page.goto('/wechat-pic', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.desk-col > header h1')).toHaveCount(0)
  const listToggle = page.locator('.pane-list-toggle')
  if (await listToggle.isVisible() && await listToggle.getAttribute('aria-expanded') !== 'true') await listToggle.click()
  const picNav = page.getByRole('navigation', { name: '公众号贴图平台导航' })
  await expect(picNav).toBeVisible()
  await expect(picNav.getByRole('link')).toHaveCount(0)

  await page.goto('/wechat-channels', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.desk-col > header h1')).toHaveCount(0)
  const channelsToggle = page.locator('.pane-list-toggle')
  if (await channelsToggle.isVisible() && await channelsToggle.getAttribute('aria-expanded') !== 'true') await channelsToggle.click()
  const channelsNav = page.getByRole('navigation', { name: '视频号平台导航' })
  await expect(channelsNav).toBeVisible()
  await expect(channelsNav.getByRole('link')).toHaveCount(0)
  await page.goBack()
  await expect(page).toHaveURL(/\/wechat-pic/)
})

test('视频稿编辑发布标题和说明，复制发布内容并切换阶段', async ({ page }) => {
  await page.goto('/douyin/films/01', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('textbox', { name: '标题' })).toHaveValue('被催进度时，把「怎么样了」换成对齐节点')
  const title = page.getByRole('textbox', { name: '标题' })
  const originalTitle = await title.inputValue()
  await title.fill(`${originalTitle}。`)
  await expect(page.getByRole('button', { name: '撤销' })).toBeEnabled()
  await page.getByRole('button', { name: '撤销' }).click()
  await expect(title).toHaveValue(originalTitle)

  const caption = page.getByRole('textbox', { name: '发布说明', exact: true })
  await caption.fill('用于核对复制内容的发布说明')
  await caption.blur()
  await expect(page.getByRole('button', { name: '复制发布内容' })).toBeDisabled()
  await caption.fill('')
  await caption.blur()

  await statusTrigger(page, '阶段 起草').click()
  await page.getByRole('option', { name: '审校' }).click()
  await expect(statusTrigger(page, '阶段 审校')).toBeVisible()
  await statusTrigger(page, '阶段 审校').click()
  await page.getByRole('option', { name: '起草' }).click()
  await expect(statusTrigger(page, '阶段 起草')).toBeVisible()
})

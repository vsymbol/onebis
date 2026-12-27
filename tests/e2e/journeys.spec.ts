import { expect, test } from '@playwright/test'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'
import { e2eOrigin } from './origin.ts'

test.describe.configure({ mode: 'serial' })
test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

test('打开 Onebis，一次点击进入今日稿件', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '今日', exact: true })).toBeVisible()
  // 结构断言而非内容快照：稿件标题与数量随作者日常更新，快照会持续漂移
  await expect(page.getByRole('heading', { name: /^(起草|审校|发布) \d+/ }).first()).toBeVisible()
  await expect(page.getByRole('list').first().getByRole('link').first()).toBeVisible()
  const group = page.getByRole('heading', { name: /^(起草|审校|发布) \d+/ }).first()
  await expect(group).toBeVisible()
  const link = page.locator('section').filter({ has: group }).getByRole('link').first()
  await link.click()
  await expect(page).not.toHaveURL(/\/$/)
  await expect(page.locator('.pane-doc')).toBeVisible()

  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: '键位表' })).toBeVisible()
  await expect(page.getByText('打开命令面板')).toBeVisible()
  await page.keyboard.press('Escape')
})

test('改一段正文，预览立刻显示对应文字', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const title = page.locator('.ship-title')
  await expect(title).toBeVisible()
  await title.focus()
  await expect(page.locator('.pane-preview [data-preview="head.title"][data-focused]').first()).toBeVisible()
  const field = page.locator('.body-card-paragraph textarea.body-grow').first()
  const original = await field.inputValue()
  const next = '预览里应该出现这句新正文。'
  await field.fill(next)
  await expect(page.locator('.pane-preview')).toContainText(next)
  await field.fill(original)
  await field.blur()
  await expect(field).toHaveValue(original)
})

test('让模型写一段，比较后采用', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const title = page.locator('.ship-title')
  await expect(title).toBeVisible()
  const original = await title.inputValue()
  const titleCard = page.locator('.body-card').filter({ has: title })
  await titleCard.hover()
  await titleCard.getByRole('button', { name: '写稿', exact: true }).click()
  const pop = page.getByRole('dialog', { name: '写稿' })
  await expect(pop).toContainText('当前会同时执行：理清')
  await pop.locator('summary.llm-scheme-summary').click()
  await pop.getByRole('checkbox', { name: '缩写' }).check()
  await pop.getByRole('textbox', { name: '写作要求' }).press('Enter')
  const review = page.getByRole('dialog', { name: '查看' })
  await expect(review.getByRole('tab', { name: '理清' })).toBeVisible()
  await expect(review.getByRole('tab', { name: '缩写' })).toBeVisible()
  await review.getByRole('button', { name: /^采用(勾选的 \d+ 处(?:改动)?)?$/ }).click()
  await expect(review).toHaveCount(0)
  await expect(title).not.toHaveValue(original)
  const restored = page.waitForResponse(
    (res) =>
      res.request().method() === 'PATCH' &&
      res.url().includes('/api/articles/') &&
      res.ok() &&
      (res.request().postDataJSON() as { title?: string } | null)?.title === original,
  )
  await title.fill(original)
  await title.blur()
  await restored
  await expect(title).toHaveValue(original)
})

test('看清检查项并跳到缺失封面，主操作不能复制', { tag: '@smoke' }, async ({ page }) => {
  const article = createStagedArticle('missing-cover', { coverExists: false })
  try {
    await page.goto(`/wechat/articles/${article.id}`, { waitUntil: 'domcontentloaded' })
    const check = page.getByRole('button', { name: '缺少 1 项' })
    await expect(check).toBeVisible()
    await expect(page.locator('.ship-head').getByText('可以导出')).toHaveCount(0)
    await check.click()
    const panel = page.getByRole('dialog', { name: '请补齐后再导出' })
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('封面')
    await panel.getByRole('button', { name: /封面.*定位到该项/ }).click()
    const cover = page.locator('.pane-doc [data-edit="head.cover"]')
    await expect(cover).toBeVisible()
    await expect(cover).toBeInViewport()
    const copy = page.getByRole('button', { name: '复制图文' })
    await expect(copy).toBeDisabled()
    await page.locator('.ship-head-primary').hover()
    await expect(page.getByRole('tooltip')).toHaveText('还有缺项，请补齐后再复制')
  } finally {
    await cleanupStagedArticle(page, article)
  }
})

test('发布后在发布记录显示日期', { tag: '@smoke' }, async ({ page }) => {
  const article = createStagedArticle('published-date-layout')
  try {
    await page.goto(`/wechat/articles/${article.id}`, { waitUntil: 'domcontentloaded' })
    const combo = page.getByRole('combobox', { name: /^阶段 / })
    await combo.click()
    await page.getByRole('option', { name: '审校' }).click()
    await expect(combo).toHaveAttribute('aria-label', '阶段 审校')
    await combo.click()
    await page.getByRole('option', { name: '发布' }).click()
    await expect(combo).toHaveAttribute('aria-label', '阶段 发布')

    await expect(page.getByRole('heading', { name: '发布记录' })).toBeVisible()
    await expect(page.locator('.ship-panel-date')).toHaveText(/^已发布 · \d{4}-\d{2}-\d{2}$/)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.locator('.ship-panel-date')).toBeVisible()
  } finally {
    await cleanupStagedArticle(page, article)
  }
})

test('各平台缺项时，主操作都写同一句', { tag: '@smoke' }, async ({ page, request }) => {
  const origin = e2eOrigin()
  const created: { line: string; id: string }[] = []
  try {
    const routes: Record<string, string> = {
      xiaohongshu: '/xiaohongshu/notes',
      x: '/x/posts',
      zhihu: '/zhihu/articles',
      sspai: '/sspai/articles',
      v2ex: '/v2ex/articles',
      juejin: '/juejin/articles',
      appinn: '/appinn/articles',
      jike: '/jike/posts',
      douyin: '/douyin/films',
    }
    for (const [line, prefix] of Object.entries(routes)) {
      const response = await request.post(`/api/${line}`, { data: {}, headers: { origin } })
      expect(response.status(), line).toBe(200)
      const draft = await response.json() as { id: string; readiness: { exportReady: boolean } }
      created.push({ line, id: draft.id })
      expect(draft.readiness.exportReady, line).toBe(false)
      const path = `${prefix}/${draft.id}`
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await expect(page.locator('.pane-doc textarea').first(), path).toBeVisible()
      await expect(page.getByRole('button', { name: /^缺少 \d+ 项$/ }), path).toBeVisible()
      await page.locator('.ship-head-primary').hover()
      await expect(page.getByRole('tooltip'), path).toHaveText('还有缺项，请补齐后再复制')
    }
  } finally {
    for (const draft of created) {
      await request.delete(`/api/${draft.line}/${encodeURIComponent(draft.id)}`, { headers: { origin } }).catch(() => undefined)
    }
  }
})

test('复制图文，并在封面直接复制图', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const copy = page.getByRole('button', { name: '复制图文' })
  await expect(copy).toBeVisible()
  if (await copy.isEnabled()) {
    await copy.click()
    await expect(page.locator('.studio-toast-viewport').getByText('已复制', { exact: true })).toBeVisible()
  }
  const cover = page.locator('.body-card').filter({ has: page.locator('.body-card-name', { hasText: /^封面/ }) })
  await cover.hover()
  await expect(cover.getByRole('button', { name: '复制图' })).toBeVisible()
  await expect(cover.getByRole('button', { name: '更多' })).toHaveCount(0)
})



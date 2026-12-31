import { expect, test } from '@playwright/test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { e2eContentRoot } from './contentRootPath.ts'
import { e2eOrigin } from './origin.ts'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'

const IDS = ['901', '902', '903'] as const

function writeArticle(id: string, title: string, stage: 'draft' | 'review' | 'published') {
  const dir = path.join(e2eContentRoot(), 'wechat/items', id)
  mkdirSync(dir, { recursive: true })
  const content = {
    id,
    title,
    status: stage,
    cover: null,
    digest: '',
    blocks: [{ type: 'paragraph', text: `${title} 的正文。` }],
  }
  writeFileSync(path.join(dir, 'content.json'), `${JSON.stringify(content, null, 2)}\n`)
  writeFileSync(
    path.join(dir, 'item.json'),
    `${JSON.stringify(
      {
        channel: 'wechat',
        id,
        title,
        contentKind: 'text',
        contentType: 'article',
        stage,
        revision: 'abcdef0123456789',
        publishedRevision: stage === 'published' ? 'abcdef0123456789' : null,
        publishedAt: stage === 'published' ? '2026-11-01' : null,
        ship: { wechat: { publishedAt: null, url: '', stats: null } },
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  )
}

function dropArticles() {
  for (const id of IDS) rmSync(path.join(e2eContentRoot(), 'wechat/items', id), { recursive: true, force: true })
}

test.describe('筛选切换后的中栏', () => {
  test.beforeAll(() => {
    writeArticle('901', '台架起草一', 'draft')
    writeArticle('902', '台架起草二', 'draft')
    writeArticle('903', '台架发布一', 'published')
  })

  test.afterAll(dropArticles)

  test('空筛选切到有稿的筛选会直接打开最新一篇，不再停在加载骨架', async ({ page }) => {
    await page.setViewportSize(THREE_PANE_VIEWPORT)
    await page.goto('/wechat?stage=review', { waitUntil: 'domcontentloaded' })

    const empty = page.locator('.pane-doc')
    // 没有稿件时中栏正文区留白：不挂栏目名、不写文案也不放按钮，新建入口只在左栏页头。
    await expect(empty.locator('.pane-doc-body')).toHaveText('')
    await expect(empty.getByRole('button', { name: '新建稿件' })).toHaveCount(0)
    await expect(page.locator('.pane-list').getByRole('button', { name: '新建稿件' })).toBeVisible()
    await expect(empty).not.toContainText('这个阶段还没有稿件')
    // 三栏时中栏的顶横跨到右栏，空态和正常态从同一高度开始。
    await expect(empty.locator('.ship-head')).toBeVisible()
    await expect(page.locator('.pane-preview')).toBeVisible()
    await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)

    // 关键回归：此时没有 id、列表数据引用也没变，只换了筛选。
    await page.locator('.pane-list .seg').getByRole('link', { name: '起草' }).click()
    await expect(page).toHaveURL(/\/wechat\/articles\/902(\?|$)/)
    await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)
    await expect(page.locator('.pane-doc')).not.toContainText('正在打开')
    await expect(page.locator('.pane-doc')).toContainText('台架起草二')
  })

  test('空筛选切到「全部」也会收敛到最新一篇', async ({ page }) => {
    await page.setViewportSize(THREE_PANE_VIEWPORT)
    await page.goto('/wechat?stage=review', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.pane-doc .pane-doc-body')).toHaveText('')
    await expect(page.locator('.pane-doc').getByRole('button', { name: '新建稿件' })).toHaveCount(0)
    await expect(page.locator('.pane-doc')).not.toContainText('这个阶段还没有稿件')

    await page.locator('.pane-list .seg').getByRole('link', { name: '全部' }).click()
    await expect(page).toHaveURL(/\/wechat\/articles\/902(\?|$)/)
    await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)
  })

  test('取数失败时落在错误态，而不是一直转', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.route('**/api/articles/902', (route) => route.fulfill({ status: 500, body: '{}' }))
    await page.goto('/wechat/articles/902?stage=draft', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.pane-doc')).toContainText('这一页暂时无法打开')
    await expect(page.locator('.pane-doc .ship-head')).toBeVisible()
    await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)

    await page.unroute('**/api/articles/902')
    await page.route('**/api/articles/903', (route) => route.fulfill({ status: 404, body: '{}' }))
    await page.goto('/wechat/articles/903?stage=draft', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.pane-doc')).toContainText('未找到这篇稿件')
    await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)

    await page.unroute('**/api/articles/903')
    await page.route(/\/api\/articles(\?|$)/, (route) => route.fulfill({ status: 500, body: '{}' }))
    await page.goto('/wechat?stage=draft', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.pane-doc')).toContainText('这一页暂时无法打开')
    await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)
  })

  test('空态和正常态在多个宽度下都成立', async ({ page }) => {
    for (const width of [1440, 1100, 900, 700]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/wechat?stage=review', { waitUntil: 'domcontentloaded' })
      await expect(page.locator('.pane-doc .pane-doc-body')).toHaveText('')
      await expect(page.locator('.pane-doc').getByRole('button', { name: '新建稿件' })).toHaveCount(0)
      await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)
      if (width === 1440) {
        await expect(page.locator('.pane-list').getByRole('button', { name: '新建稿件' })).toBeVisible()
      }

      await page.goto('/wechat/articles/902?stage=draft', { waitUntil: 'domcontentloaded' })
      await expect(page.locator('.pane-doc')).toContainText('台架起草二')
      await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)
    }
  })

  test('出箱列表空时中栏留白，新建入口只在左栏页头', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/x?stage=review', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.pane-doc .pane-doc-body')).toHaveText('')
    await expect(page.locator('.pane-doc').getByRole('button', { name: '新建稿件' })).toHaveCount(0)
    await expect(page.locator('.pane-list').getByRole('button', { name: '新建稿件' })).toBeVisible()
    await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)
  })

  test('新建动态后直接聚焦正文，不停留在管理名称', async ({ page, request }) => {
    await page.setViewportSize(THREE_PANE_VIEWPORT)
    await page.goto('/x', { waitUntil: 'domcontentloaded' })
    // 打开渠道会先自动进入一篇稿件；等地址落定再新建，避免和新建后的跳转抢地址。
    await expect(page).toHaveURL(/\/x\/posts\/[^/?]+$/)
    const beforeUrl = page.url()
    await page.locator('.pane-list').getByRole('button', { name: '新建稿件' }).click()
    await expect.poll(() => page.url()).not.toBe(beforeUrl)
    await expect(page).toHaveURL(/\/x\/posts\/[^/?]+$/)
    const createdId = decodeURIComponent(page.url().split('/').pop() ?? '')
    try {
      const body = page.getByRole('textbox', { name: '正文', exact: true })
      await expect(body).toBeFocused()
      await body.fill('新建后直接写下的内容')
      await expect.poll(async () => {
        const response = await page.request.get(`/api/x/${encodeURIComponent(createdId)}`)
        return response.ok() ? (await response.json()).body : ''
      }).toBe('新建后直接写下的内容')
    } finally {
      await page.close()
      await request.delete(`/api/x/${encodeURIComponent(createdId)}`, { headers: { origin: e2eOrigin() } }).catch(() => undefined)
    }
  })

  test('左栏页头的新建入口能直接建出稿件并打开', async ({ page, request }) => {
    await page.setViewportSize(THREE_PANE_VIEWPORT)
    await page.goto('/wechat?stage=review', { waitUntil: 'domcontentloaded' })
    await page.locator('.pane-list').getByRole('button', { name: '新建稿件' }).click()
    await expect(page).toHaveURL(/\/wechat\/articles\/[^/?]+$/)
    expect(page.url()).not.toMatch(/\/90[123]$/)
    const createdId = decodeURIComponent(page.url().split('/').pop() ?? '')
    try {
      await expect(page.locator('.pane-doc [aria-busy="true"]')).toHaveCount(0)
      await expect(page.locator('.pane-doc .ship-scroll')).toBeVisible()
    } finally {
      await page.close()
      await request.delete(`/api/articles/${encodeURIComponent(createdId)}`, { headers: { origin: e2eOrigin() } }).catch(() => undefined)
    }
  })
})

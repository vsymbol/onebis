import { expect, test, type Page } from '@playwright/test'
import { e2eOrigin } from './origin.ts'

const created: { line: string; id: string }[] = []

function apiPath(line: string) {
  return line === 'wechat' ? '/api/articles' : `/api/${line}`
}

test.afterEach(async ({ request }) => {
  for (const item of created.splice(0)) {
    await request.delete(`${apiPath(item.line)}/${encodeURIComponent(item.id)}`, { headers: { origin: e2eOrigin() } })
  }
})

async function openDraft(page: Page, line: string) {
  const create = await page.request.post(apiPath(line), { data: {}, headers: { origin: e2eOrigin() } })
  const createdDraft = await create.json() as { id: string; revision: string }
  created.push({ line, id: createdDraft.id })
  const patch = await page.request.patch(`${apiPath(line)}/${encodeURIComponent(createdDraft.id)}`, {
    data: {
      expectedRevision: createdDraft.revision,
      title: '预览交互测试标题',
      body: '用于验证按钮反馈的一段预览正文。',
    },
    headers: { origin: e2eOrigin() },
  })
  expect(patch.ok(), await patch.text()).toBe(true)
  const route = line === 'weibo' || line === 'x' ? `${line}/posts` : 'xiaohongshu/notes'
  await page.goto(`${e2eOrigin()}/${route}/${createdDraft.id}`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
}

test('小红书：设备状态栏、关注、点赞和评论均有可见反馈', async ({ page }) => {
  await openDraft(page, 'xiaohongshu')
  const status = page.locator('.device-switch:visible').first()
  await expect(status).toBeVisible()
  let geometry = { barHeight: 0, barBottom: 0, barWidth: 0, contentTop: 0, contentWidth: 0 }
  await expect.poll(async () => {
    geometry = await status.evaluate((node: HTMLElement) => {
      const bar = node.getBoundingClientRect()
      const content = node.closest('.device-phone')?.querySelector('.device-screen-content')?.getBoundingClientRect()
      return { barHeight: bar.height, barBottom: bar.bottom, barWidth: bar.width, contentTop: content?.top ?? 0, contentWidth: content?.width ?? 0 }
    })
    return geometry.barHeight > 28 && geometry.barWidth > 0 && Math.abs(geometry.barBottom - geometry.contentTop) <= 1
      && Math.abs(geometry.barWidth - geometry.contentWidth) <= 1
  }).toBe(true)
  expect(geometry.barHeight).toBeGreaterThan(28)
  expect(Math.abs(geometry.barHeight / geometry.barWidth - 44 / 390)).toBeLessThanOrEqual(0.006)
  expect(Math.abs(geometry.barBottom - geometry.contentTop)).toBeLessThanOrEqual(1)
  expect(Math.abs(geometry.barWidth - geometry.contentWidth)).toBeLessThanOrEqual(1)

  const like = page.getByRole('button', { name: '赞', exact: true }).first()
  await expect(like).toHaveAttribute('aria-pressed', 'false')
  await like.click()
  await expect(like).toHaveAttribute('aria-pressed', 'true')
  await expect(like).toHaveClass(/is-active/)
  await like.click()
  await expect(like).toHaveAttribute('aria-pressed', 'false')

  const follow = page.locator('.note-detail-bar .preview-follow-button').first()
  await expect(follow).toHaveText('+关注')
  await follow.click()
  await expect(follow).toHaveAttribute('aria-pressed', 'true')
  await expect(follow).toHaveText('关注')

  await page.locator('.note-detail-actions .preview-comment-entry').click()
  await expect(page.locator('.preview-toast')).toContainText('已模拟评论')
  await expect(page.locator('.preview-composer-sheet')).toHaveCount(0)
  await expect(page.locator('.preview-local-comments')).toHaveCount(0)
})

test('场景切换：所有入口共用视图过渡并回到内容顶部', async ({ page }) => {
  await openDraft(page, 'xiaohongshu')
  await page.evaluate(() => {
    const original = document.startViewTransition?.bind(document)
    if (!original) return
    document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
      const count = Number(document.documentElement.dataset.transitionCalls ?? '0') + 1
      document.documentElement.dataset.transitionCalls = String(count)
      document.documentElement.dataset.sceneTransition = 'started'
      const transition = original(update)
      void transition.finished.then(() => {
        delete document.documentElement.dataset.sceneTransition
      }, () => {
        delete document.documentElement.dataset.sceneTransition
      })
      return transition
    }) as typeof document.startViewTransition
  })
  const content = page.locator('.device-screen-content')
  await content.evaluate((node: HTMLElement) => { node.scrollTop = 120 })
  await page.locator('.note-detail-bar .note-back').click()
  await expect(page.locator('.xhs-feed-screen')).toBeVisible()
  await expect.poll(() => content.evaluate((node: HTMLElement) => node.scrollTop)).toBe(0)
  await expect(page.locator('html')).not.toHaveAttribute('data-scene-transition', 'started')
  await expect(page.locator('html')).toHaveAttribute('data-transition-calls', '1')

  await page.locator('.device-switch').getByRole('button', { name: '详情', exact: true }).click()
  await expect(page.locator('.note-detail-actions')).toBeVisible()
  await expect.poll(() => content.evaluate((node: HTMLElement) => node.scrollTop)).toBe(0)
  await expect(page.locator('html')).not.toHaveAttribute('data-scene-transition', 'started')
  await expect(page.locator('html')).toHaveAttribute('data-transition-calls', '2')
})

test('英文微博和 X 顶部频道保持完整且不重叠', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.addInitScript(() => localStorage.setItem('studio-locale', 'en'))
  for (const line of ['weibo', 'x']) {
    await openDraft(page, line)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    const feed = page.locator('.outbox-scene-switch').getByRole('button', { name: 'Feed', exact: true })
    await feed.click()
    const nav = page.locator(`.platform-${line} .social-feed-tabs-${line}`)
    await expect(nav).toBeVisible()
    const boxes = await nav.locator('button:visible').evaluateAll((nodes) => nodes.map((node) => {
      const rect = node.getBoundingClientRect()
      return { label: node.getAttribute('aria-label'), left: rect.left, right: rect.right, width: rect.width, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth }
    }))
    expect(boxes.length).toBeGreaterThanOrEqual(3)
    for (const box of boxes) {
      expect(box.width, `${line}/${box.label} 应有可见宽度`).toBeGreaterThan(0)
      expect(box.scrollWidth, `${line}/${box.label} 文案不应被裁切`).toBeLessThanOrEqual(box.clientWidth + 1)
    }
    for (let index = 1; index < boxes.length; index += 1) {
      expect(boxes[index].left, `${line} 顶部按钮不应重叠：${JSON.stringify(boxes)}`).toBeGreaterThanOrEqual(boxes[index - 1].right - 1)
    }
  }
})

test('短帖：评论和转发只给轻反馈，不打开输入层，也不写入选中态', async ({ page }) => {
  await openDraft(page, 'weibo')
  const comment = page.locator('.weibo-detail-dock .social-actions').getByRole('button', { name: '评论', exact: true })
  await comment.click()
  const commentToast = page.locator('.preview-toast')
  await expect(commentToast).toContainText('已模拟评论')
  const commentNoticeId = Number(await commentToast.getAttribute('data-notice-id'))
  await expect(comment).not.toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.preview-composer-sheet')).toHaveCount(0)

  const repost = page.locator('.social-actions').getByRole('button', { name: '转发', exact: true })
  await repost.click()
  const repostToast = page.locator('.preview-toast')
  await expect(repostToast).toContainText('已模拟转发')
  expect(Number(await repostToast.getAttribute('data-notice-id'))).toBeGreaterThan(commentNoticeId)
  await expect(repost).not.toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.preview-composer-sheet')).toHaveCount(0)

  await page.locator('.outbox-scene-switch').getByRole('button', { name: '信息流', exact: true }).click()
  const following = page.locator('.social-feed-tabs').getByRole('button', { name: '关注', exact: true })
  await expect(following).toHaveAttribute('aria-pressed', 'false')
  await following.click()
  await expect(page.locator('.preview-toast')).toContainText('仅作预览展示')
  await expect(following).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.preview-composer-sheet')).toHaveCount(0)

  const like = page.locator('[data-preview-action="weibo-赞"]')
  await expect(like.locator('svg.lucide-thumbs-up')).toBeVisible()
  await like.click()
  await expect(like).toHaveAttribute('aria-pressed', 'true')
  await expect(like).toHaveAttribute('data-active', 'true')
  const transition = await like.evaluate((node) => getComputedStyle(node).transitionProperty)
  expect(transition).toContain('opacity')
  expect(await like.locator('svg').evaluate((node) => getComputedStyle(node).fill)).not.toBe('none')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await like.click()
  await like.click()
  await expect.poll(() => like.locator('svg').evaluate((node) => getComputedStyle(node).animationName)).toBe('none')
  await like.hover()
  await page.mouse.down()
  await expect.poll(() => like.evaluate((node) => getComputedStyle(node).opacity)).toBe('0.55')
  await page.mouse.up()
})

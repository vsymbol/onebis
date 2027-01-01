import { expect, test, type Page } from '@playwright/test'
import { e2eOrigin } from './origin.ts'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'
import { settleLaunch, settleLayout, settleScroll } from './motion.ts'

// 场景切换断言元素级视图过渡，按默认动效偏好运行；减弱动态分支在用例里显式切换。
test.use({ viewport: THREE_PANE_VIEWPORT, reducedMotion: 'no-preference' })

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
      ...(line === 'sspai' ? {} : { body: '用于验证按钮反馈的一段预览正文。' }),
    },
    headers: { origin: e2eOrigin() },
  })
  expect(patch.ok(), await patch.text()).toBe(true)
  const collection = line === 'weibo' || line === 'x' ? 'posts' : line === 'xiaohongshu' ? 'notes' : 'articles'
  await page.goto(`${e2eOrigin()}/${line}/${collection}/${createdDraft.id}`, { waitUntil: 'domcontentloaded' })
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
  expect(Math.abs(geometry.barHeight / geometry.barWidth - 66 / 402)).toBeLessThanOrEqual(0.006)
  expect(Math.abs(geometry.barBottom - geometry.contentTop)).toBeLessThanOrEqual(1)
  expect(Math.abs(geometry.barWidth - geometry.contentWidth)).toBeLessThanOrEqual(1)

  // 互动区只保留结构：按钮只有图标与无障碍名称，不显示点赞、收藏或评论数；点亮时只切强调色与图标填充。
  const like = page.getByRole('button', { name: '赞', exact: true }).first()
  await expect(like).toHaveAttribute('aria-pressed', 'false')
  await expect(like).toHaveText('')
  await expect(like.locator('svg')).toBeVisible()
  await like.hover()
  expect(await like.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  await like.click()
  await expect(like).toHaveAttribute('aria-pressed', 'true')
  await expect(like).toHaveClass(/is-active/)
  await expect(like).toHaveText('')
  await expect(like).toHaveCSS('color', 'rgb(255, 36, 66)')
  await expect(like.locator('svg')).toHaveCSS('fill', 'rgb(255, 36, 66)')
  await like.click()
  await expect(like).toHaveAttribute('aria-pressed', 'false')
  await expect(like).not.toHaveClass(/is-active/)
  await expect(like).toHaveText('')

  const save = page.locator('[data-preview-action="xhs-save"]').first()
  await expect(save).toHaveAttribute('aria-label', '收藏')
  await expect(save).toHaveText('')
  await save.click()
  await expect(save).toHaveAttribute('aria-pressed', 'true')
  await expect(save).toHaveClass(/is-active/)
  await expect(save).toHaveText('')
  await expect(save).toHaveCSS('color', 'rgb(253, 188, 95)')
  await expect(save.locator('svg')).toHaveCSS('fill', 'rgb(253, 188, 95)')
  await save.click()
  await expect(save).toHaveAttribute('aria-pressed', 'false')
  await expect(save).not.toHaveClass(/is-active/)
  await expect(save).toHaveText('')

  const actions = page.locator('.note-detail-actions')
  await expect(actions.locator('.note-comment-input')).toContainText('说点什么...')
  await expect(actions.getByRole('button', { name: '赞', exact: true })).toBeVisible()
  await expect(actions.getByRole('button', { name: '收藏', exact: true })).toBeVisible()
  await expect(actions.getByRole('button', { name: '评论', exact: true })).toBeVisible()
  await expect(actions).toHaveText('说点什么...')

  const follow = page.locator('.note-detail-bar .preview-follow-button').first()
  await expect(follow).toHaveText('关注')
  await follow.click()
  await expect(follow).toHaveAttribute('aria-pressed', 'true')
  await expect(follow).toHaveText('已关注')

  await page.locator('.note-detail-actions .preview-comment-entry').click()
  await expect(page.locator('.preview-toast')).toContainText('已模拟评论')
  await expect(page.locator('.preview-composer-sheet')).toHaveCount(0)
  await expect(page.locator('.preview-local-comments')).toHaveCount(0)
})

test('场景切换：所有入口共用视图过渡并回到内容顶部', async ({ page }) => {
  await openDraft(page, 'xiaohongshu')
  await page.evaluate(() => {
    const proto = Element.prototype as unknown as {
      startViewTransition?: (this: Element, update: ViewTransitionUpdateCallback) => ViewTransition
    }
    const original = proto.startViewTransition
    if (!original) return
    proto.startViewTransition = function (update: ViewTransitionUpdateCallback) {
      const count = Number(document.documentElement.dataset.transitionCalls ?? '0') + 1
      document.documentElement.dataset.transitionCalls = String(count)
      document.documentElement.dataset.sceneTransition = 'started'
      const transition = original.call(this, update)
      void transition.finished.then(() => {
        delete document.documentElement.dataset.sceneTransition
      }, () => {
        delete document.documentElement.dataset.sceneTransition
      })
      return transition
    }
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

test('场景切换：源场景离开顶部时只做视口交叉淡化，不把屏幕外角色拖进来', async ({ page }) => {
  await page.setViewportSize({ width: 1716, height: 1000 })
  const create = await page.request.post('/api/articles', { data: {}, headers: { origin: e2eOrigin() } })
  const draft = await create.json() as { id: string; revision: string }
  created.push({ line: 'wechat', id: draft.id })
  const blocks = Array.from({ length: 30 }, (_, index) => ({
    type: 'paragraph',
    text: `第 ${index + 1} 段预览正文，用于把公众号正文滚动到视口以下。`,
  }))
  const patch = await page.request.patch(`/api/articles/${encodeURIComponent(draft.id)}`, {
    data: { expectedRevision: draft.revision, title: '滚动后的场景切换', blocks },
    headers: { origin: e2eOrigin() },
  })
  expect(patch.ok(), await patch.text()).toBe(true)
  await page.goto(`${e2eOrigin()}/wechat/articles/${draft.id}`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  await installMotionProbe(page)
  const content = page.locator('.device-screen-content')
  await expect.poll(() => content.evaluate((node: HTMLElement) => node.scrollHeight - node.clientHeight)).toBeGreaterThan(400)
  await content.evaluate((node: HTMLElement) => { node.scrollTop = Math.min(600, node.scrollHeight - node.clientHeight) })
  expect(await content.evaluate((node: HTMLElement) => node.scrollTop)).toBeGreaterThan(100)
  const tabs = page.locator('.pane-preview .device-switch')
  await tabs.getByRole('button', { name: '正文', exact: true }).click()
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  await content.evaluate((node: HTMLElement) => { node.scrollTop = Math.min(600, node.scrollHeight - node.clientHeight) })
  await tabs.getByRole('button', { name: '转发卡片', exact: true }).click()
  await expect(page.locator('.share-card')).toBeVisible()
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  const probe = (await readMotionProbes(page)).at(-1)
  expect(probe).toMatchObject({ dir: 'forward', tier: 'near', mode: 'crossfade', morph: true, enter: null, exit: null })
  // 不建立共享角色：否则旧场景标题/封面在屏幕外的盒子会把新卡片从上方 600px 处拖回。
  expect(probe?.before).toEqual([])
  expect(probe?.after).toEqual([])
  expect(probe?.surfaceHeights).toEqual([])
  expect(await content.evaluate((node: HTMLElement) => node.scrollTop)).toBe(0)
  await expect(content).not.toHaveAttribute('data-preview-mode', /.*/)
  await expect.poll(() => page.locator('[style*="view-transition-name"]').count()).toBe(0)
  // 回到顶部后再切正文，仍恢复共享角色连续变形。
  await tabs.getByRole('button', { name: '正文', exact: true }).click()
  await expect(page.locator('.wechat-article-scene')).toBeVisible()
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  const again = (await readMotionProbes(page)).at(-1)
  expect(again).toMatchObject({ mode: 'morph', tier: 'near', morph: true })
  expect(again?.before).toEqual(expect.arrayContaining(['preview-title:p', 'preview-surface:span']))
  expect(again?.after).toEqual(expect.arrayContaining(['preview-title:h1', 'preview-surface:span']))
})

test('预览交互：图片不放大，列表、主页和转发卡片点击进入正文或详情', async ({ page }) => {
  await page.setViewportSize({ width: 1716, height: 1000 })
  await page.goto(`${e2eOrigin()}/wechat/articles/01`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.wechat-article-actions .preview-author-name')).toBeVisible()
  await expect(page.locator('.wechat-article-actions .preview-author-name')).not.toHaveText('')
  await expect(page.locator('.wechat-article-actions .preview-avatar')).toBeVisible()
  const wechatTabs = page.locator('.pane-preview .device-switch')
  for (const [tab, target] of [['消息列表', '.wechat-message-card .feed-cover'], ['公众号主页', '.home-hero-cover'], ['转发卡片', '.share-thumb']]) {
    await wechatTabs.getByRole('button', { name: tab, exact: true }).click()
    await expect(page.locator(target)).toBeVisible()
    await page.locator(target).click()
    await expect(page.locator('.wechat-article-scene')).toBeVisible()
    await expect(page.locator('.lightbox')).toHaveCount(0)
  }
  await page.locator('.wechat-article-scene .phone-cover').dblclick()
  await expect(page.locator('.lightbox')).toHaveCount(0)

  // 图片稿与长文平台同理：信息流/列表里点内容进入详情，详情里点图不打开放大层。
  await page.goto(`${e2eOrigin()}/xiaohongshu/notes/01`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  await page.locator('.pane-preview .device-switch').getByRole('button', { name: '信息流', exact: true }).click()
  const feedCard = page.locator('.note-feed-card').first()
  await expect(feedCard).toBeVisible()
  await feedCard.click()
  await expect(page.locator('.note-detail-bar')).toBeVisible()
  await expect(page.locator('.lightbox')).toHaveCount(0)

  await page.goto(`${e2eOrigin()}/x/posts/01`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  await page.locator('.pane-preview .device-switch').getByRole('button', { name: '信息流', exact: true }).click()
  const xPost = page.locator('.outbox-platform-preview.is-feed')
  await expect(xPost).toBeVisible()
  await xPost.locator('.preview-post-content').click()
  await expect(page.locator('.outbox-platform-preview.is-detail')).toBeVisible()
  await expect(page.locator('.lightbox')).toHaveCount(0)

  await page.goto(`${e2eOrigin()}/zhihu/articles/01`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  await page.locator('.pane-preview .device-switch').getByRole('button', { name: '信息流', exact: true }).click()
  const zhihuCard = page.locator('.outbox-block-preview.is-feed')
  await expect(zhihuCard).toBeVisible()
  await zhihuCard.locator('.platform-title').click()
  await expect(page.locator('.outbox-block-preview.is-detail')).toBeVisible()
  await expect(page.locator('.lightbox')).toHaveCount(0)
})

test('英文微博和 X 顶部频道保持完整且不重叠', async ({ page }) => {
  await page.setViewportSize({ width: 1716, height: 1000 })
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
  await expect(page.locator('.weibo-detail-follow')).toHaveText('+关注')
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
  await expect(like.locator('[data-preview-icon="weibo-like"]')).toBeVisible()
  await like.hover()
  expect(await like.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  await like.click()
  await expect(like).toHaveAttribute('aria-pressed', 'true')
  await expect(like).toHaveAttribute('data-active', 'true')
  await expect(like).toHaveCSS('color', 'rgb(255, 130, 0)')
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

test('其它平台：互动按钮点亮用各自官方色，关注按钮跟着平台换色', async ({ page }) => {
  await openDraft(page, 'x')
  const xLike = page.locator('[data-preview-action="x-赞"]:visible').first()
  await xLike.hover()
  expect(await xLike.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  await xLike.click()
  await expect(xLike).toHaveAttribute('aria-pressed', 'true')
  await expect(xLike).toHaveCSS('color', 'rgb(249, 24, 128)')
  const xSave = page.locator('[data-preview-action="x-收藏"]:visible').first()
  await xSave.click()
  await expect(xSave).toHaveCSS('color', 'rgb(29, 155, 240)')

  await openDraft(page, 'bluesky')
  const blueskyLike = page.locator('[data-preview-action="bluesky-赞"]:visible').first()
  await blueskyLike.click()
  await expect(blueskyLike).toHaveCSS('color', 'rgb(236, 72, 153)')
  const blueskyFollow = page.locator('.bluesky-follow:visible').first()
  await expect(blueskyFollow).toHaveCSS('background-color', 'rgb(17, 133, 254)')
  await expect(blueskyFollow).toHaveText('关注')

  await page.goto(`${e2eOrigin()}/zhihu/articles/01`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  const agree = page.locator('[data-preview-action="article-answer-赞同"]:visible').first()
  await agree.hover()
  expect(await agree.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  await agree.click()
  await expect(agree).toHaveCSS('color', 'rgb(23, 114, 246)')
  const zhihuFollow = page.locator('.zhihu-author-row .preview-follow-button:visible').first()
  await expect(zhihuFollow).toHaveCSS('color', 'rgb(23, 114, 246)')
  await expect(zhihuFollow).toHaveText('+ 关注')
  await zhihuFollow.click()
  await expect(zhihuFollow).toHaveText('已关注')
})

test('手机场景条：首尾胶囊留在屏幕圆角内，投影不被分段裁切', async ({ page }) => {
  const create = await page.request.post('/api/articles', { data: {}, headers: { origin: e2eOrigin() } })
  const draft = await create.json() as { id: string; revision: string }
  created.push({ line: 'wechat', id: draft.id })
  const patch = await page.request.patch(`/api/articles/${encodeURIComponent(draft.id)}`, {
    data: { expectedRevision: draft.revision, title: '预览交互测试标题', body: '用于验证场景条的一段预览正文。' },
    headers: { origin: e2eOrigin() },
  })
  expect(patch.ok(), await patch.text()).toBe(true)
  await page.goto(`${e2eOrigin()}/wechat/articles/${draft.id}`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  const bar = page.locator('.pane-preview .device-switch')
  await expect(bar.locator('.seg__item')).toHaveCount(4)

  // 等宽分段不滚动，不应带滚动渐隐遮罩和滚动裁剪，否则滑块投影会被裁在分段框内。
  await settleLaunch(page)
  await expect.poll(() => bar.evaluate((node) => {
    const seg = node.querySelector('.seg')
    if (!(seg instanceof HTMLElement)) return null
    const style = getComputedStyle(seg)
    return { mask: style.maskImage, overflowX: style.overflowX, overflowY: style.overflowY, animation: style.animationName }
  })).toEqual({ mask: 'none', overflowX: 'visible', overflowY: 'visible', animation: 'none' })

  const readGeometry = () => bar.evaluate((node) => {
    const phone = node.closest('.device-phone') as HTMLElement
    const screen = phone.querySelector('.device-screen') as HTMLElement
    const segNode = node.querySelector('.seg') as HTMLElement
    const item = node.querySelector('.seg__item[aria-current="page"]') as HTMLElement
    const thumb = getComputedStyle(segNode, '::before')
    const sr = screen.getBoundingClientRect()
    const ir = item.getBoundingClientRect()
    // 屏幕圆角：.device-screen 的 border-radius 17.85% / 8.6%，corner-shape: superellipse(1.13)。
    const radiusX = sr.width * 0.1785
    const radiusY = sr.height * 0.086
    const exponent = 1.13
    // 胶囊向外扩一圈仍应落在超椭圆内：既验证不被屏幕圆角裁切，也留出投影空间（实测最小净距约 1.7% 屏宽）。
    const margin = sr.width * 0.012
    const x0 = ir.left - sr.left - margin
    const x1 = ir.right - sr.left + margin
    const y0 = ir.top - sr.top - margin
    const y1 = ir.bottom - sr.top + margin
    const radius = ir.height / 2 + margin
    const cy = (y0 + y1) / 2
    const inside = (x: number, y: number) => {
      const dx = Math.min(x, sr.width - x)
      const dy = Math.min(y, sr.height - y)
      if (dx >= radiusX || dy >= radiusY) return true
      return ((radiusX - dx) / radiusX) ** exponent + ((radiusY - dy) / radiusY) ** exponent <= 1
    }
    let allInside = true
    for (let index = 0; index < 180; index += 1) {
      const angle = (index / 180) * Math.PI * 2
      const cx = Math.cos(angle) < 0 ? x0 + radius : x1 - radius
      if (!inside(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius)) allInside = false
    }
    const zoom = Number(getComputedStyle(phone).zoom) || 1
    return {
      allInside,
      thumbWidth: Number.parseFloat(thumb.width),
      thumbHeight: Number.parseFloat(thumb.height),
      expectedWidth: ir.width / zoom,
      expectedHeight: ir.height / zoom,
      shadow: thumb.boxShadow,
    }
  })

  for (const name of ['消息列表', '转发卡片']) {
    await bar.getByRole('button', { name, exact: true }).click()
    await expect(bar.getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page')
    let geometry = await readGeometry()
    await expect.poll(async () => {
      geometry = await readGeometry()
      return geometry.allInside
        && Math.abs(geometry.thumbWidth - geometry.expectedWidth) <= 0.75
        && Math.abs(geometry.thumbHeight - geometry.expectedHeight) <= 0.75
    }, { message: `${name} 的胶囊应等大贴合分段并留在屏幕圆角内` }).toBe(true)
    expect(geometry.shadow).not.toBe('none')
  }
})

test('浏览器场景条：保留浏览器工具栏识别，场景与全屏共用同一胶囊轨道', async ({ page }) => {
  await page.setViewportSize({ width: 1716, height: 900 })
  await openDraft(page, 'sspai')
  const bar = page.locator('.pane-preview .device-browser .device-switch')
  await expect(bar.locator('.seg > .seg__item')).toHaveCount(2)
  await expect(bar.locator('.preview-wide-toggle')).toHaveCount(1)
  const addressHeight = await page.locator('.device-browser-bar .device-address').evaluate((node) => node.getBoundingClientRect().height)
  const traffic = await page.locator('.device-browser-bar .device-traffic').evaluate((node) => {
    const dots = [...node.querySelectorAll('span')].map((dot) => {
      const rect = dot.getBoundingClientRect()
      return { left: rect.left, right: rect.right, width: rect.width, height: rect.height }
    })
    const box = node.getBoundingClientRect()
    const address = node.parentElement?.querySelector('.device-address')?.getBoundingClientRect()
    return { display: getComputedStyle(node).display, dots, right: box.right, addressLeft: address?.left ?? 0 }
  })
  expect(traffic.display).not.toBe('none')
  expect(traffic.dots).toHaveLength(3)
  expect(traffic.dots.every((dot) => dot.width >= 11 && dot.height >= 11)).toBe(true)
  expect(traffic.right).toBeLessThanOrEqual(addressHeight > 0 ? traffic.addressLeft : traffic.right)

  const readGeometry = () => bar.evaluate((node) => {
    const seg = node.querySelector('.seg') as HTMLElement
    const item = node.querySelector('.seg__item[aria-current="page"]') as HTMLElement
    const browserBar = node.closest('.device-browser-bar') as HTMLElement
    const toggle = node.querySelector<HTMLElement>('.preview-wide-toggle')
    const switchStyle = getComputedStyle(node)
    const segStyle = getComputedStyle(seg)
    const thumb = getComputedStyle(seg, '::before')
    const itemStyle = getComputedStyle(item)
    const switchBox = node.getBoundingClientRect()
    const segBox = seg.getBoundingClientRect()
    const barBox = browserBar.getBoundingClientRect()
    const itemBox = item.getBoundingClientRect()
    const toggleBox = toggle?.getBoundingClientRect()
    return {
      switchBackground: switchStyle.backgroundColor,
      switchPadding: switchStyle.padding,
      switchGap: switchStyle.columnGap,
      switchRadius: switchStyle.borderTopLeftRadius,
      segBackground: segStyle.backgroundColor,
      segPadding: segStyle.padding,
      segGap: segStyle.columnGap,
      segMask: segStyle.maskImage,
      segOverflow: segStyle.overflowX,
      segAnimation: segStyle.animationName,
      thumbWidth: Number.parseFloat(thumb.width),
      thumbHeight: Number.parseFloat(thumb.height),
      thumbRadius: thumb.borderTopLeftRadius,
      itemRadius: itemStyle.borderTopLeftRadius,
      shadow: thumb.boxShadow,
      itemWidth: itemBox.width,
      itemHeight: itemBox.height,
      barTop: barBox.top,
      barBottom: barBox.bottom,
      barRight: barBox.right,
      switchWidth: switchBox.width,
      switchTop: switchBox.top,
      switchBottom: switchBox.bottom,
      switchRight: switchBox.right,
      segRight: segBox.right,
      toggleParentIsSwitch: toggle?.parentElement === node,
      toggleIsSegment: toggle?.classList.contains('seg__item') ?? false,
      togglePosition: toggle ? getComputedStyle(toggle).position : '',
      toggleRadius: toggle ? getComputedStyle(toggle).borderTopLeftRadius : '',
      toggleBackground: toggle ? getComputedStyle(toggle).backgroundColor : '',
      toggleWidth: toggleBox?.width ?? 0,
      toggleHeight: toggleBox?.height ?? 0,
      toggleLeft: toggleBox?.left ?? 0,
      toggleRight: toggleBox?.right ?? 0,
      toggleCenterY: toggleBox ? (toggleBox.top + toggleBox.bottom) / 2 : 0,
      slotCenterY: (segBox.top + segBox.bottom) / 2,
      itemCenterY: (itemBox.top + itemBox.bottom) / 2,
    }
  })

  const geometry = await readGeometry()
  expect(['rgba(0, 0, 0, 0)', 'transparent']).not.toContain(geometry.switchBackground)
  expect(Number.parseFloat(geometry.switchPadding)).toBe(2)
  expect(Number.parseFloat(geometry.switchGap)).toBe(2)
  expect(['rgba(0, 0, 0, 0)', 'transparent']).toContain(geometry.segBackground)
  expect(Number.parseFloat(geometry.segPadding)).toBe(0)
  expect(Number.parseFloat(geometry.segGap)).toBe(2)
  expect(geometry.switchRadius).toBe(geometry.itemRadius)
  expect(geometry.thumbRadius).toBe(geometry.itemRadius)
  expect(geometry.segMask).toBe('none')
  expect(geometry.segOverflow).toBe('visible')
  expect(geometry.segAnimation).toBe('none')
  expect(Math.abs(geometry.itemHeight - addressHeight)).toBeLessThanOrEqual(1)
  expect(Math.abs(geometry.thumbWidth - geometry.itemWidth)).toBeLessThanOrEqual(0.75)
  expect(Math.abs(geometry.thumbHeight - geometry.itemHeight)).toBeLessThanOrEqual(0.75)
  expect(geometry.shadow).not.toBe('none')
  expect(geometry.switchTop).toBeGreaterThanOrEqual(geometry.barTop)
  expect(geometry.switchBottom).toBeLessThanOrEqual(geometry.barBottom)
  expect(geometry.toggleParentIsSwitch).toBe(true)
  expect(geometry.toggleIsSegment).toBe(true)
  expect(geometry.togglePosition).not.toBe('absolute')
  expect(geometry.togglePosition).not.toBe('fixed')
  expect(geometry.toggleRadius).toBe(geometry.itemRadius)
  expect(Math.abs(geometry.barRight - geometry.switchRight - 12)).toBeLessThanOrEqual(1)
  expect(Math.abs(geometry.switchRight - geometry.toggleRight - 2)).toBeLessThanOrEqual(1)
  expect(Math.abs(geometry.toggleLeft - geometry.segRight - 2)).toBeLessThanOrEqual(1)
  expect(Math.abs(geometry.toggleWidth - geometry.itemHeight)).toBeLessThanOrEqual(1)
  expect(Math.abs(geometry.toggleHeight - geometry.itemHeight)).toBeLessThanOrEqual(1)
  expect(Math.abs(geometry.toggleCenterY - geometry.slotCenterY)).toBeLessThanOrEqual(1)
  expect(Math.abs(geometry.toggleCenterY - geometry.itemCenterY)).toBeLessThanOrEqual(1)
  expect(Math.abs(geometry.toggleCenterY - (geometry.barTop + geometry.barBottom) / 2)).toBeLessThanOrEqual(1)

  for (const name of ['详情', '信息流']) {
    await bar.getByRole('button', { name, exact: true }).click()
    await expect(bar.getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page')
    await expect.poll(async () => {
      const next = await readGeometry()
      return Math.abs(next.thumbWidth - next.itemWidth) <= 0.75 && Math.abs(next.thumbHeight - next.itemHeight) <= 0.75
    }, { message: `${name} 的胶囊应贴满分段` }).toBe(true)
  }

  await bar.locator('.preview-wide-toggle').click()
  await expect(page.locator('.pane-preview-wide')).toBeVisible()
  await expect(bar.locator('.preview-wide-toggle')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => {
    const wide = await readGeometry()
    return wide.toggleParentIsSwitch
      && wide.toggleIsSegment
      && !['rgba(0, 0, 0, 0)', 'transparent'].includes(wide.toggleBackground)
      && wide.toggleRadius === wide.itemRadius
      && Math.abs(wide.switchWidth - 240) <= 1
      && Math.abs(wide.barRight - wide.switchRight - 12) <= 1
      && Math.abs(wide.switchRight - wide.toggleRight - 2) <= 1
      && Math.abs(wide.toggleCenterY - wide.slotCenterY) <= 1
      && Math.abs(wide.toggleCenterY - (wide.barTop + wide.barBottom) / 2) <= 1
  }, { message: '宽屏预览下全屏按钮仍留在场景轨道内并与分段垂直居中' }).toBe(true)
})

type MotionProbe = {
  before: string[]
  after: string[]
  dir: string | null
  enter: string | null
  exit: string | null
  tier: string | null
  mode: string | null
  scrollTop: number
  morph: boolean
  scoped: boolean
  surfaceHeights: number[]
}

async function installMotionProbe(page: Page) {
  await page.evaluate(() => {
    const proto = Element.prototype as unknown as {
      startViewTransition?: (this: Element, update: ViewTransitionUpdateCallback) => ViewTransition
    }
    const original = proto.startViewTransition
    if (!original) return
    const probes: MotionProbe[] = []
    ;(window as unknown as { __motionProbes: MotionProbe[]; __documentMorphCalls: number }).__motionProbes = probes
    ;(window as unknown as { __documentMorphCalls: number }).__documentMorphCalls = 0
    const docProto = Document.prototype as unknown as { startViewTransition?: () => ViewTransition }
    if (docProto.startViewTransition) {
      const originalDoc = docProto.startViewTransition
      docProto.startViewTransition = function () {
        ;(window as unknown as { __documentMorphCalls: number }).__documentMorphCalls += 1
        return originalDoc.call(this)
      }
    }
    proto.startViewTransition = function (update: ViewTransitionUpdateCallback) {
      const scope = this as HTMLElement
      const names = () => [...scope.querySelectorAll<HTMLElement>('[style*="view-transition-name"]')]
        .map((node) => `${node.style.viewTransitionName}:${node.tagName.toLowerCase()}`)
        .sort()
      const before = names()
      return original.call(scope, () => {
        update()
        probes.push({
          before,
          after: names(),
          dir: scope.dataset.previewDir ?? null,
          enter: scope.dataset.previewEnter ?? null,
          exit: scope.dataset.previewExit ?? null,
          tier: scope.dataset.previewTier ?? null,
          mode: scope.dataset.previewMode ?? null,
          scrollTop: scope.scrollTop,
          morph: scope.classList.contains('is-preview-morph'),
          scoped: scope.matches('.device-screen-content') && scope.closest('.pane-preview') !== null,
          surfaceHeights: [...scope.querySelectorAll<HTMLElement>('[data-preview-role="surface"]')]
            .map((node) => Number.parseFloat(node.style.maxHeight))
            .filter((value) => Number.isFinite(value)),
        })
      })
    }
  })
}

async function readMotionProbes(page: Page): Promise<MotionProbe[]> {
  return page.evaluate(() => (window as unknown as { __motionProbes?: MotionProbe[] }).__motionProbes ?? [])
}

test('场景切换：所有平台预览共用一轮柔和过渡，具名部位随场景连续变形', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1716, height: 1000 })

  // 公众号：消息列表 → 主页（身份、账号名、封面、标题与容器层同向变形）→ 正文（近距档，容器/封面/标题连续）。
  await page.goto(`${e2eOrigin()}/wechat/articles/01`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  await settleLayout(page)
  await installMotionProbe(page)
  const wechatTabs = page.locator('.pane-preview .device-switch')
  // 编辑区初始焦点会把预览对齐到摘要；等这段滚动停稳再回到顶部，验证顶部状态下的共享角色变形。
  await settleScroll(page.locator('.device-screen-content'))
  const wechatContent = page.locator('.device-screen-content')
  await wechatContent.evaluate((node: HTMLElement) => { node.scrollTop = 0 })
  await expect.poll(() => wechatContent.evaluate((node: HTMLElement) => node.scrollTop)).toBe(0)

  await wechatTabs.getByRole('button', { name: '消息列表', exact: true }).click()
  await expect.poll(async () => (await readMotionProbes(page)).length).toBe(1)
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  await wechatTabs.getByRole('button', { name: '公众号主页', exact: true }).click()
  await expect.poll(async () => (await readMotionProbes(page)).length).toBe(2)
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  await wechatTabs.getByRole('button', { name: '正文', exact: true }).click()
  await expect.poll(async () => (await readMotionProbes(page)).length).toBe(3)
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  const wechat = await readMotionProbes(page)
  expect(wechat).toHaveLength(3)
  // 正文 → 消息列表：容器/封面/标题共享，正文头部封面落点是同一张图，不再单侧硬切。
  expect(wechat[0]).toMatchObject({ dir: 'back', enter: null, exit: null, tier: 'near', mode: 'morph', scrollTop: 0, morph: true })
  expect(wechat[0].before).toEqual(expect.arrayContaining(['preview-title:h1', 'preview-cover:img', 'preview-surface:span']))
  expect(wechat[0].after).toEqual(expect.arrayContaining(['preview-title:button', 'preview-cover:img', 'preview-surface:span']))
  expect(wechat[0].scoped).toBe(true)
  expect(wechat[0].surfaceHeights.length).toBeGreaterThan(0)
  expect(Math.max(...wechat[0].surfaceHeights)).toBeLessThanOrEqual(await page.locator('.device-screen-content').evaluate((node: HTMLElement) => node.clientHeight))
  // 消息列表 → 主页：头像、账号名、封面、标题、容器层五个角色同名连续。
  expect(wechat[1]).toMatchObject({ dir: 'forward', enter: null, exit: null, morph: true })
  expect(wechat[1].before).toEqual(expect.arrayContaining(['preview-avatar:span', 'preview-author:span', 'preview-cover:img', 'preview-title:button', 'preview-surface:span']))
  expect(wechat[1].after).toEqual(expect.arrayContaining(['preview-avatar:span', 'preview-author:span', 'preview-cover:img', 'preview-title:button', 'preview-surface:span']))
  // 主页 → 正文：容器、封面、标题连续；账号名和日期不硬连，避免反向横穿。主页资料区把卡片标题推到较远处，走远距档。
  expect(wechat[2]).toMatchObject({ dir: 'forward', enter: null, exit: null, tier: 'far', morph: true })
  expect(wechat[2].before).toEqual(expect.arrayContaining(['preview-cover:img', 'preview-title:button', 'preview-surface:span']))
  expect(wechat[2].after).toEqual(expect.arrayContaining(['preview-cover:img', 'preview-title:h1', 'preview-surface:span']))
  await expect.poll(() => page.locator('[style*="view-transition-name"]').count()).toBe(0)
  await expect(page.locator('.device-screen-content')).not.toHaveAttribute('data-preview-dir', /.*/)
  await expect(page.locator('.device-screen-content')).not.toHaveAttribute('data-preview-enter', /.*/)
  await expect(page.locator('.device-screen-content')).not.toHaveAttribute('data-preview-exit', /.*/)
  await expect(page.locator('.device-screen-content')).not.toHaveAttribute('data-preview-tier', /.*/)
  // 过渡状态不挂到 html，也不调用文档级 API：页面外壳与其他区域不参与快照或重绘。
  await expect(page.locator('html')).not.toHaveClass(/is-preview-morph/)
  await expect(page.locator('html')).not.toHaveAttribute('data-preview-dir', /.*/)
  expect(await page.evaluate(() => (window as unknown as { __documentMorphCalls?: number }).__documentMorphCalls ?? 0)).toBe(0)

  // 过渡中连续点按只保留最后一次目标：正文 → 消息列表后立刻点主页再点转发卡片，
  // 第一段收尾后直接接上转发卡片，不把中间状态当成下一次起点。
  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.pane-preview .device-switch .seg__item')]
    const click = (label: string) => buttons.find((button) => button.textContent?.trim() === label)?.click()
    click('消息列表')
    click('公众号主页')
    click('转发卡片')
  })
  await expect(page.locator('.share-card')).toBeVisible()
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  const queued = await readMotionProbes(page)
  expect(queued).toHaveLength(5)
  expect(queued[3]).toMatchObject({ dir: 'back', morph: true })
  expect(queued[4]).toMatchObject({ dir: 'forward', morph: true })
  expect(queued[4].before).toEqual(expect.arrayContaining(['preview-title:button', 'preview-cover:img', 'preview-surface:span']))
  expect(queued[4].after).toEqual(expect.arrayContaining(['preview-title:p', 'preview-cover:img', 'preview-surface:span']))

  // 小红书（带首图）：详情 → 信息流，容器、首图、标题、头像、账号名同向变形。
  const createdDraft = await page.request.post('/api/xiaohongshu', { data: {}, headers: { origin: e2eOrigin() } })
  const note = await createdDraft.json() as { id: string; revision: string }
  created.push({ line: 'xiaohongshu', id: note.id })
  const imageBuffer = testImage()
  const upload = await page.request.post(`/api/media/xiaohongshu/${encodeURIComponent(note.id)}/image`, {
    headers: { origin: e2eOrigin(), 'content-type': 'image/png', 'x-file-name': encodeURIComponent('cover.png') },
    data: imageBuffer,
  })
  expect(upload.ok(), await upload.text()).toBe(true)
  const uploaded = await upload.json() as { file: string }
  const saved = await page.request.patch(`/api/xiaohongshu/${encodeURIComponent(note.id)}`, {
    data: { expectedRevision: note.revision, title: '带封面的图文笔记标题', body: '用于验证首图过渡的一段正文。', images: [uploaded.file], topics: ['测试'] },
    headers: { origin: e2eOrigin() },
  })
  expect(saved.ok(), await saved.text()).toBe(true)
  await page.goto(`${e2eOrigin()}/xiaohongshu/notes/${note.id}`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  await installMotionProbe(page)
  await page.locator('.pane-preview .device-switch').getByRole('button', { name: '信息流', exact: true }).click()
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  const noteProbe = (await readMotionProbes(page))[0]
  expect(noteProbe).toMatchObject({ dir: 'forward', enter: null, exit: null, morph: true })
  expect(noteProbe.before).toEqual(expect.arrayContaining(['preview-cover:img', 'preview-title:h2', 'preview-surface:span', 'preview-avatar:span', 'preview-author:span']))
  expect(noteProbe.after).toEqual(expect.arrayContaining(['preview-cover:img', 'preview-title:h2', 'preview-surface:span', 'preview-avatar:span', 'preview-author:span']))
  expect(noteProbe.scoped).toBe(true)

  // X：没有标题和封面节点，容器、正文、头像、账号名、时间五个角色连续。
  await page.goto(`${e2eOrigin()}/x/posts/01`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  await installMotionProbe(page)
  await page.locator('.pane-preview .outbox-scene-switch').getByRole('button', { name: '信息流', exact: true }).click()
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  const xProbe = (await readMotionProbes(page))[0]
  expect(xProbe).toMatchObject({ dir: 'forward', morph: true })
  expect(xProbe.before).toEqual(expect.arrayContaining(['preview-surface:span', 'preview-body:div', 'preview-author:span', 'preview-avatar:span']))
  expect(xProbe.after).toEqual(expect.arrayContaining(['preview-surface:span', 'preview-body:div', 'preview-author:span', 'preview-avatar:span']))
  expect(xProbe.scoped).toBe(true)

  // 浏览器外壳（少数派）：与手机共用 .device-screen-content 滚动容器和过渡作用域；容器、封面、标题、身份连续。
  await page.goto(`${e2eOrigin()}/sspai/articles/01`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.device-browser .device-screen .device-screen-content')).toHaveCount(1)
  await installMotionProbe(page)
  await page.locator('.pane-preview .outbox-scene-switch').getByRole('button', { name: '信息流', exact: true }).click()
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  const sspaiProbe = (await readMotionProbes(page))[0]
  expect(sspaiProbe).toMatchObject({ dir: 'forward', morph: true })
  expect(sspaiProbe.before).toEqual(expect.arrayContaining(['preview-title:h2', 'preview-surface:span']))
  expect(sspaiProbe.after).toEqual(expect.arrayContaining(['preview-title:h2', 'preview-surface:span']))
  expect(sspaiProbe.scoped).toBe(true)
  await expect.poll(() => page.locator('[style*="view-transition-name"]').count()).toBe(0)
})

test('预览过渡：元素级过渡在可见浏览器中只作用于预览滚动容器并完成', async ({ page }) => {
  // Playwright 无头 Chromium 对元素级视图过渡的预绘检查有环境性抖动（同一页面在可见窗口内稳定通过），
  // 这条断言在 --headed 下运行；无头套件仍由上一用例检查作用域、配对和清理，不把中止误判为成功。
  test.skip(process.env.ONEBIS_E2E_HEADED !== '1', '无头 Chromium 的元素级视图过渡预绘检查不稳定；用 --headed 运行')
  await page.setViewportSize({ width: 1716, height: 1000 })
  await page.goto(`${e2eOrigin()}/wechat/articles/01`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  // 等首屏字体与布局稳定两帧，避免把页面刚挂载时的布局抖动误算成过渡失败。
  await settleLayout(page)
  await page.evaluate(() => {
    const proto = Element.prototype as unknown as {
      startViewTransition?: (this: Element, update: ViewTransitionUpdateCallback) => ViewTransition
    }
    const original = proto.startViewTransition!
    const docProto = Document.prototype as unknown as { startViewTransition?: () => ViewTransition }
    const originalDoc = docProto.startViewTransition
    ;(window as unknown as { __docCalls: number }).__docCalls = 0
    if (originalDoc) {
      docProto.startViewTransition = function () {
        ;(window as unknown as { __docCalls: number }).__docCalls += 1
        return originalDoc.call(this)
      }
    }
    type VtCheck = {
      scope: string
      ready: string
      finished: string
      layers?: Record<string, string>
    }
    ;(window as unknown as { __vtCheck: VtCheck }).__vtCheck = {
      scope: '',
      ready: 'pending',
      finished: 'pending',
    }
    proto.startViewTransition = function (update: ViewTransitionUpdateCallback) {
      const scope = this as HTMLElement
      const check = (window as unknown as { __vtCheck: VtCheck }).__vtCheck
      check.scope = `${this.tagName.toLowerCase()}.${this.className}`
      const transition = original.call(scope, update)
      transition.ready.then(() => {
        check.ready = 'ok'
        check.layers = {
          scrollerBg: getComputedStyle(scope).backgroundColor,
          backdrop: getComputedStyle(scope, '::view-transition').backgroundColor,
          childrenZ: getComputedStyle(scope, '::view-transition-group-children(root)').zIndex,
          rootPairZ: getComputedStyle(scope, '::view-transition-image-pair(root)').zIndex,
          surfaceZ: getComputedStyle(scope, '::view-transition-group(preview-surface)').zIndex,
          titleZ: getComputedStyle(scope, '::view-transition-group(preview-title)').zIndex,
        }
      }, (error: Error) => { check.ready = `fail:${error.message}` })
      transition.finished.then(() => { check.finished = 'ok' }, () => { check.finished = 'ok' })
      return transition
    }
  })
  await page.locator('.pane-preview .device-switch').getByRole('button', { name: '消息列表', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __vtCheck: { ready: string } }).__vtCheck.ready)).toBe('ok')
  await expect.poll(() => page.evaluate(() => (window as unknown as { __vtCheck: { finished: string } }).__vtCheck.finished)).toBe('ok')
  const check = await page.evaluate(() => ({
    vt: (window as unknown as { __vtCheck: { scope: string; layers?: Record<string, string> } }).__vtCheck,
    docCalls: (window as unknown as { __docCalls: number }).__docCalls,
    settledBg: getComputedStyle(document.querySelector('.pane-preview .device-screen-content')!).backgroundColor,
  }))
  expect(check.vt.scope).toContain('device-screen-content')
  expect(check.vt.scope).toContain('is-preview-vt-scope')
  expect(check.docCalls).toBe(0)
  // 行为层级：容器层(0) < 根内容(1) < 标题(2)，作用域底色承接新场景底色，滚动容器自身透明。
  expect(check.vt.layers).toMatchObject({
    scrollerBg: 'rgba(0, 0, 0, 0)',
    childrenZ: 'auto',
    rootPairZ: '1',
    surfaceZ: '0',
    titleZ: '2',
    backdrop: check.settledBg,
  })
})

test('预览过渡：设备外框缩小时，过渡快照抵消二次缩放且清理后恢复', async ({ page }) => {
  test.skip(process.env.ONEBIS_E2E_HEADED !== '1', '无头 Chromium 的元素级视图过渡预绘检查不稳定；用 --headed 运行')
  await page.setViewportSize({ width: 1716, height: 900 })
  await page.goto(`${e2eOrigin()}/wechat/articles/01`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
  await settleLayout(page)
  const phoneZoom = await page.locator('.pane-preview .device-phone').evaluate((el) => Number.parseFloat(getComputedStyle(el).zoom))
  expect(phoneZoom).toBeGreaterThan(0.5)
  expect(phoneZoom).toBeLessThan(0.999)
  await page.evaluate(() => {
    type ZoomCheck = { ready: boolean; finished: boolean; error?: string; phoneZoom?: string; inlineVar?: string; vtZoom?: string }
    ;(window as unknown as { __zoomCheck: ZoomCheck }).__zoomCheck = { ready: false, finished: false }
    const proto = Element.prototype as unknown as {
      startViewTransition?: (this: Element, update: ViewTransitionUpdateCallback) => ViewTransition
    }
    const original = proto.startViewTransition!
    proto.startViewTransition = function (update: ViewTransitionUpdateCallback) {
      const scope = this as HTMLElement
      const check = (window as unknown as { __zoomCheck: ZoomCheck }).__zoomCheck
      const transition = original.call(scope, update)
      transition.ready.then(() => {
        const phone = scope.closest('.device-phone')
        check.ready = true
        check.phoneZoom = phone ? getComputedStyle(phone).zoom : ''
        check.inlineVar = scope.style.getPropertyValue('--preview-vt-zoom')
        check.vtZoom = getComputedStyle(scope, '::view-transition').zoom
      }, (error: Error) => { check.error = error.message })
      transition.finished.then(() => { check.finished = true }, () => { check.finished = true })
      return transition
    }
  })
  await page.locator('.pane-preview .device-switch').getByRole('button', { name: '消息列表', exact: true }).click()
  await expect.poll(() => page.evaluate(() => {
    const check = (window as unknown as { __zoomCheck: { ready: boolean; error?: string } }).__zoomCheck
    return check.ready || check.error || false
  })).toBe(true)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __zoomCheck: { finished: boolean } }).__zoomCheck.finished)).toBe(true)
  await expect(page.locator('.is-preview-morph')).toHaveCount(0)
  const check = await page.evaluate(() => {
    const scroller = document.querySelector('.pane-preview .device-screen-content')
    const zoom = (window as unknown as { __zoomCheck: { phoneZoom?: string; inlineVar?: string; vtZoom?: string } }).__zoomCheck
    return {
      ...zoom,
      restored: scroller instanceof HTMLElement ? scroller.style.getPropertyValue('--preview-vt-zoom') : 'missing',
    }
  })
  const checkedZoom = Number.parseFloat(check.phoneZoom ?? '')
  expect(checkedZoom).toBeCloseTo(phoneZoom, 3)
  expect(Number.parseFloat(check.inlineVar ?? '')).toBeCloseTo(1 / phoneZoom, 3)
  expect(Number.parseFloat(check.vtZoom ?? '')).toBeCloseTo(1 / phoneZoom, 2)
  expect(check.restored).toBe('')
})

test('宽屏预览：展开与收起沿真实窗口平滑过渡，保留顶栏与浏览器圆角', async ({ page }) => {
  await openDraft(page, 'sspai')
  await settleLaunch(page)
  const pane = page.locator('#desk-preview')
  const head = page.locator('.ship-head')
  const browser = pane.locator('.device-browser')
  const toggle = pane.locator('.preview-wide-toggle')
  const readPane = () => pane.evaluate((node) => {
    const box = node.getBoundingClientRect()
    return {
      left: Math.round(box.left),
      top: Math.round(box.top),
      width: Math.round(box.width),
      height: Math.round(box.height),
      animations: node.getAnimations().length,
      motion: node.classList.contains('pane-preview-wide-motion'),
      wide: node.classList.contains('pane-preview-wide'),
    }
  })
  const readHead = () => head.evaluate((node) => {
    const box = node.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return {
      left: Math.round(box.left),
      top: Math.round(box.top),
      bottom: Math.round(box.bottom),
      width: Math.round(box.width),
      hittable: !!hit?.closest('.ship-head'),
    }
  })
  const readBrowser = () => browser.evaluate((node) => {
    const box = node.getBoundingClientRect()
    const style = getComputedStyle(node)
    return {
      left: Math.round(box.left),
      top: Math.round(box.top),
      right: Math.round(box.right),
      bottom: Math.round(box.bottom),
      width: Math.round(box.width),
      radii: [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius]
        .map((value) => Math.round(Number.parseFloat(value))),
      shadow: style.boxShadow,
    }
  })

  const normal = await readPane()
  const headBefore = await readHead()
  const browserBefore = await readBrowser()
  const panesBox = (await page.locator('.panes').boundingBox())!
  const panesLeft = Math.round(panesBox.x)
  const panesWidth = Math.round(panesBox.width)
  expect(headBefore.hittable).toBe(true)
  expect(browserBefore.radii).toEqual([20, 20, 20, 20])

  // 几何过渡停在半程取样，不依赖固定等待时长；脚本读同一个时长 token，恢复后自行落定。
  const pauseAt = async (time: number) => {
    await expect.poll(async () => (await readPane()).animations).toBeGreaterThan(0)
    await pane.evaluate(async (node, at) => {
      const animation = node.getAnimations()[0]
      animation.pause()
      await animation.ready
      animation.currentTime = at
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
    }, time)
    return readPane()
  }
  const resume = () => pane.evaluate((node) => {
    node.getAnimations().forEach((animation) => animation.play())
  })
  const slow = await page.addStyleTag({ content: ':root { --duration-exp-fast: 1600ms !important; }' })

  await toggle.click()
  await expect(pane).toHaveAttribute('data-wide', 'true')
  await expect(pane).toHaveClass(/\bpane-preview-wide\b/)
  const expanding = await pauseAt(400)
  expect(expanding).toMatchObject({ top: normal.top, height: normal.height })
  expect(expanding.width).toBeGreaterThan(normal.width + 40)
  expect(expanding.width).toBeLessThan(panesWidth - 40)
  await resume()
  await expect.poll(async () => (await readPane()).animations, { timeout: 6000 }).toBe(0)
  const wide = await readPane()
  expect(wide).toMatchObject({ left: panesLeft, top: headBefore.bottom, width: panesWidth, wide: true, motion: false })

  // 顶栏原位保留、仍可命中；浏览器窗口在顶栏下沿用同一组圆角、描边和投影。
  expect(await readHead()).toEqual(headBefore)
  const browserWide = await readBrowser()
  expect(browserWide.top).toBe(headBefore.bottom + 8)
  expect(browserWide.left).toBe(wide.left + 8)
  expect(browserWide.right).toBe(wide.left + wide.width - 8)
  expect(browserWide.bottom).toBe(wide.top + wide.height - 8)
  expect(browserWide.radii).toEqual(browserBefore.radii)
  expect(browserWide.shadow).not.toBe('none')

  // 收起：立即回到非宽屏状态，由预览栏暂留展开层收拢回右栏矩形。
  await toggle.click()
  await expect(pane).not.toHaveAttribute('data-wide', 'true')
  await expect(pane).toHaveClass(/\bpane-preview-wide-motion\b/)
  const shrinking = await pauseAt(400)
  expect(shrinking).toMatchObject({ top: normal.top, height: normal.height, motion: true })
  expect(shrinking.width).toBeLessThan(wide.width - 40)
  expect(shrinking.width).toBeGreaterThan(normal.width + 40)
  await resume()
  await expect.poll(async () => {
    const state = await readPane()
    return state.animations === 0 && !state.motion
  }, { timeout: 6000 }).toBe(true)
  expect(await readPane()).toMatchObject({ left: normal.left, top: normal.top, width: normal.width, height: normal.height, wide: false })
  await slow.evaluate((el) => el.remove())

  // 开启“减少动态效果”时直接落位，不启动几何过渡动画。
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await toggle.click()
  await expect(pane).toHaveAttribute('data-wide', 'true')
  await expect(pane).toHaveClass(/\bpane-preview-wide\b/)
  expect(await readPane()).toMatchObject({ width: wide.width, wide: true, motion: false })
  await expect.poll(async () => (await readPane()).animations).toBe(0)
})

function testImage(): Buffer {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGP8z8AARAwMjDAGACwBA/+bN0nIAAAAAElFTkSuQmCC',
    'base64',
  )
}

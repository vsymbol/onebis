import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'
import { assumeNormalTransparency } from './media.ts'
import { settleBox, settleLaunch, settleLayout } from './motion.ts'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'

test.describe.configure({ mode: 'serial' })
// 这个文件验证过渡、高光和开合编排，按默认动效偏好运行；减弱动态分支在各用例里显式切换。
test.use({ reducedMotion: 'no-preference' })

test.beforeEach(async ({ page }) => {
  await assumeNormalTransparency(page)
})

test('侧栏按稿件形态列出渠道', async ({ page }) => {
  await page.setViewportSize({ width: 1716, height: 1000 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const nav = page.getByRole('navigation', { name: '导航' })
  await expect(nav.getByText('长文', { exact: true })).toBeVisible()
  await expect(nav.getByText('动态', { exact: true })).toBeVisible()
  await expect(nav.getByText('图文', { exact: true })).toBeVisible()
  await expect(nav.getByText('视频', { exact: true })).toBeVisible()
  const labels = await nav.locator('.desk-sidebar-link__label').allInnerTexts()
  expect(labels.indexOf('公众号')).toBeLessThan(labels.indexOf('知乎'))
  expect(labels.indexOf('小众软件')).toBeLessThan(labels.indexOf('X'))
  expect(labels.indexOf('X')).toBeLessThan(labels.indexOf('微博'))
  expect(labels.indexOf('微博')).toBeLessThan(labels.indexOf('Threads'))
  expect(labels.indexOf('Threads')).toBeLessThan(labels.indexOf('Bluesky'))
  expect(labels.indexOf('Bluesky')).toBeLessThan(labels.indexOf('Mastodon'))
  expect(labels.indexOf('Mastodon')).toBeLessThan(labels.indexOf('即刻'))
  expect(labels.indexOf('即刻')).toBeLessThan(labels.indexOf('小红书'))
  expect(labels.indexOf('小红书')).toBeLessThan(labels.indexOf('公众号贴图'))
  expect(labels.indexOf('公众号贴图')).toBeLessThan(labels.indexOf('抖音'))
  expect(labels.indexOf('抖音')).toBeLessThan(labels.indexOf('视频号'))

  await page.goto('/wechat-pic/notes', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('navigation', { name: '公众号贴图' })).toBeVisible()
  await page.getByRole('button', { name: '平台资料' }).click()
  await expect(page.getByRole('button', { name: '平台规则' })).toBeVisible()

  await page.goto('/wechat-channels/films', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('navigation', { name: '视频号' })).toBeVisible()
  await page.getByRole('button', { name: '平台资料' }).click()
  await expect(page.getByRole('heading', { name: '平台定位', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '视频号定位' })).toHaveCount(0)
})

test('收起侧栏后隐藏开关，悬停临时展开且不推动正文', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const nav = page.getByRole('navigation', { name: '导航' })
  const kinds = nav.locator('.desk-nav-kind:not(.ai-nav-group)')
  await expect(kinds).toHaveCount(4)
  const paint = () =>
    kinds.evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node)
        const rule = getComputedStyle(node, '::before')
        return {
          background: style.backgroundColor,
          outline: `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}`,
          radius: style.borderRadius,
          padding: style.padding,
          rule: rule.content,
        }
      }),
    )
  const open = await paint()
  expect(open[0]?.background).toBe('rgba(0, 0, 0, 0)')
  // 首屏落位完成后再测过渡，否则 is-inset-snap 会关掉侧栏动画。
  await expect(page.locator('.desk')).not.toHaveClass(/is-inset-snap/)
  await expect(nav.locator('.desk-sidebar-brand-link .desk-sidebar-logo')).toBeHidden()
  await expect(nav.locator('.desk-sidebar-brand-link .desk-sidebar-wordmark')).toBeVisible()
  const centeredWordmark = () =>
    nav.evaluate((root) => {
      const wordmark = root.querySelector<HTMLElement>('.desk-sidebar-wordmark')
      if (!wordmark) return null
      const mark = wordmark.getBoundingClientRect()
      const link = root.querySelector<HTMLElement>('.desk-sidebar-brand-link')
      if (!link) return null
      const area = link.getBoundingClientRect()
      return Math.abs(mark.left + mark.width / 2 - (area.left + area.width / 2))
    })
  expect(await centeredWordmark()).not.toBeNull()
  expect((await centeredWordmark())!).toBeLessThan(1)
  const brandHitArea = await nav.evaluate((root) => {
    const brand = root.querySelector('.desk-sidebar-brand')
    const link = root.querySelector('.desk-sidebar-brand-link')
    const toggle = root.querySelector('.desk-sidebar-toggle')
    if (!brand || !link || !toggle) return null
    const brandRect = brand.getBoundingClientRect()
    const linkRect = link.getBoundingClientRect()
    const toggleRect = toggle.getBoundingClientRect()
    const hit = document.elementFromPoint(linkRect.left + 4, linkRect.top + linkRect.height / 2)
    return {
      leftGap: Math.abs(linkRect.left - brandRect.left),
      rightGap: Math.abs(toggleRect.left - linkRect.right),
      leftClickable: hit?.closest('.desk-sidebar-brand-link') === link,
    }
  })
  expect(brandHitArea).not.toBeNull()
  expect(brandHitArea!.leftGap).toBeLessThan(1)
  expect(brandHitArea!.rightGap).toBeLessThan(1)
  expect(brandHitArea!.leftClickable).toBe(true)
  const toggleBox = () =>
    nav.evaluate((root) => {
      const toggle = root.querySelector('.desk-sidebar-toggle')
      if (!(toggle instanceof HTMLElement)) return null
      const rect = toggle.getBoundingClientRect()
      return { width: rect.width, height: rect.height }
    })
  const expectToggleCell = (metrics: { width: number; height: number } | null) => {
    expect(metrics).not.toBeNull()
    expect(Math.abs(metrics!.width - 24)).toBeLessThan(1)
    expect(Math.abs(metrics!.height - 24)).toBeLessThan(1)
  }
  const mainPadding = () => page.locator('.desk-main').evaluate((element) => getComputedStyle(element).paddingLeft)
  const settled = () =>
    nav.evaluate((el) =>
      Promise.all(
        el
          .getAnimations({ subtree: true })
          .filter((a) => a.timeline instanceof DocumentTimeline)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    )
  const geometryAt = (time: number) =>
    nav.evaluate((root, currentTime) => {
      // 滚动渐隐挂在滚动时间线上，永远不结束，也不是这里要量的开合过渡。
      const animations = root.getAnimations({ subtree: true }).filter((a) => a.timeline instanceof DocumentTimeline)
      animations.forEach((animation) => {
        animation.pause()
        animation.currentTime = currentTime
      })
      const box = (selector: string) => {
        const rect = root.querySelector(selector)!.getBoundingClientRect()
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
      }
      const wordmark = box('.desk-sidebar-wordmark')
      const toggle = box('.desk-sidebar-toggle')
      const overlap = Math.min(wordmark.right, toggle.right) - Math.max(wordmark.left, toggle.left) > 0 &&
        Math.min(wordmark.bottom, toggle.bottom) - Math.max(wordmark.top, toggle.top) > 0
      const sidebarWidth = root.getBoundingClientRect().width
      animations.forEach((animation) => animation.play())
      return { overlap, sidebarWidth, wordmark, toggle }
    }, time)
  expectToggleCell(await toggleBox())
  expect(await mainPadding()).toBe('216px')

  await nav.getByRole('button', { name: '收起侧栏' }).click()
  await expect(page.locator('.desk')).toHaveClass(/is-collapsed/)
  await expect(nav.getByRole('button', { name: '展开侧栏' })).toHaveCount(0)
  await expect.poll(mainPadding).toBe('72px')
  await settled()
  expect(await paint()).toEqual(open)
  await expect(nav.locator('.desk-sidebar-wordmark')).toBeHidden()
  await expect(nav.locator('.desk-sidebar-logo')).toBeVisible()
  const logoAligned = await nav.evaluate((root) => {
    const logo = root.querySelector('.desk-sidebar-logo')
    const marks = [...root.querySelectorAll('.desk-nav-kind .desk-rail-slot')]
    if (!(logo instanceof HTMLElement) || marks.length === 0) return null
    const mid = (element: Element) => {
      const box = element.getBoundingClientRect()
      return box.left + box.width / 2
    }
    return Math.max(...marks.map((mark) => Math.abs(mid(mark) - mid(logo))))
  })
  expect(logoAligned).not.toBeNull()
  expect(logoAligned!).toBeLessThan(1)

  // 点击收起后指针仍在栏内，不应立刻被 hover 重新弹开。
  await expect(nav.getByRole('button', { name: '展开侧栏' })).toHaveCount(0)
  await page.mouse.move(700, 500)
  await nav.hover()
  await expect(nav).toHaveAttribute('data-preview-open', '')
  const expand = nav.getByRole('button', { name: '展开侧栏' })
  await expect(expand).toBeVisible()
  const widths: number[] = []
  for (const time of [0, 80, 160]) {
    const frame = await geometryAt(time)
    expect(frame.overlap, `展开第 ${time}ms 的文字标与开关几何：${JSON.stringify(frame)}`).toBe(false)
    widths.push(frame.sidebarWidth)
  }
  expect(widths[0]).toBeLessThan(80)
  expect(widths[2]).toBeGreaterThan(widths[0])
  await settled()
  expect(await nav.evaluate((root) => root.getBoundingClientRect().width)).toBeCloseTo(200, 0)
  expectToggleCell(await toggleBox())
  await expect(nav.locator('.desk-sidebar-logo')).toBeHidden()
  await expect(nav.locator('.desk-sidebar-wordmark')).toBeVisible()
  expect((await centeredWordmark())!).toBeLessThan(1)
  expect(await mainPadding()).toBe('72px')

  await page.mouse.move(700, 500)
  await expect(nav).not.toHaveAttribute('data-preview-open', '')
  await settleBox(nav)
  await expect(expand).toHaveCount(0)
  await expect(page.locator('.desk')).toHaveClass(/is-collapsed/)
  await expect(nav.locator('.desk-sidebar-logo')).toBeVisible()
  await expect(nav.locator('.desk-sidebar-wordmark')).toBeHidden()
  expect(await mainPadding()).toBe('72px')

  await nav.hover()
  await expect(expand).toBeVisible()
  await expand.click()
  await expect(page.locator('.desk')).not.toHaveClass(/is-collapsed/)
  await expect(nav.getByRole('button', { name: '收起侧栏' })).toBeVisible()
  await page.mouse.move(700, 500)
  await expect(page.locator('.desk')).not.toHaveClass(/is-collapsed/)
  await expect.poll(mainPadding).toBe('216px')
})

test('键盘进入收起侧栏时临时展开，Escape 移出预览', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => localStorage.setItem('studio-sidebar', 'collapsed'))
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const nav = page.getByRole('navigation', { name: '导航' })
  await expect(nav.getByRole('button', { name: '展开侧栏' })).toHaveCount(0)

  await page.keyboard.press('Tab')
  await expect(nav).toHaveAttribute('data-preview-open', '')
  const expand = nav.getByRole('button', { name: '展开侧栏' })
  await expect(expand).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(expand).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(nav).not.toHaveAttribute('data-preview-open', '')
  await expect(expand).toHaveCount(0)
  await page.keyboard.press('Tab')
  await expect(nav).toHaveAttribute('data-preview-open', '')
  await expect(expand).toBeVisible()
  await expand.press('Enter')
  await expect(page.locator('.desk')).not.toHaveClass(/is-collapsed/)
  await page.mouse.move(700, 500)
  await nav.getByRole('button', { name: '收起侧栏' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.desk')).toHaveClass(/is-collapsed/)
  await settleBox(nav)
  await nav.hover()
  await expect(nav).toHaveAttribute('data-preview-open', '')
})

test.describe('触屏侧栏', () => {
  test.use({ hasTouch: true })

  test('收起后保留展开按钮', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    const nav = page.getByRole('navigation', { name: '导航' })
    await nav.getByRole('button', { name: '收起侧栏' }).click()
    await expect(page.locator('.desk')).toHaveClass(/is-collapsed/)
    const expand = nav.getByRole('button', { name: '展开侧栏' })
    await expect(expand).toBeVisible()
    await expect(nav.locator('.desk-sidebar-logo')).toBeVisible()
    await expect(nav.locator('.desk-sidebar-wordmark')).toBeHidden()
    await expand.click()
    await expect(page.locator('.desk')).not.toHaveClass(/is-collapsed/)
  })
})

test('底栏工具展开时合成一行图标，收起后竖排，并与渠道图标同轴', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.home-dashboard')).toBeVisible()
  const nav = page.getByRole('navigation', { name: '导航' })
  const geometry = () =>
    page.evaluate(() => {
      const root = document.querySelector('nav[aria-label="导航"]')
      const channel = root?.querySelector('.desk-sidebar-link:not(.desk-sidebar-brand-link) .desk-rail-slot')
      const icons = [...(root?.querySelectorAll('.desk-side-chip .desk-rail-slot') ?? [])].filter(
        (icon) => icon.getBoundingClientRect().width > 0,
      )
      const centerX = (element: Element) => {
        const box = element.getBoundingClientRect()
        return box.left + box.width / 2
      }
      return {
        channelX: channel ? centerX(channel) : null,
        icons: icons.map((icon) => {
          const box = icon.getBoundingClientRect()
          return { x: centerX(icon), top: box.top, width: box.width, height: box.height }
        }),
      }
    })
  const expanded = await geometry()
  expect(expanded.channelX).not.toBeNull()
  expect(expanded.icons).toHaveLength(4)
  expect(new Set(expanded.icons.map((icon) => icon.top)).size).toBe(1)
  expect(Math.abs(expanded.icons[0]!.x - expanded.channelX!)).toBeLessThan(1)
  expect(expanded.icons[1]!.x).toBeGreaterThan(expanded.icons[0]!.x)
  expect(expanded.icons[2]!.x).toBeGreaterThan(expanded.icons[1]!.x)
  expect(expanded.icons[3]!.x).toBeGreaterThan(expanded.icons[2]!.x)
  for (const icon of expanded.icons) {
    expect(icon.width).toBe(24)
    expect(icon.height).toBe(24)
  }
  await expect(nav.getByRole('combobox', { name: '语言' })).toBeVisible()
  await expect(nav.getByRole('button', { name: '快捷键' })).toBeVisible()
  await expect(nav.getByRole('button', { name: /切换到(?:暗色|亮色)/ })).toBeVisible()
  await expect(nav.getByRole('link', { name: '设置' })).toBeVisible()

  await nav.getByRole('button', { name: '快捷键' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await nav.getByRole('combobox', { name: '语言' }).click()
  await expect(page.getByRole('option', { name: '跟随系统' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('option', { name: '跟随系统' })).toHaveCount(0)
  // 等菜单把焦点还给触发按钮再收起侧栏，避免焦点落定晚于收起时再次打开临时展开。
  await expect(nav.getByRole('combobox', { name: '语言' })).toBeFocused()

  await nav.getByRole('button', { name: '收起侧栏' }).click()
  await expect(page.locator('.desk')).toHaveClass(/is-collapsed/)
  // 动画可能在中途被新的过渡取消，finished 会以 AbortError 拒绝；取消也代表等待结束。
  // 滚动渐隐挂在滚动时间线上，不会结束，只等时间线上的开合过渡。
  await nav.evaluate((root) =>
    Promise.all(
      root
        .getAnimations({ subtree: true })
        .filter((animation) => animation.timeline instanceof DocumentTimeline)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  )
  await expect.poll(async () => new Set((await geometry()).icons.map((icon) => Math.round(icon.x))).size).toBe(1)
  const collapsed = await geometry()
  expect(collapsed.icons).toHaveLength(4)
  for (const icon of collapsed.icons) expect(Math.abs(icon.x - collapsed.channelX!)).toBeLessThan(1)
  expect(collapsed.icons[1]?.top).toBeGreaterThan(collapsed.icons[0]?.top ?? 0)
  expect(collapsed.icons[2]?.top).toBeGreaterThan(collapsed.icons[1]?.top ?? 0)
  expect(collapsed.icons[3]?.top).toBeGreaterThan(collapsed.icons[2]?.top ?? 0)

  await nav.getByRole('combobox', { name: '语言' }).click()
  const languageOption = page.getByRole('option', { name: 'English' })
  await languageOption.hover()
  await expect(nav).toHaveAttribute('data-preview-open', '')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('option', { name: 'English' })).toHaveCount(0)
  // 菜单关闭后焦点回到触发器，收起侧栏仍保持键盘焦点可见；再按一次 Escape 才退出临时展开。
  await page.keyboard.press('Escape')
  await page.mouse.move(700, 500)
  await expect(nav).not.toHaveAttribute('data-preview-open', '')
})

test('侧栏用磨砂玻璃，稿单、正文栏与预览共用整窗画布', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-doc')).toBeVisible()
  await expect(page.locator('.pane-list')).toBeVisible()
  await expect(page.locator('.pane-preview')).toBeVisible()
  await settleLaunch(page)

  const layers = await page.evaluate(() => {
    const painted = (el: Element | null) => {
      let node = el
      while (node instanceof HTMLElement) {
        const bg = getComputedStyle(node).backgroundColor
        const parts = bg.match(/[\d.]+/g)?.map(Number) ?? []
        const alpha = parts.length === 4 ? parts[3] : 1
        if (alpha > 0.04) return bg
        node = node.parentElement
      }
      return 'transparent'
    }
    const panes = document.querySelector('.panes')!
    const desk = document.querySelector('.desk') as HTMLElement
    const doc = document.querySelector('.pane-doc')!
    const column = document.querySelector('.ship-column')!
    const head = document.querySelector('.ship-head')!
    const preview = document.querySelector('.pane-preview')!
    const grip = document.querySelector('.preview-grip')!
    const docBox = doc.getBoundingClientRect()
    const columnBox = column.getBoundingClientRect()
    const headBox = head.getBoundingClientRect()
    const previewBox = preview.getBoundingClientRect()
    const gripBox = grip.getBoundingClientRect()
    const title = document.querySelector('.ship-title')
    const titleBox = title?.getBoundingClientRect()
    const titleHit = titleBox ? document.elementFromPoint(titleBox.left + 12, titleBox.top + titleBox.height / 2) : null
    const deskStyle = getComputedStyle(desk)
    const washStyle = getComputedStyle(desk, '::before')
    const row = document.querySelector('.pick-list > li:not(.pick-create)')
    const currentRow = document.querySelector('.pick-list > li:has(a[aria-current="page"])')
    const currentLink = currentRow?.querySelector('a')
    const badge = document.querySelector('.status-badge')
    return {
      canvasBg: deskStyle.backgroundColor,
      rowBorder: row ? getComputedStyle(row).boxShadow : '',
      rowBg: row ? getComputedStyle(row).backgroundColor : '',
      currentBorder: currentRow ? getComputedStyle(currentRow).boxShadow : '',
      currentLinkBg: currentLink ? getComputedStyle(currentLink).backgroundColor : '',
      statusDot: badge ? getComputedStyle(badge, '::before').content : '',
      canvasWash: deskStyle.backgroundImage,
      washImage: washStyle.backgroundImage,
      washWidth: parseFloat(washStyle.width),
      washTop: washStyle.top,
      docLeft: docBox.left,
      headPainted: painted(head),
      docPainted: painted(doc),
      previewPainted: painted(preview),
      listPainted: painted(document.querySelector('.pane-list')),
      headBg: getComputedStyle(head).backgroundColor,
      ground: getComputedStyle(panes, '::before').content,
      docColor: getComputedStyle(doc).backgroundColor,
      previewBg: getComputedStyle(preview).backgroundColor,
      gripBg: getComputedStyle(grip).backgroundColor,
      span: columnBox.width + gripBox.width + previewBox.width,
      seam: Math.abs(gripBox.left - columnBox.right) < 1 && Math.abs(previewBox.left - gripBox.right) < 1,
      headSpan: Math.abs(headBox.left - columnBox.left) <= 1 && Math.abs(headBox.right - previewBox.right) <= 1,
      headAbove: Math.abs(headBox.bottom - columnBox.top) <= 1 && Math.abs(headBox.bottom - previewBox.top) <= 1,
      folded: document.querySelector('.ship-head')?.classList.contains('is-folded') ?? false,
      titleHit: title instanceof Node && titleHit instanceof Node && (title === titleHit || title.contains(titleHit)),
    }
  })

  // 整窗底色是干净的平面画布；晕染只铺在平台栏一列，并在稿单、正文栏之前收住。
  expect(layers.canvasWash).toBe('none')
  expect(layers.washImage.match(/radial-gradient/g) ?? []).toHaveLength(2)
  expect(layers.washTop).toBe('0px')
  expect(layers.washWidth).toBeLessThan(300)
  expect(layers.washWidth).toBeLessThan(layers.docLeft)
  expect(layers.docColor).toBe('rgba(0, 0, 0, 0)')
  expect(layers.previewBg).toBe('rgba(0, 0, 0, 0)')
  expect(layers.gripBg).toBe('rgba(0, 0, 0, 0)')
  expect(layers.docPainted).toBe(layers.canvasBg)
  expect(layers.previewPainted).toBe(layers.canvasBg)
  expect(layers.listPainted).toBe(layers.canvasBg)
  expect(layers.headPainted).toBe(layers.canvasBg)
  expect(layers.ground).toBe('none')
  // 页头直接落在同一张画布上，不再铺一条独立的表面色横带。
  expect(layers.headBg).toBe('rgba(0, 0, 0, 0)')
  expect(layers.seam).toBe(true)
  expect(layers.headSpan).toBe(true)
  expect(layers.headAbove).toBe(true)
  expect(layers.folded).toBe(false)
  expect(layers.titleHit).toBe(true)
  // 目录未选中条目保留可读的浅内线；状态只用阶段图标表示，不再加装饰圆点。
  expect(layers.rowBg).not.toBe('rgba(0, 0, 0, 0)')
  expect(layers.rowBorder).toContain('inset')
  expect(layers.rowBorder).not.toBe('none')
  expect(layers.currentBorder).toContain('inset')
  // 当前稿件用略强的灰色整体边框，不把内部标题行铺成选中底色。
  expect(layers.currentLinkBg).toBe('rgba(0, 0, 0, 0)')
  expect(layers.currentBorder).toContain('inset')
  expect(layers.statusDot).toBe('none')
  // 状态图标悬停后由全局气泡给出阶段名。
  await page.locator('.pane-list .status-badge').first().hover()
  await expect(page.getByRole('tooltip')).toHaveText('起草')

  await page.goto('/wechat-pic/notes', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '平台资料' }).click()
  await expect(page.locator('.pane-preview.pane-stage')).toBeVisible()
  const stage = await page.evaluate(() => {
    const painted = (el: Element | null) => {
      let node = el
      while (node instanceof HTMLElement) {
        const bg = getComputedStyle(node).backgroundColor
        const parts = bg.match(/[\d.]+/g)?.map(Number) ?? []
        const alpha = parts.length === 4 ? parts[3] : 1
        if (alpha > 0.04) return bg
        node = node.parentElement
      }
      return 'transparent'
    }
    return {
      ground: getComputedStyle(document.querySelector('.panes')!, '::before').content,
      doc: painted(document.querySelector('.pane-doc')),
      demo: painted(document.querySelector('.pane-preview.pane-stage')),
      canvas: painted(document.querySelector('.desk')),
    }
  })
  expect(stage.ground).toBe('none')
  expect(stage.doc).toBe(stage.canvas)
  expect(stage.demo).toBe(stage.canvas)
})

test('平台栏晕染在亮色和暗色下都只落在平台栏一列', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.desk')).toBeVisible()
    const wash = await page.locator('.desk').evaluate((element) => {
      const before = getComputedStyle(element, '::before')
      return {
        desk: getComputedStyle(element).backgroundImage,
        count: (before.backgroundImage.match(/radial-gradient/g) ?? []).length,
        width: parseFloat(before.width),
      }
    })
    expect(wash.desk, colorScheme).toBe('none')
    expect(wash.count, colorScheme).toBe(2)
    expect(wash.width, colorScheme).toBeLessThan(300)
  }

  // 超宽视口把工作区居中后，晕染仍向左渐隐带出，不在工作区起点形成硬切。
  await page.setViewportSize({ width: 2560, height: 1440 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.desk')).toBeVisible()
  const wide = await page.locator('.desk').evaluate((element) => {
    const desk = element.getBoundingClientRect()
    const sidebar = document.querySelector('.desk-sidebar')!.getBoundingClientRect()
    const before = getComputedStyle(element, '::before')
    return {
      viewport: window.innerWidth,
      deskWidth: desk.width,
      washLeft: desk.left + parseFloat(before.left),
      washRight: desk.left + parseFloat(before.left) + parseFloat(before.width),
      sidebarLeft: sidebar.left,
      sidebarRight: sidebar.right,
      mask: before.maskImage,
    }
  })
  expect(wide.deskWidth).toBe(wide.viewport)
  expect(wide.washLeft).toBeCloseTo(wide.sidebarLeft - 64, 0)
  expect(wide.washRight).toBeCloseTo(wide.sidebarRight + 64, 0)
  expect(wide.mask).toContain('rgba(0, 0, 0, 0) 0px')

  // 收起平台栏后，晕染宽度与右侧渐隐跟着窄栏收放，左侧外扩渐隐带不变。
  await page.locator('.desk-sidebar-toggle').click()
  await expect(page.locator('.desk')).toHaveClass(/is-collapsed/)
  await expect
    .poll(() => page.locator('.desk').evaluate((element) => parseFloat(getComputedStyle(element, '::before').width)))
    .toBeCloseTo(184, 0)
  const collapsed = await page.locator('.desk').evaluate((element) => {
    const desk = element.getBoundingClientRect()
    const sidebar = document.querySelector('.desk-sidebar')!.getBoundingClientRect()
    const before = getComputedStyle(element, '::before')
    return {
      washLeft: desk.left + parseFloat(before.left),
      washRight: desk.left + parseFloat(before.left) + parseFloat(before.width),
      sidebarLeft: sidebar.left,
      sidebarRight: sidebar.right,
    }
  })
  expect(collapsed.washLeft).toBeCloseTo(collapsed.sidebarLeft - 64, 0)
  expect(collapsed.washRight).toBeCloseTo(collapsed.sidebarRight + 64, 0)
})

test('长稿窗口化时轨道只显示全部章节刻度，悬浮显示内容，底栏靠右收紧', async ({ page }) => {
  const fixture = createStagedArticle('_studio-outline-rail-e2e')
  const numbers = Array.from({ length: 10 }, (_, index) => String(index + 1).padStart(2, '0'))
  const blocks = numbers.flatMap((no, index) => [
    { type: 'section', no, title: `第 ${index + 1} 节` },
    { type: 'paragraph', text: `第${index + 1}段正文。`.repeat(160) },
  ])
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify({
      id: fixture.id,
      title: '滚动轨道测试稿',
      status: 'draft',
      cover: { art: 'cover.png' },
      blocks,
    })}\n`,
  )
  try {
    await page.setViewportSize(THREE_PANE_VIEWPORT)
    await page.goto(`/wechat/articles/${fixture.id}`, { waitUntil: 'domcontentloaded' })
    await settleLaunch(page)
    await expect(page.locator('.ship-title')).toHaveValue('滚动轨道测试稿')
    const scroll = page.locator('.ship-scroll')
    await expect(scroll).toHaveClass(/scroll-fade-y/)
    const status = await page.locator('.ship-statusbar').evaluate((element) => {
      const bar = element.getBoundingClientRect()
      const text = element.querySelector('.manuscript-status')!.getBoundingClientRect()
      return { height: bar.height, rightGap: Math.round(bar.right - text.right) }
    })
    expect(status.height).toBeLessThanOrEqual(21)
    expect(status.rightGap).toBe(16)

    const rail = page.locator('.ship-outline-rail')
    const firstMark = rail.locator('.ship-outline-mark').first()
    const thumb = () => scroll.evaluate((element) => getComputedStyle(element, '::-webkit-scrollbar-thumb').backgroundColor)
    const hiddenThumb = 'rgba(0, 0, 0, 0)'
    await expect(rail).toHaveAttribute('data-visible', 'false')
    await expect(firstMark).toHaveCount(1)
    await expect(firstMark).toBeHidden()
    expect(await thumb()).toBe(hiddenThumb)
    // 仅悬停正文栏不唤出滚动条与刻度。
    await scroll.hover()
    await settleLayout(page)
    await expect(rail).toHaveAttribute('data-visible', 'false')
    expect(await thumb()).toBe(hiddenThumb)
    await scroll.evaluate((element) => { element.scrollTop = 360 })
    await expect(rail).toHaveAttribute('data-visible', 'true')
    await expect(firstMark).toBeVisible()
    await expect(scroll).toHaveAttribute('data-scrolling', 'true')
    await expect.poll(thumb).not.toBe(hiddenThumb)
    const labels = await rail.locator('.ship-outline-mark-label').evaluateAll((nodes) => nodes.map((node) => node.textContent ?? ''))
    for (const no of numbers) expect(labels.some((text) => text.startsWith(`${no} `))).toBe(true)
    const positions = await rail.locator('.ship-outline-mark').evaluateAll((nodes) =>
      nodes.map((node) => parseFloat((node as HTMLElement).style.getPropertyValue('--mark-y'))),
    )
    expect(positions.every((value, index) => Number.isFinite(value) && (index === 0 || value > positions[index - 1]!))).toBe(true)
    const railAlign = await page.evaluate(() => {
      const scrollBox = document.querySelector('.ship-scroll')!.getBoundingClientRect()
      const railBox = document.querySelector('.ship-outline-rail')!.getBoundingClientRect()
      const tickBox = document.querySelector('.ship-outline-mark-tick')!.getBoundingClientRect()
      return {
        scrollRight: scrollBox.right,
        railRight: railBox.right,
        tickRight: tickBox.right,
      }
    })
    // 刻度与 4 像素滚动条共用右缘轨道，不再挤在滚动条左侧。
    expect(Math.abs(railAlign.railRight - railAlign.scrollRight)).toBeLessThanOrEqual(1)
    expect(Math.abs(railAlign.tickRight - railAlign.scrollRight)).toBeLessThanOrEqual(1)

    const mark10 = rail.getByRole('button', { name: '跳到章节：10 第 10 节' })
    const label10 = mark10.locator('.ship-outline-mark-label')
    const tick10 = mark10.locator('.ship-outline-mark-tick')
    await expect(label10).toBeHidden()
    expect((await tick10.boundingBox())?.width ?? 0).toBeCloseTo(4, 0)
    await mark10.hover()
    await expect(label10).toBeVisible()
    await expect(label10).toHaveText('10 第 10 节')
    await expect.poll(async () => (await tick10.boundingBox())?.width ?? 0).toBeCloseTo(8, 0)
    const labelStyle = await label10.evaluate((el) => {
      const style = getComputedStyle(el)
      return {
        background: style.backgroundColor,
        color: style.color,
        shadow: style.boxShadow,
        radius: style.borderRadius,
        padding: style.padding,
      }
    })
    // 悬浮标签沿用全局 tooltip 的墨色实底与表面文字，单层无描边阴影，避免与正文混读。
    expect(labelStyle.background).not.toBe('rgba(0, 0, 0, 0)')
    expect(labelStyle.color).not.toBe('rgba(0, 0, 0, 0)')
    expect(labelStyle.background).not.toBe(labelStyle.color)
    expect(labelStyle.shadow).toBe('none')
    expect(labelStyle.radius).not.toBe('0px')
    expect(labelStyle.padding).not.toBe('0px')
    await mark10.click()
    await expect.poll(async () => scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(600)
    const activeOutline = page.getByRole('list', { name: '目录' }).locator('.is-current')
    await expect(activeOutline).toContainText('10')
    const outlineSelection = await activeOutline.evaluate((el) => {
      const no = el.querySelector('.pick-outline-no')!
      const title = el.querySelector('.pick-outline-title')!
      return {
        background: getComputedStyle(el).backgroundColor,
        noColor: getComputedStyle(no).color,
        titleColor: getComputedStyle(title).color,
        titleWeight: getComputedStyle(title).fontWeight,
      }
    })
    // 当前节整行用浅强调底色和强调色文字，章节号继承同一强调色。
    expect(outlineSelection.background).not.toBe('rgba(0, 0, 0, 0)')
    expect(outlineSelection.noColor).toBe(outlineSelection.titleColor)
    expect(outlineSelection.titleWeight).toBe('600')

    await page.mouse.move(20, 20)
    await expect(scroll).not.toHaveAttribute('data-scrolling', 'true', { timeout: 2500 })
    await expect.poll(thumb).toBe(hiddenThumb)
    await expect(firstMark).toBeHidden({ timeout: 2500 })
    // 停手后再次只悬停，滚动条与刻度仍保持收起。
    await scroll.hover()
    await settleLayout(page)
    await expect(rail).toHaveAttribute('data-visible', 'false')
    expect(await thumb()).toBe(hiddenThumb)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('平台渠道轨保持悬浮轮廓，稿单和平台资料共用画布', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-list-scroll')).toBeVisible()
  await expect(page.locator('.desk-sidebar')).toBeVisible()

  const layers = await page.evaluate(() => {
    const sidebar = document.querySelector<HTMLElement>('.desk-sidebar')!
    const list = document.querySelector<HTMLElement>('.pane-list')!
    const scroll = document.querySelector('.pane-list-scroll')!
    const spine = document.querySelector('.channel-spine')!
    const rect = (element: HTMLElement) => {
      const box = element.getBoundingClientRect()
      return { left: box.left, right: box.right }
    }
    const sidebarStyle = getComputedStyle(sidebar)
    const sidebarGlass = getComputedStyle(sidebar, '::before')
    const listStyle = getComputedStyle(list)
    return {
      sidebar: rect(sidebar),
      list: rect(list),
      sidebarBg: sidebarGlass.backgroundColor,
      sidebarBackdrop: sidebarGlass.backdropFilter,
      sidebarShadow: sidebarStyle.boxShadow,
      sidebarRadius: sidebarStyle.borderRadius,
      listBg: listStyle.backgroundColor,
      listBorder: listStyle.borderRightWidth,
      scrollBg: getComputedStyle(scroll).backgroundColor,
      spineBg: getComputedStyle(spine).backgroundColor,
    }
  })

  expect(layers.sidebarBg).not.toBe('rgba(0, 0, 0, 0)')
  expect(layers.sidebarBackdrop).toContain('blur(')
  expect(layers.sidebarShadow).not.toBe('none')
  expect(layers.sidebarRadius).not.toBe('0px')
  expect(layers.listBg).toBe('rgba(0, 0, 0, 0)')
  expect(layers.listBorder).toBe('0px')
  expect(layers.scrollBg).toBe('rgba(0, 0, 0, 0)')
  expect(layers.spineBg).toBe('rgba(0, 0, 0, 0)')
  expect(layers.list.left).toBeGreaterThan(layers.sidebar.right)
})

test('侧栏顶栏与底栏固定夹住滚动列表，上下边缘模糊带随可滚方向显隐', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const nav = page.getByRole('navigation', { name: '导航' })
  const scroller = nav.locator('.desk-sidebar-scroll')
  await expect(scroller).toBeVisible()
  const metrics = await scroller.evaluate((element) => {
    element.scrollTop = 48
    const style = getComputedStyle(element)
    return {
      scrollbarWidth: style.scrollbarWidth,
      rowGap: style.rowGap,
      scrollPaddingTop: style.scrollPaddingTop,
      scrollPaddingBottom: style.scrollPaddingBottom,
      overflows: element.scrollHeight > element.clientHeight + 1,
      gutter: (element as HTMLElement).offsetWidth - element.clientWidth,
      scrolled: element.scrollTop > 0,
      mask: style.maskImage,
      hasFadeClass: element.classList.contains('scroll-fade-y'),
    }
  })
  expect(metrics.scrollbarWidth).toBe('none')
  expect(metrics.rowGap).toBe('18px')
  expect(metrics.scrollPaddingTop).toBe('16px')
  expect(metrics.scrollPaddingBottom).toBe('16px')
  expect(metrics.overflows).toBe(true)
  expect(metrics.gutter).toBe(0)
  expect(metrics.scrolled).toBe(true)
  // 侧栏不挂列表遮罩：模糊只交给列表上下边缘两条固定高度的渐进带。
  expect(metrics.mask).toBe('none')
  expect(metrics.hasFadeClass).toBe(false)

  const layout = () =>
    nav.evaluate((root) => {
      const scroll = root.querySelector<HTMLElement>('.desk-sidebar-scroll')
      const list = root.querySelector<HTMLElement>('.desk-sidebar-list')
      const dock = root.querySelector<HTMLElement>('.desk-side-dock')
      const group = root.querySelector<HTMLElement>('.ai-nav-group')
      const footer = root.querySelector<HTMLElement>('.desk-side-footer')
      const first = footer?.querySelector<HTMLElement>('.desk-side-chip')
      const top = root.querySelector<HTMLElement>('.desk-sidebar-edge--top')
      const bottom = root.querySelector<HTMLElement>('.desk-sidebar-edge--bottom')
      if (!scroll || !list || !dock || !group || !footer || !first || !top || !bottom) return null
      const sidebarGlass = getComputedStyle(root, '::before')
      const dockStyle = getComputedStyle(dock)
      const topStyle = getComputedStyle(top)
      const bottomStyle = getComputedStyle(bottom)
      const rootBox = root.getBoundingClientRect()
      const sbox = scroll.getBoundingClientRect()
      const lbox = list.getBoundingClientRect()
      const dbox = dock.getBoundingClientRect()
      const gbox = group.getBoundingClientRect()
      const tbox = top.getBoundingClientRect()
      const bbox = bottom.getBoundingClientRect()
      return {
        sidebar: { left: rootBox.left, right: rootBox.right, bottom: rootBox.bottom },
        scroller: { top: sbox.top, bottom: sbox.bottom, height: sbox.height },
        list: { top: lbox.top, bottom: lbox.bottom, left: lbox.left, right: lbox.right, width: lbox.width },
        dock: {
          left: dbox.left,
          right: dbox.right,
          top: dbox.top,
          bottom: dbox.bottom,
          bg: dockStyle.backgroundColor,
          backdrop: dockStyle.backdropFilter,
        },
        sidebarGlassBg: sidebarGlass.backgroundColor,
        sidebarGlassBackdrop: sidebarGlass.backdropFilter,
        edgeTopShown: list.hasAttribute('data-edge-top'),
        edgeBottomShown: list.hasAttribute('data-edge-bottom'),
        edgeTop: {
          height: topStyle.height,
          opacity: topStyle.opacity,
          backdrop: topStyle.backdropFilter,
          mask: topStyle.maskImage,
          top: tbox.top,
          bottom: tbox.bottom,
        },
        edgeBottom: {
          height: bottomStyle.height,
          opacity: bottomStyle.opacity,
          backdrop: bottomStyle.backdropFilter,
          mask: bottomStyle.maskImage,
          top: bbox.top,
          bottom: bbox.bottom,
        },
        scrollHeight: scroll.scrollHeight,
        clientHeight: scroll.clientHeight,
        groupTop: gbox.top,
        groupInScroller: scroll.contains(group),
        dockInScroller: scroll.contains(dock),
        footerBorderTop: getComputedStyle(footer).borderTopWidth,
        groupBorderTop: getComputedStyle(group).borderTopWidth,
        fromGroup: first.getBoundingClientRect().top - gbox.bottom,
      }
    })

  const waitEdges = async (topOpacity: string, bottomOpacity: string, topShown: boolean, bottomShown: boolean) => {
    await expect.poll(async () => {
      const current = await layout()
      return current
        ? `${current.edgeTop.opacity}/${current.edgeBottom.opacity}/${current.edgeTopShown}/${current.edgeBottomShown}`
        : null
    }).toBe(`${topOpacity}/${bottomOpacity}/${topShown}/${bottomShown}`)
  }

  await scroller.evaluate((element) => {
    element.scrollTop = 0
  })
  await waitEdges('0', '1', false, true)
  const atTop = await layout()
  expect(atTop).not.toBeNull()
  // 顶栏、列表、底栏三段不重叠：列表夹在固定顶栏和固定底栏之间，底栏不再覆盖列表、也没有独立玻璃材质。
  expect(atTop!.list.top).toBeCloseTo(atTop!.scroller.top, 0)
  expect(atTop!.list.bottom).toBeCloseTo(atTop!.scroller.bottom, 0)
  expect(atTop!.dock.top).toBeCloseTo(atTop!.list.bottom, 0)
  expect(atTop!.sidebar.bottom - atTop!.dock.bottom).toBeCloseTo(10, 0)
  expect(atTop!.dock.left).toBeCloseTo(atTop!.list.left, 0)
  expect(atTop!.dock.right).toBeCloseTo(atTop!.list.right, 0)
  expect(atTop!.dock.bg).toBe('rgba(0, 0, 0, 0)')
  expect(atTop!.dock.backdrop).toBe('none')
  expect(atTop!.dockInScroller).toBe(false)
  expect(atTop!.groupInScroller).toBe(false)
  expect(atTop!.groupTop - atTop!.dock.top).toBeCloseTo(8, 0)
  expect(atTop!.groupBorderTop).toBe('0px')
  expect(atTop!.footerBorderTop).toBe('0px')
  expect(atTop!.fromGroup).toBeGreaterThan(6)
  expect(atTop!.fromGroup).toBeLessThan(10)
  // 侧栏底层玻璃铺满整栏，模糊带挂在其上采样滚动内容。
  expect(atTop!.sidebarGlassBg).not.toBe('rgba(0, 0, 0, 0)')
  expect(atTop!.sidebarGlassBackdrop).toContain('blur(')
  // 上下模糊带固定 16px、贴在列表两端，模糊向列表内侧渐弱；在顶部只显示下侧带。
  expect(atTop!.edgeTop.height).toBe('16px')
  expect(atTop!.edgeBottom.height).toBe('16px')
  expect(atTop!.edgeTop.backdrop).toContain('blur(')
  expect(atTop!.edgeBottom.backdrop).toContain('blur(')
  expect(atTop!.edgeTop.mask).not.toBe('none')
  expect(atTop!.edgeBottom.mask).not.toBe('none')
  expect(atTop!.edgeTop.top).toBeCloseTo(atTop!.list.top, 0)
  expect(atTop!.edgeTop.bottom).toBeCloseTo(atTop!.list.top + 16, 0)
  expect(atTop!.edgeBottom.bottom).toBeCloseTo(atTop!.list.bottom, 0)
  expect(atTop!.edgeBottom.top).toBeCloseTo(atTop!.list.bottom - 16, 0)
  expect(atTop!.edgeTopShown).toBe(false)
  expect(atTop!.edgeBottomShown).toBe(true)

  await scroller.evaluate((element) => {
    element.scrollTop = 40
  })
  await waitEdges('1', '1', true, true)
  const mid = await layout()
  expect(mid!.edgeTopShown).toBe(true)
  expect(mid!.edgeBottomShown).toBe(true)
  expect(mid!.groupTop).toBe(atTop!.groupTop)
  expect(mid!.dock.top).toBe(atTop!.dock.top)

  await scroller.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await waitEdges('1', '0', true, false)
  const settled = await layout()
  expect(settled!.edgeTopShown).toBe(true)
  expect(settled!.edgeBottomShown).toBe(false)
  expect(settled!.groupTop).toBe(atTop!.groupTop)
  expect(settled!.dock.top).toBe(atTop!.dock.top)
  const lastRow = await scroller.evaluate((element) => {
    const rows = [...element.querySelectorAll<HTMLElement>('.desk-sidebar-link')]
    const last = rows[rows.length - 1]!.getBoundingClientRect()
    const dock = document.querySelector<HTMLElement>('.desk-side-dock')!.getBoundingClientRect()
    return { lastBottom: last.bottom, dockTop: dock.top }
  })
  // 滚窗上下各留 2 像素给行内外描线，滚到底不裁线；再加底栏 8 像素上间距，最后一行与能力组相隔 10 像素。
  expect(lastRow.dockTop - lastRow.lastBottom).toBeCloseTo(2, 0)
  expect(settled!.groupTop - lastRow.lastBottom).toBeCloseTo(10, 0)

  await page.setViewportSize({ width: 1280, height: 1600 })
  await expect.poll(async () => {
    const current = await layout()
    if (!current) return null
    return {
      fits: current.scrollHeight <= current.clientHeight + 1,
      top: current.edgeTopShown,
      bottom: current.edgeBottomShown,
      opacities: `${current.edgeTop.opacity}/${current.edgeBottom.opacity}`,
    }
  }).toEqual({ fits: true, top: false, bottom: false, opacities: '0/0' })
  const gutters = await nav.evaluate((root) => {
    const box = (element: Element) => {
      if (!(element instanceof HTMLElement)) return 0
      const style = getComputedStyle(element)
      const x = element.offsetWidth - element.clientWidth - (parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth))
      const y = element.offsetHeight - element.clientHeight - (parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth))
      return Math.max(x, y)
    }
    return [root, ...root.querySelectorAll('*')].flatMap((element) => {
      const gap = box(element)
      return gap > 1 ? [`${element instanceof HTMLElement ? element.className : element.tagName}:${gap}`] : []
    })
  })
  expect(gutters).toEqual([])
  const mainScroll = await page.locator('.desk-main .overflow-auto').first().evaluate((element) => ({
    standard: getComputedStyle(element).scrollbarWidth,
    custom: getComputedStyle(element, '::-webkit-scrollbar').width,
  }))
  expect(mainScroll).toEqual({ standard: 'auto', custom: '4px' })
})

test('侧栏收起为窄栏后上下模糊带仍是同样的固定带', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const nav = page.getByRole('navigation', { name: '导航' })
  const scroller = nav.locator('.desk-sidebar-scroll')
  await expect(scroller).toBeVisible()
  const band = () =>
    nav.evaluate((root) => {
      const scroll = root.querySelector<HTMLElement>('.desk-sidebar-scroll')
      const list = root.querySelector<HTMLElement>('.desk-sidebar-list')
      const dock = root.querySelector<HTMLElement>('.desk-side-dock')
      const top = root.querySelector<HTMLElement>('.desk-sidebar-edge--top')
      const bottom = root.querySelector<HTMLElement>('.desk-sidebar-edge--bottom')
      if (!scroll || !list || !dock || !top || !bottom) return null
      const listBox = list.getBoundingClientRect()
      const dockBox = dock.getBoundingClientRect()
      const topBox = top.getBoundingClientRect()
      const bottomBox = bottom.getBoundingClientRect()
      const topStyle = getComputedStyle(top)
      const bottomStyle = getComputedStyle(bottom)
      return {
        list: { top: listBox.top, bottom: listBox.bottom, width: listBox.width },
        dockTop: dockBox.top,
        dockInScroller: scroll.contains(dock),
        topHeight: topStyle.height,
        bottomHeight: bottomStyle.height,
        topOpacity: topStyle.opacity,
        bottomOpacity: bottomStyle.opacity,
        topBackdrop: topStyle.backdropFilter,
        bottomBackdrop: bottomStyle.backdropFilter,
        topShown: list.hasAttribute('data-edge-top'),
        bottomShown: list.hasAttribute('data-edge-bottom'),
        topTop: topBox.top,
        topBottom: topBox.bottom,
        bottomTop: bottomBox.top,
        bottomBottom: bottomBox.bottom,
      }
    })

  const expanded = await band()
  expect(expanded!.topHeight).toBe('16px')
  expect(expanded!.bottomHeight).toBe('16px')
  await page.locator('.desk-sidebar-toggle').click()
  await expect(nav).toHaveAttribute('data-rail-collapsed', '')
  await expect.poll(async () => (await band())?.list.width ?? 999).toBeLessThan(60)
  await scroller.evaluate((element) => {
    element.scrollTop = 120
  })
  await expect.poll(async () => {
    const current = await band()
    return current ? `${current.topOpacity}/${current.bottomOpacity}` : null
  }).toBe('1/1')
  const rail = await band()
  expect(rail!.width).toBeUndefined()
  expect(rail!.list.width).toBeLessThan(60)
  expect(rail!.topHeight).toBe(expanded!.topHeight)
  expect(rail!.bottomHeight).toBe(expanded!.bottomHeight)
  expect(rail!.topBackdrop).toContain('blur(')
  expect(rail!.bottomBackdrop).toContain('blur(')
  expect(rail!.topShown).toBe(true)
  expect(rail!.bottomShown).toBe(true)
  expect(rail!.topTop).toBeCloseTo(rail!.list.top, 0)
  expect(rail!.topBottom).toBeCloseTo(rail!.list.top + 16, 0)
  expect(rail!.bottomBottom).toBeCloseTo(rail!.list.bottom, 0)
  expect(rail!.bottomTop).toBeCloseTo(rail!.list.bottom - 16, 0)
  expect(rail!.dockTop).toBeCloseTo(rail!.list.bottom, 0)
  expect(rail!.dockInScroller).toBe(false)
})

test('平台栏悬停高光跟随光标，按下保留选中底，收起时底栏与列表连续让位', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.addInitScript(() => {
    const takeDockAnimation = (dock: HTMLElement, root: HTMLElement, stale?: Animation) =>
      new Promise<Animation | undefined>((resolve) => {
        const find = () => dock.getAnimations().find((animation) => animation !== stale)
        const found = find()
        if (found) {
          found.pause()
          resolve(found)
          return
        }
        let done = false
        let raf = 0
        let timer = 0
        const finish = (animation?: Animation) => {
          if (done) return
          done = true
          observer.disconnect()
          clearTimeout(timer)
          cancelAnimationFrame(raf)
          animation?.pause()
          resolve(animation)
        }
        const check = () => {
          const animation = find()
          if (animation) finish(animation)
          else raf = requestAnimationFrame(check)
        }
        // 监听属性变化拿到提交后的同步时机，再补一帧兜底；都不依赖固定定时器。
        const observer = new MutationObserver(check)
        observer.observe(root, { attributes: true, attributeFilter: ['data-rail-collapsed'] })
        timer = window.setTimeout(() => finish(find()), 1500)
        raf = requestAnimationFrame(check)
      })
    ;(window as Window & { takeDockAnimation?: typeof takeDockAnimation }).takeDockAnimation = takeDockAnimation
  })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await settleLaunch(page)
  const nav = page.getByRole('navigation', { name: '导航' })
  const row = nav.locator('.desk-sidebar-scroll .desk-sidebar-link:not([aria-current="page"]):visible').first()
  await expect(row).toBeVisible()
  const box = (await row.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.35)
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.65)
  await expect.poll(async () => row.evaluate((el) => {
    const style = getComputedStyle(el)
    return {
      mx: el.style.getPropertyValue('--mx'),
      my: el.style.getPropertyValue('--my'),
      opacity: getComputedStyle(el, '::before').opacity,
      translate: style.translate,
    }
  })).toMatchObject({ opacity: '1', translate: '0px -1px' })
  const lit = await row.evaluate((el) => ({
    mx: Number.parseFloat(el.style.getPropertyValue('--mx')),
    my: Number.parseFloat(el.style.getPropertyValue('--my')),
    shadow: getComputedStyle(el).boxShadow,
  }))
  expect(lit.mx).toBeGreaterThan(60)
  expect(lit.my).toBeGreaterThan(50)
  expect(lit.shadow).not.toBe('none')

  const current = nav.locator('.desk-sidebar-scroll .desk-sidebar-link[aria-current="page"]:visible').first()
  const currentBox = (await current.boundingBox())!
  await page.mouse.move(currentBox.x + currentBox.width / 2, currentBox.y + currentBox.height / 2)
  await page.mouse.down()
  const pressed = await current.evaluate((el) => {
    const style = getComputedStyle(el)
    return { bg: style.backgroundColor, image: style.backgroundImage }
  })
  await page.mouse.up()
  expect(pressed.bg).toBe('rgba(0, 0, 0, 0)')
  expect(pressed.image).toContain('linear-gradient')

  await page.mouse.move(4, 4)
  const motion = await page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>('.desk-sidebar')!
    const dock = document.querySelector<HTMLElement>('.desk-side-dock')!
    const list = document.querySelector<HTMLElement>('.desk-sidebar-list')!
    const scroller = document.querySelector<HTMLElement>('.desk-sidebar-scroll')!
    const icon = scroller.querySelector<HTMLElement>('.desk-rail-slot')!
    const divider = dock.querySelector<HTMLElement>('.desk-side-tools__divider')!
    const read = () => ({
      time: performance.now(),
      dock: dock.getBoundingClientRect().height,
      list: list.getBoundingClientRect().height,
      iconLeft: icon.getBoundingClientRect().left,
    })
    const before = read()
    document.querySelector<HTMLElement>('.desk-sidebar-toggle')!.click()
    const takeDockAnimation = (window as unknown as {
      takeDockAnimation: (dock: HTMLElement, root: HTMLElement, stale?: Animation) => Promise<Animation | undefined>
    }).takeDockAnimation
    const dockAnimation = await takeDockAnimation(dock, root)
    const running = { dock: dockAnimation ? 1 : 0, divider: divider.getAnimations().length }
    // 用动画时钟逐档取样，不依赖宿主机帧率：慢机器上固定等到 320ms 也可能读在动画推进前。
    const frames = [read()]
    if (dockAnimation) {
      for (const time of [80, 160, 240]) {
        dockAnimation.currentTime = time
        frames.push(read())
      }
      dockAnimation.play()
      await dockAnimation.finished.catch(() => undefined)
    }
    return { collapsed: root.hasAttribute('data-rail-collapsed'), before, after: read(), frames, running }
  })
  expect(motion.collapsed).toBe(true)
  expect(motion.running.dock).toBeGreaterThan(0)
  expect(motion.running.divider).toBeGreaterThan(0)
  expect(motion.after.dock).toBeGreaterThan(motion.before.dock + 1)
  expect(motion.after.list).toBeLessThan(motion.before.list - 1)
  expect(Math.abs(motion.after.iconLeft - motion.before.iconLeft)).toBeLessThan(0.5)
  const dockSeries = motion.frames.map((frame) => frame.dock)
  const listSeries = motion.frames.map((frame) => frame.list)
  for (let i = 1; i < dockSeries.length; i += 1) expect(dockSeries[i]!).toBeGreaterThanOrEqual(dockSeries[i - 1]! - 0.5)
  for (let i = 1; i < listSeries.length; i += 1) expect(listSeries[i]!).toBeLessThanOrEqual(listSeries[i - 1]! + 0.5)
  expect(dockSeries.some((height) => height > motion.before.dock + 0.5 && height < motion.after.dock - 0.5)).toBe(true)
  expect(listSeries.some((height) => height < motion.before.list - 0.5 && height > motion.after.list + 0.5)).toBe(true)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  const reduced = await page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>('.desk-sidebar')!
    const dock = document.querySelector<HTMLElement>('.desk-side-dock')!
    document.querySelector<HTMLElement>('.desk-sidebar-toggle')!.click()
    await new Promise(requestAnimationFrame)
    return { collapsed: root.hasAttribute('data-rail-collapsed'), animations: dock.getAnimations().length }
  })
  expect(reduced).toEqual({ collapsed: false, animations: 0 })

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  // 媒体查询切换要等浏览器真正生效后再点，否则慢机器上第一次点击仍落成“减弱动态”的瞬时收起。
  await expect.poll(() => page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false)
  await page.evaluate(() => new Promise(requestAnimationFrame))
  const reversal = await page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>('.desk-sidebar')!
    const dock = document.querySelector<HTMLElement>('.desk-side-dock')!
    const toggle = document.querySelector<HTMLElement>('.desk-sidebar-toggle')!
    const height = () => dock.getBoundingClientRect().height
    const takeDockAnimation = (window as unknown as {
      takeDockAnimation: (dock: HTMLElement, root: HTMLElement, stale?: Animation) => Promise<Animation | undefined>
    }).takeDockAnimation
    // 用动画时钟停在 80ms 取中途高度，不依赖宿主机的首帧时机：慢机器上定时器会在动画推进前触发。
    toggle.click()
    const collapse = await takeDockAnimation(dock, root)
    if (collapse) collapse.currentTime = 80
    await new Promise(requestAnimationFrame)
    const mid = height()
    toggle.click()
    const reverse = await takeDockAnimation(dock, root, collapse)
    if (reverse) reverse.currentTime = 0
    await new Promise(requestAnimationFrame)
    const next = height()
    if (reverse) {
      reverse.play()
      await reverse.finished.catch(() => undefined)
    } else {
      await new Promise((resolve) => setTimeout(resolve, 320))
    }
    return { mid, next, expanded: !root.hasAttribute('data-rail-collapsed'), settled: height() }
  })
  // 过渡中反向展开时，从当前视觉高度继续走，不跳回收起端再重来。
  expect(reversal.expanded).toBe(true)
  expect(reversal.next).toBeLessThanOrEqual(reversal.mid + 1)
  expect(reversal.next).toBeGreaterThan(reversal.settled + 1)
})

test('左栏顶行固定无横线，列表随滚动在顶底两端渐隐', async ({ page }) => {
  const probe = () =>
    page.evaluate(() => {
      const s = document.querySelector('.pane-list-scroll') as HTMLElement
      const sp = document.querySelector('.channel-spine') as HTMLElement
      const style = getComputedStyle(s)
      const spineStyle = getComputedStyle(sp)
      return {
        borderBottom: spineStyle.borderBottomWidth,
        spineTop: Math.round(sp.getBoundingClientRect().top),
        beforeImage: getComputedStyle(s, '::before').backgroundImage,
        afterImage: getComputedStyle(s, '::after').backgroundImage,
        fadeStart: parseFloat(style.getPropertyValue('--fade-start')) || 0,
        fadeEnd: parseFloat(style.getPropertyValue('--fade-end')) || 0,
        overflows: s.scrollHeight > s.clientHeight + 1,
        gap: Math.round(
          (s.querySelector('.seg')?.getBoundingClientRect().top ?? 0) - sp.getBoundingClientRect().bottom,
        ),
      }
    })

  await page.setViewportSize({ width: 1716, height: 900 })
  await page.goto('/sspai/articles', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-list-scroll .pick-list')).toBeVisible()
  expect(await probe()).toMatchObject({
    borderBottom: '0px',
    beforeImage: 'none',
    afterImage: 'none',
    overflows: false,
    fadeStart: 0,
    fadeEnd: 0,
  })

  // 窗口要矮到让目录和列表真正溢出，并给中间滚动位置留出空间；320 像素高度时只剩几像素可滚。
  await page.setViewportSize({ width: 1716, height: 200 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-list-scroll .pick-outline-list')).toBeVisible()
  const scroller = page.locator('.pane-list-scroll')
  const spine = page.locator('.channel-spine')

  // 打开稿件会把当前项带进视野；先回到顶部，固定顶行与渐隐的断言才不受稿件数量影响。
  await scroller.evaluate((el) => {
    el.scrollTop = 0
  })
  await expect.poll(async () => (await probe()).fadeStart).toBe(0)
  const top = await probe()
  expect(top.borderBottom).toBe('0px')
  expect(top.beforeImage).toBe('none')
  expect(top.afterImage).toBe('none')
  expect(top.overflows).toBe(true)
  expect(top.fadeStart).toBe(0)
  expect(top.fadeEnd).toBeGreaterThan(24)
  expect(top.gap).toBeGreaterThan(4)
  expect(top.gap).toBeLessThan(16)

  await scroller.evaluate((el) => {
    el.scrollTop = 56
  })
  await expect.poll(async () => {
    const state = await probe()
    return {
      spineTop: state.spineTop,
      topActive: state.fadeStart > 24,
      bottomActive: state.fadeEnd > 24,
    }
  }).toEqual({
    spineTop: top.spineTop,
    topActive: true,
    bottomActive: true,
  })

  await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await expect.poll(async () => (await probe()).fadeEnd).toBe(0)
  expect((await probe()).fadeStart).toBeGreaterThan(24)
  expect(Math.round((await spine.boundingBox())!.y)).toBe(top.spineTop)

  await page.getByRole('button', { name: '平台资料' }).click()
  const kit = page.locator('.channel-kit-scroll')
  await expect(kit).toBeVisible()
  const kitFade = () =>
    kit.evaluate((el) => {
      const style = getComputedStyle(el)
      return {
        room: el.scrollHeight - el.clientHeight,
        sentinel: parseFloat(getComputedStyle(el, '::before').blockSize) || 0,
        fadeStart: parseFloat(style.getPropertyValue('--fade-start')) || 0,
        fadeEnd: parseFloat(style.getPropertyValue('--fade-end')) || 0,
      }
    })
  await kit.evaluate((el) => {
    el.scrollTop = 0
  })
  await expect.poll(async () => (await kitFade()).fadeStart).toBe(0)
  const kitTop = await kitFade()
  if (kitTop.room > 0) {
    await expect.poll(async () => (await kitFade()).fadeEnd).toBeGreaterThan(0)
    await kit.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await expect.poll(async () => (await kitFade()).fadeEnd).toBe(0)
    expect((await kitFade()).fadeStart).toBeGreaterThan(0)
  } else {
    expect(kitTop.fadeEnd).toBe(0)
  }
  await page.keyboard.press('Escape')
  await expect(scroller).toBeVisible()

  await page.setViewportSize({ width: 1716, height: 1400 })
  await scroller.evaluate((el) => { el.scrollTop = 0 })
  await expect.poll(async () => {
    const state = await probe()
    return { overflows: state.overflows, fadeStart: state.fadeStart, fadeEnd: state.fadeEnd }
  }).toEqual({ overflows: false, fadeStart: 0, fadeEnd: 0 })
})

test('窄到两栏放不下时列表是抽屉，预览默认关闭、点开为浮层', async ({ page }) => {
  await page.setViewportSize({ width: 980, height: 800 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.status-picker')).toBeVisible()
  await expect(page.locator('.pane-doc')).toBeVisible()
  await expect(page.locator('.pane-list')).toBeHidden()
  await expect(page.locator('.pane-preview')).toBeHidden()
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.locator('.pane-preview')).toBeVisible()
  const overlay = await page.locator('.pane-preview').evaluate((el) => {
    const preview = getComputedStyle(el)
    const doc = getComputedStyle(document.querySelector('.pane-doc')!)
    const canvas = getComputedStyle(document.querySelector('.desk') as HTMLElement)
    const ground = getComputedStyle(document.querySelector('.panes')!, '::before')
    return {
      position: preview.position,
      background: preview.backgroundColor,
      canvas: canvas.backgroundColor,
      doc: doc.backgroundColor,
      ground: ground.content,
    }
  })
  expect(overlay.position).toBe('absolute')
  // 窄屏预览浮层仍与整窗共用同一基色；中栏保持透明，继续透出画布。
  expect(overlay.background).toBe(overlay.canvas)
  expect(overlay.doc).toBe('rgba(0, 0, 0, 0)')
  expect(overlay.ground).toBe('none')
  const headerProbe = () =>
    page.evaluate(() => {
      const head = document.querySelector('.ship-head')
      const more = head?.querySelector('button[aria-label="更多"]')
      const preview = document.querySelector('.pane-preview')
      const box = (el: Element | null | undefined) => {
        if (!(el instanceof HTMLElement)) return null
        const rect = el.getBoundingClientRect()
        return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) }
      }
      const moreBox = box(more ?? null)
      const hit = moreBox ? document.elementFromPoint(moreBox.x + moreBox.w / 2, moreBox.y + moreBox.h / 2) : null
      const button = hit instanceof Element ? hit.closest('button') : null
      return {
        head: box(head),
        folded: head?.classList.contains('is-folded') ?? false,
        more: moreBox,
        preview: box(preview),
        hit: button?.getAttribute('aria-label') ?? null,
      }
    })
  const wide = await headerProbe()
  expect(wide.preview!.y, JSON.stringify(wide)).toBeGreaterThanOrEqual(wide.more!.y + wide.more!.h - 1)
  expect(wide.hit, JSON.stringify(wide)).toBe('更多')
  // 窄屏下列表抽屉和预览同一时刻只开一个：打开列表会收起预览，按 Esc 收回列表后预览保持收起。
  const toggle = page.getByRole('button', { name: '稿件列表' })
  await toggle.click()
  await expect(page.locator('.pane-list')).toBeVisible()
  await expect(page.locator('.pane-preview')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('.pane-list')).toBeHidden()
  await expect(page.locator('.pane-preview')).toBeHidden()
  // 页头的预览按钮可以把浮层重新打开，列表保持收起。
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.locator('.pane-preview')).toBeVisible()
  await expect(page.locator('.pane-list')).toBeHidden()
  await expect.poll(async () => (await headerProbe()).preview?.w ?? 0).toBeGreaterThan(0)
  await page.setViewportSize({ width: 640, height: 800 })
  await expect.poll(headerProbe).toMatchObject({ folded: true, hit: '更多' })
  await page.locator('.ship-head').getByRole('button', { name: '更多' }).click()
  await expect(page.getByRole('menuitem', { name: '撤销' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: '删除稿件' })).toBeVisible()
  await expect(page.locator('.ship-head-center .ship-save-status')).toBeVisible()
  await expect(page.locator('.ship-head-center .ship-history')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '模板' })).toHaveCount(0)
})

test('未保存离开用页内对话框', async ({ page }) => {
  const other = createStagedArticle('_studio-leave-target-e2e')
  try {
    await page.setViewportSize(THREE_PANE_VIEWPORT)
    await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.status-picker')).toBeVisible()
    const title = page.locator('.ship-title')
    const original = await title.inputValue()
    await title.click()
    await title.fill('e2e-leave-hold')
    await page.locator(`.pick-list a[href*="/${other.id}"]`).click()
    await expect(page.getByRole('dialog', { name: '未保存的改动' })).toBeVisible()
    await page.getByRole('button', { name: '留下' }).click()
    await expect(page.getByRole('dialog', { name: '未保存的改动' })).toHaveCount(0)
    await expect(title).toHaveValue('e2e-leave-hold')
    await title.fill(original)
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
    // 等恢复后的标题真正写回服务端，避免下一篇用例读到上一轮的临时标题。
    await expect.poll(async () => {
      const response = await page.request.get('/api/articles/01')
      return (await response.json() as { title?: string }).title
    }).toBe(original)
  } finally {
    await cleanupStagedArticle(page, other)
  }
})

test('小红书未保存离开用页内对话框', async ({ page }) => {
  await page.route('**/api/xiaohongshu/**', (route) => {
    if (route.request().method() === 'PATCH') return route.abort()
    return route.continue()
  })
  await page.goto('/xiaohongshu', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-doc')).toBeVisible()
  const editor = page.getByRole('textbox', { name: '正文' })
  const original = await editor.inputValue()
  await editor.click()
  await editor.fill('e2e-leave-hold')
  await expect(page.locator('.ship-save-chip')).toHaveText('保存失败', { timeout: 15_000 })
  await page.getByRole('navigation', { name: '导航' }).getByRole('link', { name: /^知乎/ }).click()
  await expect(page.getByRole('dialog', { name: '未保存的改动' })).toBeVisible()
  await page.getByRole('button', { name: '留下' }).click()
  await expect(page.getByRole('dialog', { name: '未保存的改动' })).toHaveCount(0)
  await editor.fill(original)
})

test('未保存点侧栏入口也用页内对话框', async ({ page }) => {
  await page.route('**/api/articles/**', (route) => {
    if (route.request().method() === 'PATCH') return route.abort()
    return route.continue()
  })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.status-picker')).toBeVisible()
  const title = page.locator('.ship-title')
  const original = await title.inputValue()
  await title.click()
  await title.fill('e2e-leave-hold')
  await expect(page.locator('.ship-save-chip')).toHaveText('保存失败', { timeout: 15_000 })
  await page.getByRole('navigation', { name: '导航' }).getByRole('link', { name: '小红书' }).click()
  await expect(page.getByRole('dialog', { name: '未保存的改动' })).toBeVisible()
  await page.getByRole('button', { name: '留下' }).click()
  await expect(page.getByRole('dialog', { name: '未保存的改动' })).toHaveCount(0)
  await expect(page.locator('.status-picker')).toBeVisible()
  await title.fill(original)
})

test('未保存用命令面板跳转也用页内对话框', async ({ page }) => {
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.status-picker')).toBeVisible()
  await page.route('**/api/articles/**', (route) => {
    if (route.request().method() === 'PATCH') return route.abort()
    return route.continue()
  })
  const title = page.locator('.ship-title')
  const original = await title.inputValue()
  await title.click()
  await title.fill('e2e-leave-hold')
  await expect(page.locator('.ship-save-chip')).toHaveText('保存失败', { timeout: 15_000 })
  await page.keyboard.press('Meta+k')
  await expect(page.getByRole('dialog', { name: '前往页面或稿件' })).toBeVisible()
  await page.getByLabel('搜索页面、稿件或动作').fill('小红书')
  await page.getByRole('option', { name: /^小红书/ }).first().click()
  await expect(page.getByRole('dialog', { name: '未保存的改动' })).toBeVisible()
  await page.getByRole('button', { name: '留下' }).click()
  await expect(page.getByRole('dialog', { name: '未保存的改动' })).toHaveCount(0)
  await expect(page.locator('.status-picker')).toBeVisible()
  await page.unroute('**/api/articles/**')
  await title.fill(original)
  await title.blur()
  await expect(title).toHaveValue(original)
})

test('代码块保留换行、缩进并支持复制与展开', async ({ page }) => {
  const expected = 'const note = await readNote(id)\nlet lines = []\nif (note) {\n  try {\n    const parsed = JSON.parse(note)\n    if (Array.isArray(parsed)) lines = parsed\n  } catch {\n    /* 解析失败，当作没有数据 */\n  }\n}'
  const fixture = createStagedArticle('_studio-code-block-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '代码块测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [
          { type: 'paragraph', text: '先写一句说明。' },
          { type: 'code', language: 'javascript', text: expected },
        ],
      },
      null,
      2,
    )}\n`,
  )
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  try {
    await page.goto(`/wechat/articles/${fixture.id}`, { waitUntil: 'domcontentloaded' })
    const block = page.locator('.code-block').filter({ hasText: 'readNote' })
    const source = block.locator('[data-code-source]')
    await block.scrollIntoViewIfNeeded()
    expect(await source.textContent()).toBe(expected)
    await expect(block.locator('.code-block-language')).toHaveText('JavaScript')
    await expect(source.locator('span').first()).toBeVisible()
    await expect(block.locator('pre')).toHaveCSS('white-space', 'pre')
    const collapsed = await block.locator('.code-block-scroll').evaluate((element) => ({
      overflow: getComputedStyle(element).overflow,
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }))
    expect(collapsed.overflow).toBe('hidden')
    expect(collapsed.scrollHeight).toBeGreaterThan(collapsed.clientHeight)
    await page.screenshot({ path: 'test-results/code-block-after-collapsed.png', fullPage: true })

    const expand = block.locator('[data-code-action="expand"]')
    await expand.click()
    await expect(expand).toHaveAttribute('aria-expanded', 'true')
    await expect(expand).toHaveText('收起')
    expect(await source.textContent()).toBe(expected)
    const scrollAreas = await block.evaluate((root) => {
      const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))]
      return elements.filter((element) => {
        const style = getComputedStyle(element)
        return /auto|scroll/.test(style.overflowX) || /auto|scroll/.test(style.overflowY)
      }).map((element) => element.className)
    })
    expect(scrollAreas).toEqual(['code-block-scroll'])
    const copy = block.locator('[data-code-action="copy"]')
    await copy.click()
    await expect(page.locator('.studio-toast-viewport').getByText('已复制', { exact: true })).toBeVisible()
    await expect(copy).toHaveText('复制')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected)
    await block.scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/code-block-after.png', fullPage: true })
    await expand.click()
    await expect(expand).toHaveAttribute('aria-expanded', 'false')
    await expect(expand).toHaveText('展开全文')
    await expect(page.locator('.phone-body blockquote').filter({ hasText: 'readNote' })).toHaveCount(0)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})
test('减弱动态下滚动边缘渐隐照常保留', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1716, height: 200 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pane-list-scroll .pick-outline-list')).toBeVisible()
  const scroller = page.locator('.pane-list-scroll')
  await scroller.evaluate((element) => {
    element.scrollTop = 0
  })
  const fade = () =>
    scroller.evaluate((element) => {
      const style = getComputedStyle(element)
      return {
        start: Math.round(parseFloat(style.getPropertyValue('--fade-start')) || 0),
        end: Math.round(parseFloat(style.getPropertyValue('--fade-end')) || 0),
      }
    })
  await expect.poll(async () => (await fade()).start).toBe(0)
  expect((await fade()).end).toBeGreaterThan(24)
  await scroller.evaluate((element) => {
    element.scrollTop = 56
  })
  await expect.poll(async () => (await fade()).start).toBeGreaterThan(24)
  expect((await fade()).end).toBeGreaterThan(24)
})

test('工作室按钮、导航行与菜单浮层按 8/12 像素渲染', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  const radius = async (selector: string) => {
    const element = page.locator(selector).first()
    await expect(element).toBeVisible()
    return element.evaluate((node) => getComputedStyle(node).borderRadius)
  }

  expect(await radius('.desk-sidebar-link[aria-current="page"]')).toBe('8px')
  expect(await radius('.desk-sidebar-toggle')).toBe('8px')
  expect(await radius('.ship-head-more .icon-btn')).toBe('8px')
  expect(await radius('.status-picker-trigger')).toBe('8px')

  await page.locator('.ship-head-more').getByRole('button', { name: '更多' }).click()
  await expect(page.locator('.menu-popup')).toBeVisible()
  expect(await radius('.menu-popup')).toBe('12px')
  expect(await radius('.menu-popup .menu-hit')).toBe('8px')
})

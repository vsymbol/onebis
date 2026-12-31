import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'

// 启动欢迎层由默认动效偏好下的视图动画驱动；减弱动态只在该文件的单个用例里显式切换。
test.use({ reducedMotion: 'no-preference' })

test.describe.configure({ mode: 'serial' })

const VIEWPORT = { width: 1440, height: 900 }
const LAUNCH = '.launch-welcome'

async function boxOf(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => {
    const box = el.getBoundingClientRect()
    return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) }
  })
}

async function expectSettledHome(page: Page) {
  await expect(page.locator(LAUNCH)).toHaveCount(0, { timeout: 3000 })
  await expect(page.locator('.desk')).not.toHaveClass(/is-launching/)
  await expect(page.getByRole('heading', { name: '今日', exact: true }).first()).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')
}

test('冷启动落今日页：欢迎层自动揭幕收尾，落定布局与减弱动态时一致', async ({ page }) => {
  await page.setViewportSize(VIEWPORT)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator(LAUNCH)).toBeAttached()
  await expect(page.locator('.desk')).toHaveClass(/is-launching/)
  await expect(page.locator('.launch-word')).toHaveText('onebis')
  await expect(page.locator('.launch-curtain')).toHaveCount(2)
  const duringSidebar = await boxOf(page, '.desk-sidebar')
  const duringMain = await boxOf(page, '.desk-main')

  await expectSettledHome(page)
  await expect(page.locator('.desk-main')).toHaveCSS('animation-name', 'none')
  await expect(page.locator('.desk-sidebar')).toHaveCSS('animation-name', 'none')
  const settledSidebar = await boxOf(page, '.desk-sidebar')
  const settledMain = await boxOf(page, '.desk-main')
  // 揭幕期间平台栏与工作区只变透明度：尺寸和位置一帧都不动。
  expect(duringSidebar).toEqual(settledSidebar)
  expect(duringMain).toEqual(settledMain)
  // 同一宽度下开启“减弱动态”再加载：不渲染欢迎层，落定布局应与播完欢迎层后逐像素一致。
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expectSettledHome(page)
  expect(await boxOf(page, '.desk-sidebar')).toEqual(settledSidebar)
  expect(await boxOf(page, '.desk-main')).toEqual(settledMain)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
})

test('刷新稿件页重播欢迎层，并回到同一稿件', async ({ page }) => {
  const fixture = createStagedArticle('_studio-launch-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '启幕测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [{ type: 'paragraph', text: '只用于启幕测试。' }],
      },
      null,
      2,
    )}\n`,
  )
  try {
    const url = `/wechat/articles/${fixture.id}`
    await page.setViewportSize(VIEWPORT)
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await expect(page.locator(LAUNCH)).toBeAttached()
    await expect(page.locator(LAUNCH)).toHaveCount(0, { timeout: 3000 })
    await expect(page.locator('.ship-title')).toHaveValue('启幕测试稿')

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.locator(LAUNCH)).toBeAttached()
    await expect(page.locator(LAUNCH)).toHaveCount(0, { timeout: 3000 })
    await expect(page.locator('.desk')).not.toHaveClass(/is-launching/)
    await expect(page.locator('.ship-title')).toHaveValue('启幕测试稿')
    expect(new URL(page.url()).pathname).toBe(url)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('站内切换平台与回到今日都不重播欢迎层', async ({ page }) => {
  await page.setViewportSize(VIEWPORT)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expectSettledHome(page)

  await page.locator('.desk-sidebar a[href="/zhihu"]').first().click()
  await expect(page).toHaveURL(/\/zhihu(\/|$)/)
  await expect(page.locator('.desk-sidebar-link[aria-current="page"]')).toContainText('知乎')
  await expect(page.locator(LAUNCH)).toHaveCount(0)
  await expect(page.locator('.desk')).not.toHaveClass(/is-launching/)

  await page.locator('.desk-sidebar-brand-link').click()
  await expectSettledHome(page)
})

test('点击或按键可跳过欢迎层，直接落到今日页', async ({ page }) => {
  await page.setViewportSize(VIEWPORT)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator(LAUNCH)).toBeAttached()
  // 暂停幕布动画，只剩“跳过”一条收尾路径。
  await page.addStyleTag({ content: '.launch-curtain, .launch-letter, .launch-spine { animation-play-state: paused !important; }' })
  await page.mouse.click(VIEWPORT.width / 2, VIEWPORT.height / 2)
  await expect(page.locator(LAUNCH)).toHaveCount(0, { timeout: 500 })
  await expect(page.locator('.desk')).not.toHaveClass(/is-launching/)
  await expect(page.locator('.desk-main')).toHaveCSS('opacity', '1')
  await expect(page.getByRole('heading', { name: '今日', exact: true }).first()).toBeVisible()

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator(LAUNCH)).toBeAttached()
  await page.addStyleTag({ content: '.launch-curtain, .launch-letter, .launch-spine { animation-play-state: paused !important; }' })
  await page.keyboard.press('Escape')
  await expect(page.locator(LAUNCH)).toHaveCount(0, { timeout: 500 })
  await expect(page.getByRole('heading', { name: '今日', exact: true }).first()).toBeVisible()

  // 跳过键停在欢迎层：'?' 只收尾，不再穿透去打开界面上的键位表。
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator(LAUNCH)).toBeAttached()
  await page.addStyleTag({ content: '.launch-curtain, .launch-letter, .launch-spine { animation-play-state: paused !important; }' })
  await page.evaluate(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }))
  })
  await expect(page.locator(LAUNCH)).toHaveCount(0, { timeout: 500 })
  await expect(page.getByRole('heading', { name: '今日', exact: true }).first()).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
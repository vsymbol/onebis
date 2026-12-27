import { expect, test, type Page } from '@playwright/test'
import { defaultPlatformRail, type PlatformRail } from '../../src/core/manuscript.ts'
import { e2eOrigin } from './origin.ts'

async function writePlatformRail(page: Page, platformRail: PlatformRail): Promise<void> {
  const response = await page.request.patch('/api/settings', {
    data: { platformRail },
    headers: { origin: e2eOrigin() },
  })
  expect(response.ok(), await response.text()).toBe(true)
}

test('设置页从侧栏进入，显示内容目录、外观和关于', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })

  const nav = page.getByRole('navigation', { name: '导航' })
  await nav.getByRole('link', { name: '设置' }).click()
  await expect(page).toHaveURL(/\/settings$/)

  await expect(page.getByRole('heading', { name: '设置', level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: '内容目录', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '侧栏平台', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '外观与语言' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '关于', exact: true })).toBeVisible()

  // 端到端测试用环境变量指定稿件目录，页面只保留一个路径入口，并说明由环境变量控制。
  await expect(page.getByText(/内容目录由 STUDIO_CONTENT_ROOT 环境变量控制/)).toBeVisible()
  await expect(page.getByRole('textbox', { name: '稿件目录' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '选择…' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '保存' })).toHaveCount(0)
  await expect(page.getByText('示例数据', { exact: true })).toHaveCount(0)
  await expect(page.getByText('工作目录', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '创建工作区' })).toHaveCount(0)
  // 环境变量锁定时优先级最高，重启不会切换目录，不应出现重启提示。
  await expect(page.getByText(/重启 Onebis 后，内容目录将切换到/)).toHaveCount(0)

  const theme = page.getByRole('group', { name: '主题', exact: true })
  await expect(theme.getByRole('button', { name: '跟随系统' })).toBeVisible()
  await expect(theme.getByRole('button', { name: '亮色' })).toBeVisible()
  await expect(theme.getByRole('button', { name: '暗色' })).toBeVisible()

  const language = page.getByRole('group', { name: '语言', exact: true })
  await expect(language.getByRole('button', { name: '跟随系统' })).toBeVisible()
  await expect(language.getByRole('button', { name: '中文' })).toBeVisible()

  await expect(page.getByText('高级信息', { exact: true })).toHaveCount(0)
  await expect(page.getByText('设置文件', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '目录内容' })).toBeVisible()
  await expect(page.locator('.settings-content-summary')).toBeVisible()
})

test('窄屏下设置行上下排列，页面没有横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 560, height: 900 })
  await page.goto('/settings', { waitUntil: 'domcontentloaded' })

  const themeRow = page.locator('.settings-row').filter({ hasText: '主题' }).first()
  await expect(themeRow).toBeVisible()
  await expect.poll(() => themeRow.evaluate((row) => getComputedStyle(row).flexDirection)).toBe('column')

  const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  expect(hasOverflow).toBe(false)
})

type PayloadInput = {
  path?: string
  saved?: string | null
  exists?: boolean
  locked?: boolean
}

function settingsPayload({
  path = '/tmp/onebis-running',
  saved = null,
  exists = true,
  locked = false,
}: PayloadInput = {}) {
  return {
    contentRoot: { path, saved, exists, locked },
    platformRail: defaultPlatformRail(),
    home: '/tmp/onebis-home',
    version: '0.1.0-test',
  }
}

test('默认目录可以直接编辑，不显示只读提示', async ({ page }) => {
  await page.route('**/api/settings', async (route) => {
    await route.fulfill({ json: settingsPayload({ path: '/tmp/onebis-examples' }) })
  })

  await page.goto('/settings', { waitUntil: 'domcontentloaded' })

  const input = page.getByRole('textbox', { name: '稿件目录' })
  await expect(input).toBeEnabled()
  await expect(input).toHaveValue('/tmp/onebis-examples')
  await expect(page.getByRole('button', { name: '选择…' })).toBeVisible()
  await expect(page.getByRole('button', { name: '保存' })).toBeVisible()
  await expect(page.getByText(/只能查看/)).toHaveCount(0)
})

test('直接填写路径并保存后显示重启提示', async ({ page }) => {
  const target = '/tmp/onebis-typed-target'
  let submitted = ''

  await page.route('**/api/settings', async (route) => {
    if (route.request().method() === 'PATCH') {
      const body = JSON.parse(route.request().postData() ?? '{}') as { contentRoot?: string }
      submitted = body.contentRoot ?? ''
      await route.fulfill({ json: settingsPayload({ saved: submitted }) })
      return
    }
    await route.fulfill({ json: settingsPayload() })
  })

  await page.goto('/settings', { waitUntil: 'domcontentloaded' })

  const input = page.getByRole('textbox', { name: '稿件目录' })
  const save = page.getByRole('button', { name: '保存' })
  await expect(input).toHaveValue('/tmp/onebis-running')
  await expect(save).toBeDisabled()

  await input.fill(target)
  await expect(save).toBeEnabled()
  await save.click()

  await expect.poll(() => submitted).toBe(target)
  await expect(page.getByText(/重启 Onebis 后，内容目录将切换到/)).toBeVisible()
  await expect(page.getByText('目录已保存，重启后生效')).toBeVisible()
})

test('选择目录弹窗把路径填进输入框，保存后显示重启提示', async ({ page }) => {
  const target = '/tmp/onebis-picker-target'
  let submitted = ''

  await page.route('**/api/settings', async (route) => {
    if (route.request().method() === 'PATCH') {
      const body = JSON.parse(route.request().postData() ?? '{}') as { contentRoot?: string }
      submitted = body.contentRoot ?? ''
      await route.fulfill({ json: settingsPayload({ saved: submitted }) })
      return
    }
    await route.fulfill({ json: settingsPayload() })
  })
  await page.route((url) => url.pathname === '/api/browse', async (route) => {
    const dir = new URL(route.request().url()).searchParams.get('path') ?? ''
    if (dir === '/tmp/onebis-home') {
      await route.fulfill({ json: { entries: [{ name: 'my-content', path: target }] } })
      return
    }
    await route.fulfill({ json: { entries: [] } })
  })

  await page.goto('/settings', { waitUntil: 'domcontentloaded' })

  await page.getByRole('button', { name: '选择…' }).click()
  await expect(page.getByText('选择稿件目录')).toBeVisible()
  await page.getByRole('button', { name: 'my-content' }).click()
  await expect(page.getByText('这个目录没有子文件夹')).toBeVisible()
  await page.getByRole('button', { name: '使用此文件夹' }).click()

  const input = page.getByRole('textbox', { name: '稿件目录' })
  await expect(input).toHaveValue(target)
  expect(submitted).toBe('')

  await page.getByRole('button', { name: '保存' }).click()
  await expect.poll(() => submitted).toBe(target)
  await expect(page.getByText(/重启 Onebis 后，内容目录将切换到/)).toBeVisible()
})

test('平台可以隐藏、恢复，并在刷新后保留', { tag: '@smoke' }, async ({ page }) => {
  await writePlatformRail(page, defaultPlatformRail())
  await page.goto('/settings', { waitUntil: 'domcontentloaded' })
  const settingsResponse = await page.request.get('/api/settings')
  const original = (await settingsResponse.json()).platformRail as PlatformRail

  try {
    const zhihu = page.locator('.platform-row[data-platform="zhihu"]')
    const toggle = zhihu.getByRole('switch', { name: '在侧栏显示知乎' })
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')

    const zhihuLink = page.getByRole('navigation', { name: '导航' }).getByRole('link', { name: /^知乎(?:\s|$)/ })
    await expect(zhihuLink).toHaveCount(0)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.locator('.platform-row[data-platform="zhihu"] [role="switch"]')).toHaveAttribute(
      'aria-checked',
      'false',
    )
    await expect(zhihuLink).toHaveCount(0)

    await page.locator('.platform-row[data-platform="zhihu"] [role="switch"]').click()
    await expect(zhihuLink).toBeVisible()

    await page.locator('.platform-row[data-platform="zhihu"] [role="switch"]').click()
    await page.keyboard.press('Meta+k')
    const palette = page.getByRole('dialog', { name: '前往页面或稿件' })
    const search = palette.getByRole('combobox', { name: '搜索页面、稿件或动作' })
    await search.fill('知乎')
    await palette.getByRole('option', { name: '知乎 回答与文章', exact: true }).click()
    await expect(page).toHaveURL(/\/zhihu(?:\/|$)/)
  } finally {
    await writePlatformRail(page, original)
  }
})

test('平台顺序支持键盘调整并同步到侧栏', async ({ page }) => {
  await writePlatformRail(page, defaultPlatformRail())
  await page.goto('/settings', { waitUntil: 'domcontentloaded' })
  const original = ((await (await page.request.get('/api/settings')).json()).platformRail) as PlatformRail

  try {
    const first = page.locator('.platform-row[data-platform="wechat"]')
    const handle = first.getByRole('button', { name: '调整公众号的顺序' })
    await handle.focus()
    await handle.press('Space')
    await handle.press('ArrowDown')
    await expect(page.getByRole('status').filter({ hasText: '公众号已移到第 2 项，共 6 项' })).toBeVisible()
    await handle.press('Space')

    await expect.poll(async () => {
      const response = await page.request.get('/api/settings')
      const rail = (await response.json()).platformRail as PlatformRail
      return rail.order.slice(0, 2)
    }).toEqual(['zhihu', 'wechat'])

    await expect.poll(async () => {
      const navText = await page.getByRole('navigation', { name: '导航' }).innerText()
      return navText.indexOf('知乎') < navText.indexOf('公众号')
    }).toBe(true)
  } finally {
    await writePlatformRail(page, original)
  }
})

test('平台顺序支持鼠标拖动并在刷新后保留', async ({ page }) => {
  await writePlatformRail(page, defaultPlatformRail())
  await page.goto('/settings', { waitUntil: 'domcontentloaded' })
  const original = ((await (await page.request.get('/api/settings')).json()).platformRail) as PlatformRail

  try {
    await expect(page.locator('.settings-content-summary__list')).toBeVisible()
    const handle = page.locator('.platform-row[data-platform="wechat"] .platform-drag')
    const target = page.locator('.platform-row[data-platform="zhihu"]')
    await page.locator('.settings-card').filter({ has: page.getByRole('heading', { name: '侧栏平台' }) }).evaluate((card) => {
      card.scrollIntoView({ block: 'start' })
    })
    const from = await handle.boundingBox()
    const to = await target.boundingBox()
    if (!from || !to) throw new Error('平台行尚未完成布局')

    const x = from.x + from.width / 2
    await page.mouse.move(x, from.y + from.height / 2)
    await page.mouse.down()
    for (let y = from.y + from.height / 2; y <= to.y + to.height / 2; y += 8) {
      await page.mouse.move(to.x + to.width / 2, y)
      const announcement = await page.locator('.platform-group').first().getByRole('status').textContent()
      if (announcement?.includes('已移到第 2 项')) break
    }
    await page.mouse.up()

    await expect.poll(async () => {
      const response = await page.request.get('/api/settings')
      const rail = (await response.json()).platformRail as PlatformRail
      return rail.order.slice(0, 2)
    }).toEqual(['zhihu', 'wechat'])

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect.poll(async () => {
      return page.locator('.platform-group').first().locator('.platform-row').evaluateAll(
        (rows) => rows.slice(0, 2).map((row) => row.getAttribute('data-platform')),
      )
    }).toEqual(['zhihu', 'wechat'])
  } finally {
    await writePlatformRail(page, original)
  }
})

test('平台设置保存失败时恢复开关和侧栏', async ({ page }) => {
  await writePlatformRail(page, defaultPlatformRail())
  await page.goto('/settings', { waitUntil: 'domcontentloaded' })
  await page.route('**/api/settings', async (route) => {
    if (route.request().method() === 'PATCH') {
      await route.fulfill({ status: 500, json: { error: '模拟保存失败' } })
      return
    }
    await route.continue()
  })

  const toggle = page.locator('.platform-row[data-platform="zhihu"] [role="switch"]')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('alert').filter({ hasText: '模拟保存失败' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: '导航' }).getByRole('link', { name: /^知乎(?:\s|$)/ })).toBeVisible()
})

test('英文界面显示平台设置的英文名称', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/settings', { waitUntil: 'domcontentloaded' })
  await page.getByRole('combobox', { name: '语言' }).click()
  await page.getByRole('option', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Sidebar platforms', exact: true })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Show Zhihu in sidebar' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reorder WeChat', exact: true })).toBeVisible()
})

test('主题选择立即生效并在刷新后保留', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/settings', { waitUntil: 'domcontentloaded' })
  const theme = page.getByRole('group', { name: '主题', exact: true })
  await theme.getByRole('button', { name: '暗色' }).click()
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark')
  expect(await page.evaluate(() => localStorage.getItem('color-scheme'))).toBe('dark')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark')
  await page.getByRole('group', { name: '主题', exact: true }).getByRole('button', { name: '跟随系统' }).click()
  expect(await page.evaluate(() => localStorage.getItem('color-scheme'))).toBeNull()
})

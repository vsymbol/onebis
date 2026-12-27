import { expect, test } from '@playwright/test'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

test('新用户从新建短帖到复制、发布登记，刷新后数据仍在', { tag: '@smoke' }, async ({ page, request }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  const bodyText = `这是浏览器新手流程验收稿 ${Date.now()}。`
  const titleText = '浏览器新手流程验收'
  const publishUrl = 'https://example.com/onebis-browser-onboarding'
  let id = ''
  let origin = ''

  try {
    await page.goto('/x', { waitUntil: 'domcontentloaded' })
    const createResponse = page.waitForResponse((response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/x')
    await page.locator('.channel-spine-new').click()
    const created = await (await createResponse).json() as { id: string }
    id = created.id
    await expect(page).toHaveURL(new RegExp(`/x/posts/${encodeURIComponent(id)}$`))
    origin = new URL(page.url()).origin

    const title = page.getByRole('textbox', { name: '稿件管理名称' })
    const body = page.getByRole('textbox', { name: '正文', exact: true })
    await expect(body).toBeFocused()
    await title.fill(titleText)
    await body.fill(bodyText)
    await body.blur()
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存', { timeout: 15_000 })

    const stage = page.getByRole('combobox', { name: /^阶段 / })
    await stage.click()
    await page.getByRole('option', { name: '审校', exact: true }).click()
    await expect(stage).toHaveAttribute('aria-label', '阶段 审校')

    const copy = page.getByRole('button', { name: '复制正文', exact: true })
    await expect(copy).toBeEnabled()
    await copy.click()
    await expect.poll(async () => page.evaluate(() => navigator.clipboard.readText())).toBe(bodyText)

    await stage.click()
    await page.getByRole('option', { name: '发布', exact: true }).click()
    await expect(stage).toHaveAttribute('aria-label', '阶段 发布')

    const url = page.getByRole('textbox', { name: '发布链接' })
    await url.scrollIntoViewIfNeeded()
    await url.fill(publishUrl)
    await url.blur()
    await expect(url).toHaveValue(publishUrl)
    const behind = page.getByText('稿件在发布后又有修改', { exact: true })
    await expect(behind).toHaveCount(0)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('textbox', { name: '正文', exact: true })).toHaveValue(bodyText)
    await expect(page.getByRole('textbox', { name: '稿件管理名称' })).toHaveValue(titleText)
    await expect(page.getByRole('combobox', { name: /^阶段 / })).toHaveAttribute('aria-label', '阶段 发布')
    await expect(page.getByRole('textbox', { name: '发布链接' })).toHaveValue(publishUrl)
    await expect(behind).toHaveCount(0)

    const response = await request.get(`/api/x/${encodeURIComponent(id)}`)
    expect(response.ok()).toBe(true)
    const detail = await response.json() as {
      body: string
      stage: string
      ship: { x: { url: string; stats: string } }
      publishedBehind: boolean
    }
    expect(detail.body).toBe(bodyText)
    expect(detail.stage).toBe('published')
    expect(detail.ship.x.url).toBe(publishUrl)
    expect(detail.publishedBehind).toBe(false)

    const changedText = `${bodyText} 发布后补了一句。`
    await body.fill(changedText)
    await body.blur()
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存', { timeout: 15_000 })
    await expect(behind).toBeVisible({ timeout: 15_000 })
    const changed = await request.get(`/api/x/${encodeURIComponent(id)}`)
    const changedDetail = await changed.json() as { publishedBehind: boolean }
    expect(changedDetail.publishedBehind).toBe(true)
  } finally {
    if (id && origin) {
      await request.delete(`/api/x/${encodeURIComponent(id)}`, {
        headers: { Origin: origin },
      }).catch(() => undefined)
    }
  }
})


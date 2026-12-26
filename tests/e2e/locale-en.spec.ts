import { expect, test } from '@playwright/test'

test.use({ locale: 'en-US' })

test('英文模型页可以新增、编辑和删除外部连接', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/llm', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Add connection', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add an external connection' })
  await expect(dialog).toBeVisible()
  for (const label of ['Connection name', 'Endpoint URL', 'Model name', 'API key']) {
    const labelEl = dialog.locator('.llm-lab', { hasText: label })
    const input = dialog.getByLabel(label)
    const [labelBox, inputBox] = await Promise.all([labelEl.boundingBox(), input.boundingBox()])
    expect(labelBox, `${label} label box`).not.toBeNull()
    expect(inputBox, `${label} input box`).not.toBeNull()
    expect(labelBox!.x + labelBox!.width, `${label} label overlaps input`).toBeLessThanOrEqual(inputBox!.x)
    expect(await labelEl.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${label} label clipped`).toBe(true)
  }
  await dialog.getByLabel('Connection name').fill('English endpoint')
  await dialog.getByLabel('Endpoint URL').fill('http://127.0.0.1:19998/v1')
  await dialog.getByLabel('Model name').fill('english-model')
  await dialog.getByRole('button', { name: 'Save and use' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.capability-rail')).toContainText('English endpoint')
  await page.getByRole('button', { name: 'Edit connection' }).click()
  await expect(page.getByRole('dialog', { name: 'Edit English endpoint' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Delete connection' }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('Delete “English endpoint”?')
  await confirm.getByRole('button', { name: 'Delete connection', exact: true }).click()
  await expect(confirm).toHaveCount(0)
  await expect(page.locator('.capability-rail')).not.toContainText('English endpoint')
})

test('英文界面能走写稿、检查和复制，改成中文后刷新仍是中文', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page).toHaveTitle('Onebis')
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^system-ui\b/)

  await page.getByRole('link', { name: /^WeChat \d/ }).click()

  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await expect.poll(() =>
    page.evaluate(() => {
      const el = document.querySelector('.preview-article .phone-body')
      return el ? getComputedStyle(el).fontFamily : ''
    }),
  ).toMatch(/^mp-quote, system-ui/)
  await page.locator('.ship-title').hover()
  await expect(page.getByRole('button', { name: 'Write', exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy formatted article' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy formatted article' }).first()).toBeDisabled()

  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: '中文' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^"Onebis CJK Punctuation"/)
  await expect.poll(() =>
    page.evaluate(() => {
      const el = document.querySelector('.preview-article .phone-body')
      return el ? getComputedStyle(el).fontFamily : ''
    }),
  ).toMatch(/^mp-quote, "Hiragino Sans GB"/)
  await page.evaluate(() => {
    const probe = document.createElement('span')
    probe.id = 'lang-en-probe'
    probe.lang = 'en'
    probe.textContent = '“x”'
    document.body.append(probe)
  })
  await expect
    .poll(() =>
      page.evaluate(() => {
        const probe = document.getElementById('lang-en-probe')
        return probe ? getComputedStyle(probe).fontFamily : ''
      }),
    )
    .toMatch(/^system-ui\b/)
  await expect(page.getByRole('button', { name: '复制图文' }).first()).toBeVisible()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page.getByRole('button', { name: '复制图文' }).first()).toBeVisible()
  await expect(page.getByRole('combobox', { name: '语言' })).toContainText('中文')
})

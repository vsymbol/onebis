import { expect, test } from '@playwright/test'
import { e2eDeskToken } from './deskAuth.ts'

test.use({ storageState: { cookies: [], origins: [] } })

test('手动输入访问令牌后可以进入，刷新后由 HttpOnly Cookie 保持登录', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '解锁 onebis', exact: true })).toBeVisible()
  const token = page.getByLabel('访问令牌', { exact: true })
  await token.fill('wrong-token')
  await page.getByRole('button', { name: '进入工作台', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('访问令牌不正确，请重新输入')

  await token.fill(e2eDeskToken)
  await page.getByRole('button', { name: '进入工作台', exact: true }).click()
  await expect(page.getByRole('heading', { name: '今日', exact: true })).toBeVisible()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '今日', exact: true })).toBeVisible()
})

test('启动链接兑换令牌后立即清除 URL 片段', { tag: '@smoke' }, async ({ page }) => {
  await page.goto(`/#access_token=${encodeURIComponent(e2eDeskToken)}`, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '今日', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '今日', exact: true })).toBeVisible()
})

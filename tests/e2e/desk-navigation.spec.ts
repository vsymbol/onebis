import { expect, test } from '@playwright/test'
import { LAPTOP_VIEWPORT } from './deskViewport.ts'
import { settleLaunch, settleLayout } from './motion.ts'

type Recorded = {
  kind: string
  nav: string | null
  panes: Array<string | null>
  ready: string
  done: boolean
}

// 平台切换用视图过渡动画验证，按默认动效偏好运行。
test.use({ reducedMotion: 'no-preference' })

test('点击平台栏切平台：三栏统一过渡成功，不重复取列表和正文，再点当前平台不重播', async ({ page }) => {
  await page.addInitScript(() => {
    const store = window as unknown as { __vt: Recorded[]; __vtRec: (kind: string, proto: object) => void }
    store.__vt = []
    store.__vtRec = (kind, proto) => {
      const original = (proto as { startViewTransition?: (cb: () => unknown) => ViewTransition }).startViewTransition
      if (typeof original !== 'function') return
      ;(proto as { startViewTransition: unknown }).startViewTransition = function (cb: () => unknown) {
        const rec = { kind, nav: null, panes: [], ready: 'pending', done: false } as Recorded
        store.__vt.push(rec)
        const transition = original.call(this, async () => {
          rec.nav = document.documentElement.dataset.nav ?? null
          const pending = cb()
          if (pending && typeof (pending as Promise<unknown>).then === 'function') await pending
          rec.panes = ['.pane-list', '.pane-doc-body, .ship-column', '.pane-preview'].map((selector) => {
            const el = document.querySelector(selector)
            return el ? getComputedStyle(el).viewTransitionName : null
          })
          return pending
        })
        transition.ready.then(
          () => { rec.ready = 'ok' },
          (error) => { rec.ready = `fail:${error instanceof Error ? error.message : String(error)}` },
        )
        const finish = () => { rec.done = true }
        transition.finished.then(finish, finish)
        return transition
      }
    }
    store.__vtRec('document', Document.prototype)
    store.__vtRec('element', Element.prototype)
  })

  await page.setViewportSize(LAPTOP_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await settleLaunch(page)
  await expect(page.locator('.ship-column .body-edit').first()).toBeVisible()

  const requests: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'GET') requests.push(new URL(request.url()).pathname)
  })
  await page.locator('.desk-sidebar a[href="/zhihu"]').first().click()
  await expect(page).toHaveURL(/\/zhihu(\/|$)/)
  await expect(page.locator('.ship-column .body-edit').first()).toBeVisible()
  const target = new URL(page.url()).pathname
  const id = target.split('/').filter(Boolean).pop()!

  await expect.poll(() => page.evaluate(() => {
    const rec = (window as unknown as { __vt: Recorded[] }).__vt.find((row) => row.kind === 'document')
    return rec ? `${rec.ready}:${rec.done}` : 'missing'
  })).toBe('ok:true')
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.nav ?? null)).toBeNull()
  const recorded = await page.evaluate(() => (window as unknown as { __vt: Recorded[] }).__vt)
  const doc = recorded.find((row) => row.kind === 'document')!
  expect(doc.nav).toBe('section')
  expect(doc.panes).toEqual(['desk-list', 'desk-doc-body', 'desk-preview'])
  expect(recorded.some((row) => row.kind === 'element')).toBe(false)
  await expect.poll(() => requests.filter((path) => path === '/api/zhihu').length).toBe(1)
  await expect.poll(() => requests.filter((path) => path === `/api/zhihu/${id}`).length).toBe(1)

  await settleLayout(page)
  await page.locator('.desk-sidebar a[href="/zhihu"]').first().click()
  await settleLayout(page)
  expect(new URL(page.url()).pathname).toBe(target)
  expect(requests.filter((path) => path === '/api/zhihu')).toHaveLength(1)
  expect(requests.filter((path) => path === `/api/zhihu/${id}`)).toHaveLength(1)
  expect(await page.evaluate(() => (window as unknown as { __vt: Recorded[] }).__vt.filter((row) => row.kind === 'document').length)).toBe(1)
})

import { expect, test, type Page } from '@playwright/test'
import { settleLaunch } from './motion.ts'

const TITLEBAR = 36
// Electron 的窗口 UA 带 Electron/ 版本；index.html 的启动脚本据此给 <html> 写 data-shell。
const ELECTRON_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) onebis/0.2.0 Chrome/142.0.0.0 Electron/45.7.0 Safari/537.36'

type ChromeMetrics = {
  shell: string | undefined
  padTop: string
  deskHeight: number
  sidebarTop: number
  drag: { top: number; left: number; width: number; height: number } | null
  dragDisplay: string
  dragRegion: string
  hitAtBand: string | null
}

async function measure(page: Page): Promise<ChromeMetrics> {
  return page.evaluate(() => {
    const rect = (selector: string) => {
      const node = document.querySelector(selector)
      if (!node) return null
      const box = node.getBoundingClientRect()
      return { top: box.top, left: box.left, width: box.width, height: box.height }
    }
    const drag = document.querySelector('.desk-titlebar-drag')
    const hit = document.elementFromPoint(400, 10)
    return {
      shell: document.documentElement.dataset.shell,
      padTop: getComputedStyle(document.querySelector('.desk') as Element).paddingTop,
      deskHeight: (document.querySelector('.desk') as Element).getBoundingClientRect().height,
      sidebarTop: (document.querySelector('.desk-sidebar') as Element).getBoundingClientRect().top,
      drag: rect('.desk-titlebar-drag'),
      dragDisplay: drag ? getComputedStyle(drag).display : 'missing',
      dragRegion: drag ? getComputedStyle(drag).getPropertyValue('-webkit-app-region') : 'missing',
      hitAtBand: hit ? `${hit.tagName.toLowerCase()}.${hit.className}` : null,
    }
  })
}

test.describe.configure({ mode: 'serial' })

test('网页预览没有系统窗框，不留标题带也不渲染拖动区', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await settleLaunch(page)
  const web = await measure(page)
  expect(web.shell).toBeUndefined()
  expect(web.padTop).toBe('0px')
  expect(web.dragDisplay).toBe('none')
  expect(web.sidebarTop).toBe(12)
  expect(web.hitAtBand).not.toContain('desk-titlebar-drag')
})

test.describe('Electron 桌面壳', () => {
  test.use({ userAgent: ELECTRON_UA })

  test('顶部 36 像素标题带放窗口按钮并整条拖动，界面填满窗口不溢出', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await settleLaunch(page)
    const desk = await measure(page)
    expect(desk.shell).toBe('desktop')
    expect(desk.padTop).toBe(`${TITLEBAR}px`)
    expect(desk.deskHeight).toBe(900)
    expect(desk.drag).toEqual({ top: 0, left: 0, width: 1440, height: TITLEBAR })
    expect(desk.dragRegion).toBe('drag')
    expect(desk.sidebarTop).toBe(TITLEBAR + 12)
    expect(desk.hitAtBand).toContain('desk-titlebar-drag')

    // 标题带本身保持干净画布；只给平台栏那一列铺淡晕，并且从窗口顶边起盖到标题带下沿。
    const wash = await page.evaluate(() => {
      const desk = document.querySelector<HTMLElement>('.desk')!
      const style = getComputedStyle(desk, '::before')
      const deskBox = desk.getBoundingClientRect()
      const sidebarBox = document.querySelector('.desk-sidebar')!.getBoundingClientRect()
      const dragBox = document.querySelector('.desk-titlebar-drag')!.getBoundingClientRect()
      return {
        top: parseFloat(style.top),
        height: parseFloat(style.height),
        width: parseFloat(style.width),
        deskHeight: deskBox.height,
        sidebarTop: sidebarBox.top,
        sidebarRight: sidebarBox.right,
        dragTop: dragBox.top,
        dragBottom: dragBox.bottom,
      }
    })
    expect(wash.top).toBe(0)
    expect(wash.height).toBe(wash.deskHeight)
    expect(wash.width).toBeLessThan(wash.sidebarRight + 80)
    expect(wash.width).toBeLessThan(300)
    expect(wash.sidebarTop).toBe(TITLEBAR + 12)
    expect(wash.dragTop).toBe(0)
    expect(wash.dragBottom).toBe(TITLEBAR)

    await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
    await settleLaunch(page)
    expect((await measure(page)).shell).toBe('desktop')
    const chrome = await page.evaluate(() => {
      const head = document.querySelector('.ship-head') as HTMLElement
      return {
        headTop: head.getBoundingClientRect().top,
        headBg: getComputedStyle(head).backgroundColor,
        gridBg: getComputedStyle(document.querySelector('.desk') as HTMLElement).backgroundColor,
      }
    })
    expect(chrome.headTop).toBe(TITLEBAR)
    expect(chrome.headBg).toBe('rgba(0, 0, 0, 0)')
    expect(chrome.headBg).not.toBe(chrome.gridBg)
  })
})
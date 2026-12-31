import { expect, test } from '@playwright/test'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'

test.use({ viewport: THREE_PANE_VIEWPORT })

type Metrics = {
  railLeft: number
  headTop: number
  headBottom: number
  headHeight: number
  nameLeft: number
  nameSize: string
  nameWeight: string
  nameSpacing: string
  nameLineHeight: string
  segTop: number
  segBottom: number
  nextTop: number
}

async function measure(
  page: import('@playwright/test').Page,
  selectors: { rail: string; head: string; name: string; seg: string; next: string },
): Promise<Metrics> {
  return page.evaluate((s) => {
    const rect = (selector: string) => {
      const node = document.querySelector(selector)
      if (!node) throw new Error(`missing ${selector}`)
      return node.getBoundingClientRect()
    }
    const name = document.querySelector(s.name) as HTMLElement
    const style = getComputedStyle(name)
    const rail = rect(s.rail)
    const head = rect(s.head)
    const seg = rect(s.seg)
    const next = rect(s.next)
    const round = (value: number) => Math.round(value * 10) / 10
    return {
      railLeft: round(rail.left),
      headTop: round(head.top),
      headBottom: round(head.bottom),
      headHeight: round(head.height),
      nameLeft: round(name.getBoundingClientRect().left),
      nameSize: style.fontSize,
      nameWeight: style.fontWeight,
      nameSpacing: style.letterSpacing,
      nameLineHeight: style.lineHeight,
      segTop: round(seg.top),
      segBottom: round(seg.bottom),
      nextTop: round(next.top),
    }
  }, selectors)
}

test('左栏栏头在稿单与能力栏之间同高同字级，筛选条落在同一条线', async ({ page }) => {
  await page.goto('/wechat', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.channel-spine-kit')
  await page.waitForSelector('.pane-list .seg')
  const chat = await measure(page, {
    rail: '.pane-list',
    head: '.channel-spine-row',
    name: '.channel-spine-kit',
    seg: '.pane-list .seg',
    next: '.pick-list > li',
  })

  await page.goto('/mcp', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.skills-rail__head h2')
  const mcp = await measure(page, {
    rail: '.skills-rail',
    head: '.skills-rail__head',
    name: '.skills-rail__head h2',
    seg: '.capability-filters',
    next: '.capability-filter',
  })

  // 同一格：40 像素高，栏名 13 像素常规字重，从 12 像素页边起。
  for (const rail of [chat, mcp]) {
    expect(rail.headHeight).toBe(40)
    expect(rail.nameSize).toBe('13px')
    expect(rail.nameWeight).toBe('400')
    expect(rail.nameLeft - rail.railLeft).toBe(12)
  }

  // 字距和行高也一档：两栏的栏名用同一套排版，不靠清零字距或单独抬行高去凑。
  expect(mcp.nameSpacing).toBe(chat.nameSpacing)
  expect(mcp.nameLineHeight).toBe(chat.nameLineHeight)
  expect(chat.nameSpacing).toBe('normal')
  expect(chat.nameLineHeight).toBe('18.85px')

  // 筛选条在同一条线上：稿单栏头上下各 6 与 52 像素页头中线对齐，栏头下沿到筛选条是 6 + 8 = 14；
  // 能力栏栏头下留 12 像素接筛选条，下面第一块内容都再隔 12 像素。
  expect(mcp.segTop).toBe(chat.segTop)
  expect(chat.segTop - chat.headBottom).toBe(14)
  expect(mcp.segTop - mcp.headBottom).toBe(12)
  expect(chat.nextTop - chat.segBottom).toBe(12)
  expect(mcp.nextTop - mcp.segBottom).toBe(12)
})

test('200 像素最窄左栏的栏头仍是一行', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('studio-list-width', '200')
  })
  await page.goto('/wechat', { waitUntil: 'domcontentloaded' })
  const kitButton = page.locator('.channel-spine-kit')
  const addButton = page.locator('.channel-spine-new')
  await expect(kitButton).toBeVisible()
  await expect(addButton).toBeVisible()
  await expect(page.locator('.pane-doc .ship-scroll')).toBeVisible()
  const row = await page.locator('.channel-spine-row').boundingBox()
  const kit = await kitButton.boundingBox()
  const add = await addButton.boundingBox()
  expect(row!.height).toBe(40)
  // 栏名和入口各占一行，文字不换行，两者之间仍留出空隙。
  expect(kit!.height).toBeLessThan(32)
  expect(add!.height).toBeLessThan(32)
  expect(add!.x - (kit!.x + kit!.width)).toBeGreaterThan(4)
})

test('技能页概况卡与筛选条的间距跟同一套节奏', async ({ page }) => {
  await page.goto('/skills', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.skills-inventory')
  const rows = await page.evaluate(() => {
    const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
    const round = (value: number) => Math.round(value * 10) / 10
    const name = getComputedStyle(document.querySelector('.skills-rail__head h1')!)
    return {
      headBottom: round(rect('.skills-rail__head').bottom),
      inventoryTop: round(rect('.skills-inventory').top),
      inventoryBottom: round(rect('.skills-inventory').bottom),
      filtersTop: round(rect('.capability-filters').top),
      nameSize: name.fontSize,
      nameWeight: name.fontWeight,
      nameSpacing: name.letterSpacing,
      nameLineHeight: name.lineHeight,
    }
  })
  // 技能页用 h1，全站 h1 的 32 像素、700 字重和负字距都要压掉，才和另两页同档。
  expect(rows.nameSize).toBe('13px')
  expect(rows.nameWeight).toBe('400')
  expect(rows.nameSpacing).toBe('normal')
  expect(rows.nameLineHeight).toBe('18.85px')
  expect(rows.inventoryTop - rows.headBottom).toBe(12)
  expect(rows.filtersTop - rows.inventoryBottom).toBe(12)
})

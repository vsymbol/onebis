import { expect, test, type Locator } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'
import { studioScrollKey } from '../../web/src/lib/scrollRestoration.ts'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'
import { settleAnimations, settleBox, settleLaunch, settleLayout } from './motion.ts'

test.describe.configure({ mode: 'serial' })
test.use({ viewport: THREE_PANE_VIEWPORT })

function cardOf(block: Locator) {
  return block.locator('xpath=ancestor::div[contains(@class,"body-card")][1]')
}

/** 按钮在格子里，或在该卡第一行。并进卡名后，不在 .body-block 内部。 */
async function blockTool(block: Locator, selector: string) {
  const local = block.locator(selector)
  if ((await local.count()) > 0) return local
  return cardOf(block).locator('.body-card-actions').locator(selector)
}

function rowCenter(box: { y: number; height: number }) {
  return box.y + box.height / 2
}

/** 正文窗口化后先按估算高度落位，滚到中部再等测量落定，避免点到移动中的工具条。 */
async function settleRow(row: Locator) {
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await expect(row).toBeInViewport()
  await settleBox(row)
}

/** 卡片工具条靠 dock-pop 入场；等动画真正结束再点，别让点击落在收尾中的节点上。 */
async function settleDock(row: Locator) {
  await settleAnimations(cardOf(row).locator('.body-card-toolbar > .body-card-actions'))
}

/** 悬浮后才出现卡片工具条，等过渡落定再点，别让点击落在过渡中的节点上。 */
async function hoverRow(row: Locator) {
  await settleRow(row)
  await row.locator('.body-field').hover()
  await settleDock(row)
}

/** 菜单右缘到最长一行文字右缘的空隙。固定最小宽度会把这里拉到一百像素以上。 */
async function menuTrailingSlack(menu: Locator) {
  return menu.evaluate((node) => {
    const box = node.getBoundingClientRect()
    const nodes = [...node.querySelectorAll<HTMLElement>('[role="menuitem"], [role="presentation"]')]
    let right = box.left
    for (const el of nodes) {
      const range = document.createRange()
      range.selectNodeContents(el)
      right = Math.max(right, range.getBoundingClientRect().right)
      range.detach()
    }
    return box.right - right
  })
}

test('正文可插入小标题，误删后可用 ⌘Z 撤回', { tag: '@smoke' }, async ({ page }) => {
  // 这条用例要核对工具条 dock-pop 动画时长，按默认动效偏好运行。
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const fixture = createStagedArticle('_studio-body-undo-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '撤销测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [{ type: 'paragraph', text: '只用于撤销测试。' }],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('撤销测试稿')
    const rows = page.locator('.body-card-list .body-block')
    await expect(rows).toHaveCount(1)

    const row = rows.first()
    await row.locator('.body-field').hover()
    const dock = cardOf(row).locator('.body-card-actions')
    await expect(dock).toHaveCSS('animation-name', 'dock-pop')
    await expect(dock).toHaveCSS('animation-duration', '0.35s')
    await settleAnimations(dock)
    const insert = await blockTool(row, '.body-insert')
    const convert = await blockTool(row, '.body-convert')
    const theme = await blockTool(row, '.body-theme')
    const remove = await blockTool(row, '.body-remove')
    const insertBox = await insert.boundingBox()
    const convertBox = await convert.boundingBox()
    const themeBox = await theme.boundingBox()
    const removeBox = await remove.boundingBox()
    expect(insertBox, '插入按钮应可见').toBeTruthy()
    expect(convertBox, '更换类型按钮应可见').toBeTruthy()
    expect(themeBox, '版式按钮应可见').toBeTruthy()
    expect(removeBox, '删除按钮应可见').toBeTruthy()
    await expect(insert).toHaveAccessibleName('在后面插入')
    await expect(convert).toHaveAccessibleName('更换类型')
    await expect(theme).toHaveAccessibleName('版式')
    await expect(remove).toHaveAccessibleName('删除')
    for (const button of [insert, convert, theme, remove]) {
      await expect(button).toHaveText('')
      await expect(button.locator('svg')).toBeVisible()
      expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      const box = await button.boundingBox()
      expect(Math.abs(rowCenter(box!) - rowCenter(insertBox!))).toBeLessThan(2)
    }
    expect(insertBox!.x).toBeLessThan(convertBox!.x)
    expect(convertBox!.x).toBeLessThan(themeBox!.x)
    expect(themeBox!.x).toBeLessThan(removeBox!.x)
    expect(insertBox!.height).toBe(themeBox!.height)
    const write = await blockTool(row, '.llm-write-trigger')
    const writeBox = await write.boundingBox()
    const fieldBox = await row.locator('.body-field textarea').boundingBox()
    const up = cardOf(row).locator('.body-card-actions').getByRole('button', { name: '上移', exact: true })
    const upBox = await up.boundingBox()
    expect(writeBox, '写稿应可见').toBeTruthy()
    expect(fieldBox, '正文格应可见').toBeTruthy()
    expect(upBox, '上移应可见').toBeTruthy()
    await expect(up).toBeDisabled()
    await up.locator('xpath=..').hover()
    await expect(page.getByRole('tooltip')).toHaveText('上移')
    expect(Math.abs(insertBox!.height - writeBox!.height)).toBeLessThan(1)
    expect(Math.abs(rowCenter(insertBox!) - rowCenter(themeBox!))).toBeLessThan(2)
    expect(Math.abs(rowCenter(insertBox!) - rowCenter(writeBox!))).toBeLessThan(2)
    expect(Math.abs(rowCenter(upBox!) - rowCenter(insertBox!))).toBeLessThan(2)
    expect(insertBox!.x).toBeLessThan(upBox!.x)
    expect(upBox!.x).toBeLessThan(themeBox!.x)
    expect(writeBox!.y + writeBox!.height).toBeLessThanOrEqual(fieldBox!.y)
    await expect(cardOf(row).locator('.body-theme')).toHaveCount(1)
    await expect(cardOf(row).locator('.body-convert')).toHaveCount(1)
    await expect(cardOf(row).locator('.body-remove')).toHaveCount(1)
    await expect(cardOf(row).locator('.body-more')).toHaveCount(0)
    await row.locator('.body-field').hover()
    await insert.click()
    const menu = page.getByRole('menu', { name: '插入' })
    await expect(menu.getByRole('menuitem', { name: '章节' }).locator('svg')).toBeVisible()
    // 顺序：最常用的段落第一，两级标题相邻且章节在前，分割线在代码后、配图收尾。
    await expect(menu.getByRole('menuitem')).toHaveCount(10)
    expect(await menu.locator('[role="menuitem"] span').allTextContents()).toEqual([
      '段落',
      '章节',
      '小标题',
      '名词',
      '引用',
      '步骤',
      '对照',
      '代码',
      '分割线',
      '配图',
    ])
    const iconXs = await menu.locator('[role="menuitem"] svg').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().x))
    const labelXs = await menu.locator('[role="menuitem"] span').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().x))
    expect(Math.max(...iconXs) - Math.min(...iconXs)).toBeLessThan(1)
    expect(Math.max(...labelXs) - Math.min(...labelXs)).toBeLessThan(1)
    await expect(menu.getByRole('menuitem', { name: '小标题' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: '名词' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: '对照' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: '场景' })).toHaveCount(0)
    await expect(menu.getByRole('menuitem', { name: '收束' })).toHaveCount(0)
    await expect(menu.getByRole('menuitem', { name: '分割线' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: '黑砖' })).toHaveCount(0)
    await expect(menu.getByRole('menuitem', { name: '黄砖' })).toHaveCount(0)
    await expect(menu.getByRole('menuitem', { name: '灰砖' })).toHaveCount(0)
    await expect(menu.getByRole('menuitem', { name: '删前与删后' })).toHaveCount(0)
    const lastItem = menu.getByRole('menuitem', { name: '配图' })
    await expect(lastItem).toBeVisible()
    const menuBox = await menu.boundingBox()
    const view = page.viewportSize()
    expect(menuBox, '插入菜单应完整落在视口内').toBeTruthy()
    expect(view).toBeTruthy()
    expect(menuBox!.y).toBeGreaterThanOrEqual(0)
    expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(view!.height)
    const lastBox = await lastItem.boundingBox()
    expect(lastBox, '最后一项应完整可见').toBeTruthy()
    expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(view!.height)
    const insertAfterOpen = await insert.boundingBox()
    expect(insertAfterOpen).toBeTruthy()
    expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(insertAfterOpen!.x + insertAfterOpen!.width + 8)
    expect(await menuTrailingSlack(menu), '插入菜单应贴着最长的一项').toBeLessThan(32)
    await page.screenshot({ path: 'test-results/body-module-menu.png' })
    await expect(menu.getByRole('menuitem', { name: '配图' })).toBeVisible()
    await menu.getByRole('menuitem', { name: '小标题' }).click()
    await expect(rows).toHaveCount(2)
    await expect(page.locator('.body-card-name').filter({ hasText: '小标题' })).toBeVisible()
    await expect(page.getByRole('button', { name: '撤销' })).toBeEnabled()

    await hoverRow(rows.first())
    const themeButton = await blockTool(rows.first(), '.body-theme')
    await themeButton.click()
    const themeMenu = page.locator('.body-theme-menu')
    const themeMenuBox = await themeMenu.boundingBox()
    const themeButtonBox = await themeButton.boundingBox()
    expect(themeMenuBox, '版式菜单应可见').toBeTruthy()
    expect(themeButtonBox, '版式按钮应可见').toBeTruthy()
    expect(themeMenuBox!.x + themeMenuBox!.width).toBeLessThanOrEqual(themeButtonBox!.x + themeButtonBox!.width + 8)
    await expect(themeMenu.getByRole('menuitem', { name: '黑砖' })).toBeDisabled()
    await expect(themeMenu.getByRole('menuitem', { name: '黄砖' })).toBeEnabled()
    await expect(themeMenu.getByRole('menuitem', { name: '灰砖' })).toBeDisabled()
    await expect(themeMenu.getByRole('menuitem', { name: '更换类型' })).toHaveCount(0)
    await expect(themeMenu.getByRole('menuitem', { name: '删除' })).toHaveCount(0)
    await expect(themeMenu.getByRole('menuitem', { name: '章节' })).toHaveCount(0)
    await expect(themeMenu.getByRole('menuitem', { name: '小标题' })).toHaveCount(0)
    expect(await menuTrailingSlack(themeMenu), '版式菜单应贴着最长的一项').toBeLessThan(32)
    await page.keyboard.press('Escape')
    await hoverRow(rows.first())
    await (await blockTool(rows.first(), '.body-remove')).click()
    await expect(rows).toHaveCount(1)
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(rows).toHaveCount(2)
    await expect(rows.first().locator('textarea.body-grow')).toHaveValue('只用于撤销测试。')
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(rows).toHaveCount(1)
    await page.getByRole('button', { name: '重做' }).click()
    await expect(rows).toHaveCount(2)

    await hoverRow(rows.first())
    await (await blockTool(rows.first(), '.body-insert')).click()
    await page.getByRole('menu', { name: '插入' }).getByRole('menuitem', { name: '引用' }).click()
    await expect(page.locator('.body-card-name').filter({ hasText: '引用' })).toBeVisible()
    await expect(rows).toHaveCount(3)
    await page.keyboard.press('Meta+z')
    await expect(rows).toHaveCount(2)
    await page.keyboard.press('Shift+Meta+z')
    await expect(rows).toHaveCount(3)
    await hoverRow(rows.nth(1))
    await (await blockTool(rows.nth(1), '.body-remove')).click()
    await expect(rows).toHaveCount(2)
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(rows).toHaveCount(3)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('正文按组上移下移，预览和章节跟着换，撤销能回到原位', async ({ page }) => {
  const fixture = createStagedArticle('_studio-body-move-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '移动测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [
          { type: 'section', no: '01', title: '先写代价' },
          { type: 'paragraph', text: '甲段。' },
          { type: 'paragraph', text: '乙段。' },
          { type: 'steps', items: ['先听完', '再开口'] },
          { type: 'figure', file: 'a.jpg', script: '', caption: '一张图' },
          { type: 'section', no: '02', title: '再写机制' },
        ],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('移动测试稿')
    const listToggle = page.getByRole('button', { name: '稿件列表' })
    const closeList = page.getByRole('button', { name: '收起稿件列表' })
    if (await listToggle.isVisible()) await listToggle.click()
    const outline = page.getByRole('list', { name: '目录' })
    const chapters = outline.getByRole('button').filter({ hasText: /先写代价|再写机制/ })
    await expect(chapters).toHaveText(['01先写代价', '02再写机制'])
    if (await closeList.isVisible()) await closeList.click()
    await expect(page.getByRole('button', { name: '上移', exact: true })).toHaveCount(7)
    for (const name of ['标题', '摘要', '封面']) {
      const card = page.locator('.body-card-name', { hasText: name }).locator('xpath=ancestor::div[contains(@class,"body-card")][1]')
      await expect(card.getByRole('button', { name: '上移', exact: true })).toHaveCount(0)
    }
    const paragraphCard = page.locator('.body-card').filter({ has: page.locator('[data-edit="1"]') })
    const nextParagraph = page.locator('.body-card').filter({ has: page.locator('[data-edit="2"]') })
    await expect(paragraphCard.locator('.body-card-actions').getByRole('button', { name: '上移', exact: true })).toHaveCount(1)
    await expect(paragraphCard.locator('[data-edit="2"]')).toHaveCount(0)
    await expect(nextParagraph.locator('.body-card-actions').getByRole('button', { name: '上移', exact: true })).toHaveCount(1)
    await expect(page.locator('.body-block').filter({ has: page.locator('[data-edit="3.i1"]') }).getByRole('button', { name: '上移', exact: true })).toBeEnabled()
    const firstCard = page.locator('.body-card').filter({ has: page.locator('[data-edit="0"]') })
    const lastCard = page.locator('.body-card').filter({ has: page.locator('[data-edit="5"]') })
    await expect(firstCard.locator('.body-card-actions').getByRole('button', { name: '上移', exact: true })).toBeDisabled()
    await expect(lastCard.locator('.body-card-actions').getByRole('button', { name: '下移', exact: true })).toBeDisabled()
    await firstCard.hover()
    await settleAnimations(firstCard.locator('.body-card-actions'))
    const upBox = await firstCard.locator('.body-card-actions').getByRole('button', { name: '上移', exact: true }).boundingBox()
    const downBox = await firstCard.locator('.body-card-actions').getByRole('button', { name: '下移', exact: true }).boundingBox()
    const insertBox = await blockTool(
      page.locator('[data-edit="0"]').locator('xpath=ancestor::div[contains(@class,"body-block")][1]'),
      '.body-insert',
    ).then((locator) => locator.boundingBox())
    expect(upBox && downBox && insertBox).toBeTruthy()
    expect(insertBox!.x).toBeLessThan(upBox!.x)
    expect(upBox!.x).toBeLessThan(downBox!.x)
    expect(Math.abs(upBox!.y - downBox!.y)).toBeLessThan(2)
    expect(Math.abs(rowCenter(upBox!) - rowCenter(insertBox!))).toBeLessThan(2)

    await paragraphCard.hover()
    await paragraphCard.locator('.body-card-actions').getByRole('button', { name: '下移', exact: true }).click()
    await expect(page.locator('[data-edit="1"]')).toHaveValue('乙段。')
    await expect(page.locator('[data-edit="2"]')).toHaveValue('甲段。')
    await expect(page.locator('[data-edit="3.i0"]')).toHaveValue('先听完')
    await expect(page.locator('[data-preview="1"]')).toContainText('乙段。')
    await expect(page.locator('[data-preview="2"]')).toContainText('甲段。')
    await expect(page.locator('[data-edit="2"]')).toBeFocused()
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(page.locator('[data-edit="1"]')).toHaveValue('甲段。')
    await expect(page.locator('[data-edit="2"]')).toHaveValue('乙段。')
    await expect(page.locator('[data-edit="3.i0"]')).toHaveValue('先听完')
    await page.getByRole('button', { name: '重做' }).click()
    await expect(page.locator('[data-edit="2"]')).toHaveValue('甲段。')
    await page.getByRole('button', { name: '撤销' }).click()

    for (let step = 0; step < 5; step++) {
      const row = page.locator('.body-block').filter({ has: page.locator('textarea.body-grow', { hasText: '再写机制' }) })
      await row.hover()
      const onRow = row.getByRole('button', { name: '上移', exact: true })
      if (await onRow.count()) await onRow.click()
      else {
        await page
          .locator('.body-card')
          .filter({ has: row })
          .locator('.body-card-actions')
          .getByRole('button', { name: '上移', exact: true })
          .click()
      }
    }
    if (await listToggle.isVisible()) await listToggle.click()
    await expect(chapters).toHaveText(['02再写机制', '01先写代价'])
    await expect(page.locator('[data-preview="0"]')).toContainText('再写机制')
    if (await closeList.isVisible()) await closeList.click()
    await page.getByRole('button', { name: '撤销' }).click()
    if (await listToggle.isVisible()) await listToggle.click()
    await expect(chapters).toHaveText(['01先写代价', '02再写机制'])
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('标题和摘要进入同一条撤销序列', async ({ page }) => {
  const fixture = createStagedArticle('_studio-head-undo-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '原标题',
        digest: '原摘要',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [{ type: 'paragraph', text: '正文。' }],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('原标题')
    const digestCard = page.locator('.body-card').filter({ has: page.getByRole('textbox', { name: '摘要', exact: true }) })
    await expect(digestCard.locator('.body-card-name .body-stats')).toHaveText('3 / 120')
    await page.locator('[data-edit="head.title"]').fill('改过的标题')
    await expect(page.getByRole('button', { name: '撤销' })).toBeEnabled()
    await page.locator('[data-edit="head.title"]').blur()
    await page.locator('[data-edit="head.digest"]').fill('改过的摘要')
    await expect(page.locator('[data-edit="head.digest"]')).toHaveValue('改过的摘要')
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(page.locator('[data-edit="head.digest"]')).toHaveValue('原摘要')
    await expect(page.locator('.ship-title')).toHaveValue('改过的标题')
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(page.locator('.ship-title')).toHaveValue('原标题')
    await page.getByRole('button', { name: '重做' }).click()
    await expect(page.locator('.ship-title')).toHaveValue('改过的标题')
    // 撤销结果可能与服务端基线相同，队列会合并成空保存。最后制造一次必定发生的写入，
    // 用它的成功响应确认此前排队的保存均已结束，再关页删除临时稿件。
    const digest = page.locator('[data-edit="head.digest"]')
    const flushed = page.waitForResponse(async (res) =>
      res.request().method() === 'PATCH' && res.ok() && res.request().postDataJSON()?.digest === '清理前落盘',
    )
    await digest.fill('清理前落盘')
    await digest.blur()
    await flushed
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('块名、计数和锁图标不挤偏左页边的同一条右缘', async ({ page }) => {
  const fixture = createStagedArticle('_studio-gutter-align-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '块名对齐测试稿',
        digest: '用来查看计数的摘要',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [
          { type: 'heading', text: '一级小标题' },
          { type: 'paragraph', text: '第一段正文。' },
          { type: 'quote', text: '引用正文。' },
        ],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('块名对齐测试稿')
    const rows = await page.evaluate(() => {
      const textRight = (el: Element) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        const right = range.getBoundingClientRect().right
        range.detach()
        return right
      }
      return [...document.querySelectorAll('.ship-scroll .body-card-name, .ship-scroll .publish-info-title, .ship-scroll .body-prose-rule')].map((node) => {
        const name = node.querySelector('.body-card-name-line > span') ?? node
        const count = node.querySelector('.body-stats')
        return {
          name: name.textContent?.trim() ?? '',
          nameRight: textRight(name),
          countRight: count ? textRight(count) : null,
        }
      })
    })
    expect(rows.map((row) => row.name)).toEqual(expect.arrayContaining(['标题', '正文', '小标题', '段落', '引用', '摘要', '封面']))
    const edge = rows.find((row) => row.name === '段落')!.nameRight
    for (const row of rows) {
      expect(Math.abs(row.nameRight - edge), row.name).toBeLessThanOrEqual(1)
      if (row.countRight !== null) expect(Math.abs(row.countRight - edge), `${row.name}计数`).toBeLessThanOrEqual(1)
    }

    // 锁图标只在指向时浮在块名左侧：块名右缘不动，也不会把文字往左挤。
    const titleCard = page.locator('.body-card').filter({ has: page.locator('.ship-title') })
    const titleName = titleCard.locator('.body-card-name-line > span').first()
    const restBox = await titleName.boundingBox()
    await titleCard.hover()
    await settleAnimations(titleCard.locator('.body-card-lock'))
    const hoverBox = await titleName.boundingBox()
    expect(Math.abs(hoverBox!.x - restBox!.x)).toBeLessThanOrEqual(0.5)
    const lockBox = await titleCard.locator('.body-card-lock').boundingBox()
    expect(lockBox).toBeTruthy()
    expect(lockBox!.x + lockBox!.width).toBeLessThanOrEqual(hoverBox!.x)
    await expect(titleCard.locator('.body-card-lock')).toHaveCSS('opacity', '1')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('刷新后回到同一篇稿件的编辑位置', async ({ page }) => {
  const fixture = createStagedArticle('_studio-scroll-restore-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '位置恢复测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: Array.from({ length: 30 }, (_, index) => ({
          type: 'paragraph',
          text: `用于撑开编辑区的第 ${index + 1} 段。`,
        })),
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('位置恢复测试稿')
    const scroll = page.locator('.ship-scroll')
    const savedTop = await scroll.evaluate((el) => {
      el.scrollTop = Math.min(900, el.scrollHeight - el.clientHeight)
      return el.scrollTop
    })
    expect(savedTop).toBeGreaterThan(0)
    const markKey = `${studioScrollKey('wechat-article', fixture.id)}:body`
    const readMark = () => page.evaluate((key) => {
      const raw = sessionStorage.getItem(key)
      return raw ? JSON.parse(raw) as { index: number; offset: number } : null
    }, markKey)
    await expect.poll(readMark).not.toBeNull()

    await page.reload()
    await expect(page.locator('.ship-title')).toHaveValue('位置恢复测试稿')
    await expect(page.locator('.body-card-slot').first()).toBeAttached()
    await expect.poll(async () => {
      const first = await readMark()
      await settleLayout(page)
      const second = await readMark()
      return first !== null && second !== null && first.index === second.index && Math.abs(first.offset - second.offset) <= 1
    }).toBe(true)
    const mark = await readMark()
    expect(mark).not.toBeNull()

    await page.reload()
    await expect(page.locator('.ship-title')).toHaveValue('位置恢复测试稿')
    const restoredSlot = page.locator(`.body-card-slot[data-index="${mark!.index}"]`)
    await expect(restoredSlot).toBeAttached({ timeout: 15000 })
    await expect
      .poll(() => restoredSlot.evaluate((slot, scroller) => {
        const el = document.querySelector(scroller)
        if (!(el instanceof HTMLElement)) return Number.NaN
        return Math.abs(slot.getBoundingClientRect().top - el.getBoundingClientRect().top)
      }, '.ship-scroll'))
      .toBeLessThanOrEqual(Math.abs(mark!.offset) + 4)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('保存后 toast 只报字段名，顶栏只说保存中或已保存', async ({ page }) => {
  const fixture = createStagedArticle('_studio-save-toast-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '保存提示测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [{ type: 'paragraph', text: '原段落。' }],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    const field = page.locator('[data-edit="0"]')
    await field.fill('拒审带来返工，迫使开发者在客户端自己消化。')
    await field.blur()
    const toast = page.getByText('已保存 · 段落', { exact: true })
    await expect(toast).toBeVisible()
    await expect(page.locator('.studio-toast-viewport')).not.toContainText('拒审')
    await expect(page.locator('.ship-save-chip')).toHaveText(/^(保存中|已保存)$/)
    await expect(page.locator('.ship-save-chip')).not.toContainText('拒审')
    const stageControl = page.locator('.ship-head').getByRole('combobox', { name: /^阶段 / })
    const copyControl = page.locator('.ship-head').getByRole('button', { name: '复制全文' })
    await expect.poll(() => page.evaluate(() => {
      const stage = document.querySelector('.ship-head-stage [role="combobox"]')
      const copy = [...document.querySelectorAll('.ship-head-primary button')].find((button) => button.textContent?.includes('复制全文'))
      if (!(stage instanceof HTMLElement) || !(copy instanceof HTMLElement)) return false
      const visible = (element: HTMLElement) => {
        const rect = element.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden'
      }
      return visible(stage) && visible(copy)
    })).toBe(true)
    let stageBox: Awaited<ReturnType<typeof stageControl.boundingBox>> = null
    let copyBox: Awaited<ReturnType<typeof copyControl.boundingBox>> = null
    await expect.poll(async () => {
      stageBox = await stageControl.boundingBox()
      copyBox = await copyControl.boundingBox()
      return Boolean(stageBox && copyBox)
    }).toBe(true)
    expect(stageBox!.height).toBeGreaterThanOrEqual(28)
    expect(stageBox!.height).toBeLessThanOrEqual(32)
    expect(copyBox!.height).toBeGreaterThanOrEqual(28)
    expect(copyBox!.height).toBeLessThanOrEqual(32)
    const combo = page.locator('.ship-head').getByRole('combobox', { name: /^阶段 / })
    await combo.click()
    const menu = page.locator('.status-picker-menu')
    await expect(menu).toBeVisible()
    // 菜单从 0.96 倍缩放长出，等动画结束再量宽度，避免量到入场中间帧。
    await expect
      .poll(async () => {
        const box = await menu.boundingBox()
        return box ? Math.abs(box.width - stageBox!.width) : Number.POSITIVE_INFINITY
      })
      .toBeLessThan(1.5)
    await page.keyboard.press('Escape')
    const bar = await page.evaluate(() => {
      const head = document.querySelector('.ship-head')
      const center = document.querySelector('.ship-head-center')
      if (!(head instanceof HTMLElement)) return null
      const headBox = head.getBoundingClientRect()
      const centerBox = center instanceof HTMLElement ? center.getBoundingClientRect() : null
      const mid = headBox.left + headBox.width / 2
      return {
        width: headBox.width,
        folded: head.classList.contains('is-folded'),
        centerDelta: centerBox ? Math.abs(centerBox.left + centerBox.width / 2 - mid) : null,
      }
    })
    expect(bar?.folded).toBe(false)
    expect(bar?.centerDelta ?? 99).toBeLessThan(2)
    await page.locator('.ship-head-more').getByRole('button', { name: '更多' }).click()
    await expect(page.getByRole('menuitem', { name: '删除稿件' })).toBeVisible()
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('章节序号输入框不占满整行', async ({ page }) => {
  const fixture = createStagedArticle('_studio-body-section-layout-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '章节排版测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [{ type: 'section', no: '02', title: '隐私声明，三处必须是同一套事实' }],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    const index = page.locator('.body-index-input')
    const title = page.locator('textarea.body-grow[data-edit="0"]')
    await expect(index).toHaveValue('02')
    await expect(title).toHaveValue('隐私声明，三处必须是同一套事实')
    const indexBox = await index.boundingBox()
    const titleBox = await title.boundingBox()
    const cardBox = await index.locator('xpath=ancestor::div[contains(@class,"body-card")][1]').boundingBox()
    expect(indexBox, '序号框应可见').toBeTruthy()
    expect(titleBox, '标题框应可见').toBeTruthy()
    expect(cardBox, '卡片应可见').toBeTruthy()
    expect(indexBox!.width).toBeLessThan(60)
    expect(titleBox!.width).toBeGreaterThan(indexBox!.width)
    expect(indexBox!.x).toBeLessThan(titleBox!.x)
    // 序号从正文左缘起笔，标题跟在 8 像素之后，不预留固定序号列。
    expect(indexBox!.x).toBeCloseTo(cardBox!.x + 16, 0)
    expect(titleBox!.x - (indexBox!.x + indexBox!.width)).toBeCloseTo(8, 0)
    await expect(index).toHaveCSS('text-align', 'start')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('章节没填序号时标题和段落同起一条正文线，悬停才露出序号入口', async ({ page }) => {
  const fixture = createStagedArticle('_studio-body-section-number-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '章节序号留白测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [
          { type: 'section', no: '', title: '没有序号的章节标题' },
          { type: 'paragraph', text: '正文段落。' },
        ],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    const section = page.locator('.body-card[data-kind="section"]')
    const title = section.locator('textarea.body-grow')
    const paragraph = page.locator('.body-card[data-kind="paragraph"] textarea.body-grow')
    const index = section.locator('.body-index-input')
    await expect(title).toHaveValue('没有序号的章节标题')
    await expect(index).toHaveAttribute('placeholder', '#')
    const cardBox = await section.boundingBox()
    const titleBox = await title.boundingBox()
    const paragraphBox = await paragraph.boundingBox()
    expect(cardBox, '章节卡应可见').toBeTruthy()
    expect(titleBox, '章节标题应可见').toBeTruthy()
    expect(paragraphBox, '段落应可见').toBeTruthy()
    // 没有序号时输入框不占行宽：章节标题与段落文字从同一条正文线起笔。
    expect(titleBox!.x).toBeCloseTo(cardBox!.x + 16, 0)
    expect(titleBox!.x).toBeCloseTo(paragraphBox!.x, 0)
    // 空序号收进卡片左内边距，平时隐形，悬停卡片才显形。
    const ghost = await index.boundingBox()
    expect(ghost, '序号入口应在卡片内').toBeTruthy()
    expect(ghost!.x).toBeCloseTo(cardBox!.x, 0)
    await expect(index).toHaveCSS('opacity', '0')
    await section.hover()
    await expect(index).toHaveCSS('opacity', '1')
    await index.click()
    await expect(index).toBeFocused()
    await expect(index).toHaveCSS('position', 'static')
    await page.keyboard.type('02')
    await expect(index).toHaveValue('02')
    const typedTitle = await title.boundingBox()
    const typedIndex = await index.boundingBox()
    expect(typedTitle!.x - (typedIndex!.x + typedIndex!.width)).toBeCloseTo(8, 0)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

const MOVE_FIXTURE = {
  id: '',
  title: '拖拽测试稿',
  status: 'draft',
  cover: { art: 'cover.png' },
  blocks: [
    { type: 'section', no: '01', title: '先写代价' },
    { type: 'paragraph', text: '甲段。' },
    { type: 'paragraph', text: '乙段。' },
    { type: 'steps', items: ['先听完', '再开口'] },
    { type: 'section', no: '02', title: '再写机制' },
  ],
}

async function openMoveFixture(page: import('@playwright/test').Page) {
  const fixture = createStagedArticle('_studio-body-drag-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify({ ...MOVE_FIXTURE, id: fixture.id }, null, 2)}\n`,
  )
  await page.goto(`/wechat/articles/${fixture.id}`)
  await expect(page.locator('.ship-title')).toHaveValue('拖拽测试稿')
  return fixture
}

test('拖拽把手整组搬移，预览跟随，撤销能回到原位', async ({ page }) => {
  const fixture = await openMoveFixture(page)
  try {
    const paraCard = page.locator('.body-card').filter({ has: page.locator('[data-edit="1"]') })
    const stepsCard = page.locator('.body-card').filter({ has: page.locator('[data-edit="3.i0"]') })
    const handle = paraCard.locator('.body-card-name .body-drag')
    await expect(handle).toBeAttached()
    // 把把手滚到容器顶部留边，落点卡随文在下方进入视口
    await handle.evaluate((el) => {
      const scroller = el.closest('.ship-scroll')
      if (!scroller) return
      const box = el.getBoundingClientRect()
      const view = scroller.getBoundingClientRect()
      scroller.scrollTop += box.top - (view.top + 24)
    })
    await expect(handle).toBeInViewport()
    await expect(stepsCard).toBeInViewport()
    await paraCard.hover()
    const hitOk = await handle.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return hit instanceof Node && (el === hit || el.contains(hit))
    })
    expect(hitOk, '把手应可被指针命中').toBe(true)
    const from = await handle.boundingBox()
    const to = await stepsCard.boundingBox()
    expect(from && to).toBeTruthy()
    await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2)
    await page.mouse.down()
    await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 10 })
    await page.mouse.up()
    await expect(page.locator('[data-edit="1"]')).toHaveValue('乙段。')
    await expect(page.locator('[data-edit="2.i0"]')).toHaveValue('先听完')
    await expect(page.locator('[data-edit="3"]')).toHaveValue('甲段。')
    await expect(page.locator('[data-preview="3"]')).toContainText('甲段。')
    await expect(page.locator('[data-edit="3"]')).toBeFocused()
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(page.locator('[data-edit="1"]')).toHaveValue('甲段。')
    await expect(page.locator('[data-edit="3.i0"]')).toHaveValue('先听完')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('⌃⇧↑ 移动当前卡片，⌘Z 撤回', async ({ page }) => {
  const fixture = await openMoveFixture(page)
  try {
    await page.locator('[data-edit="2"]').click()
    await page.keyboard.press('Control+Shift+ArrowUp')
    await expect(page.locator('[data-edit="0"]')).toHaveValue('先写代价')
    await expect(page.locator('[data-edit="1"]')).toHaveValue('乙段。')
    await expect(page.locator('[data-edit="2"]')).toHaveValue('甲段。')
    await expect(page.locator('[data-edit="1"]')).toBeFocused()
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(page.locator('[data-edit="1"]')).toHaveValue('甲段。')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('插入菜单可以插入分割线，撤销后撤回', async ({ page }) => {
  const fixture = createStagedArticle('_studio-body-divider-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '分割线测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [{ type: 'paragraph', text: '分割线上方。' }],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('分割线测试稿')
    const row = page.locator('.body-card-list .body-block').first()
    await row.locator('.body-field').hover()
    await (await blockTool(row, '.body-insert')).click()
    const menu = page.getByRole('menu', { name: '插入' })
    await expect(menu.getByRole('menuitem', { name: '分割线' }).locator('svg')).toBeVisible()
    await menu.getByRole('menuitem', { name: '分割线' }).click()
    await expect(page.locator('.body-divider')).toBeVisible()
    await expect(page.locator('.body-card-name').filter({ hasText: '分割线' })).toBeVisible()
    await expect(page.locator('.pane-preview hr')).toHaveCount(1)
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(page.locator('.body-divider')).toHaveCount(0)
    await expect(page.locator('.pane-preview hr')).toHaveCount(0)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('段落「转为」小标题保留文字，撤销换回', async ({ page }) => {
  const fixture = createStagedArticle('_studio-body-convert-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '转为测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [
          { type: 'paragraph', text: '甲段。' },
          { type: 'paragraph', text: '乙段。' },
        ],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('转为测试稿')
    const row = page.locator('.body-card-list .body-block').first()
    await row.locator('.body-field').hover()
    const convertButton = await blockTool(row, '.body-convert')
    await convertButton.hover()
    // 悬浮工具条按钮和菜单行共用外描轮廓悬停：只描 2 像素外框，不铺底色。
    await expect.poll(async () => convertButton.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none')
    expect(await convertButton.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
    await convertButton.click()
    const menu = page.getByRole('menu', { name: '更换类型' })
    const headingItem = menu.getByRole('menuitem', { name: '小标题' })
    await expect(headingItem.locator('svg')).toBeVisible()
    await headingItem.hover()
    await expect.poll(async () => headingItem.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none')
    expect(await headingItem.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
    const current = menu.getByRole('menuitem', { name: '段落' })
    await expect(current).toHaveAttribute('aria-checked', 'true')
    await expect(current.locator('.menu-check')).toBeVisible()
    await expect(menu.getByRole('menuitem')).toHaveCount(8)
    expect(await menu.locator('[role="menuitem"] span').allTextContents()).toEqual([
      '段落',
      '章节',
      '小标题',
      '名词',
      '引用',
      '步骤',
      '对照',
      '代码',
    ])
    await expect(menu.getByRole('menuitem', { name: '配图' })).toHaveCount(0)
    await expect(menu.getByRole('menuitem', { name: '分割线' })).toHaveCount(0)
    await expect(menu.getByText('更换类型', { exact: true })).toHaveCount(0)
    await menu.getByRole('menuitem', { name: '小标题' }).click()
    await expect(page.locator('.body-card-name').filter({ hasText: '小标题' })).toBeVisible()
    await expect(page.locator('[data-edit="0"]')).toHaveValue('甲段。')
    await page.getByRole('button', { name: '撤销' }).click()
    await expect(page.locator('.body-card-name').filter({ hasText: /^段落$/ })).toHaveCount(2)
    await expect(page.locator('[data-edit="0"]')).toHaveValue('甲段。')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('步骤每行工具条一致，列表样式在工具条里切换，选中项只显示勾', async ({ page }) => {
  const fixture = createStagedArticle('_studio-body-list-style-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '列表样式测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [{ type: 'steps', items: ['先听完', '再开口'] }],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('列表样式测试稿')
    const card = page.locator('.body-card[data-kind="steps"]')
    await expect(card).toHaveCount(1)
    await expect(card.locator('.body-card-foot')).toContainText('添加一项')
    await expect(card.locator('.body-card-foot')).not.toContainText('有序')
    await expect(card.locator('.body-card-foot')).not.toContainText('无序')
    await expect(card.locator('.body-index').first()).toHaveText('1')

    const row1 = card.locator('.body-block').nth(0)
    const row2 = card.locator('.body-block').nth(1)
    const labels = (buttons: Locator) =>
      buttons.evaluateAll((els) => els.map((el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()))
    const firstTools = await labels(card.locator('.body-card-toolbar .body-tools button'))
    const secondTools = await labels(row2.locator(':scope > .body-card-actions .body-tools button'))
    expect(firstTools).toEqual(['拖动排序', '写稿', '在后面插入', '上移', '下移', '列表样式', '更换类型', '删除'])
    // 拖拽手柄属于整张卡，只在卡首出现；其余行操作在同一张卡的每一行都一致。
    expect(secondTools).toEqual(['写稿', '在后面插入', '上移', '下移', '列表样式', '更换类型', '删除'])

    // 同一张卡的第二行也能直接更换和删除，步骤没有「更多」菜单。
    await row2.locator('.body-field').hover()
    await expect(row2.locator(':scope > .body-card-actions .body-theme')).toHaveCount(0)
    await expect(row2.locator(':scope > .body-card-actions .body-copy-image')).toHaveCount(0)
    await expect(row2.locator(':scope > .body-card-actions .body-remove')).toBeVisible()
    await row2.locator(':scope > .body-card-actions .body-convert').click()
    const convertMenu = page.getByRole('menu', { name: '更换类型' })
    await expect(convertMenu.getByRole('menuitem', { name: '小标题' })).toBeVisible()
    const currentKind = convertMenu.getByRole('menuitem', { name: '步骤' })
    await expect(currentKind).toHaveAttribute('aria-checked', 'true')
    await expect(currentKind.locator('.menu-check')).toBeVisible()
    await expect(convertMenu.getByRole('menuitem')).toHaveCount(8)
    await page.keyboard.press('Escape')

    await row1.locator('textarea').click()
    await card.locator('.body-card-toolbar .body-list-style').click()
    const menu = page.getByRole('menu', { name: '列表样式' })
    const ordered = menu.getByRole('menuitem', { name: '有序' })
    const unordered = menu.getByRole('menuitem', { name: '无序' })
    await expect(ordered).toHaveAttribute('aria-checked', 'true')
    await expect(unordered).toHaveAttribute('aria-checked', 'false')
    await expect(ordered.locator('.menu-check')).toBeVisible()
    await expect(ordered).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    const checkGap = await ordered.evaluate((node) => {
      const label = node.querySelector('span')!.getBoundingClientRect()
      const check = node.querySelector('.menu-check')!.getBoundingClientRect()
      return check.left - label.right
    })
    expect(checkGap).toBeLessThanOrEqual(10)

    await unordered.click()
    await expect(card.locator('.body-index').first()).toHaveText('•')

    await row1.locator('.body-field').hover()
    await card.locator('.body-card-toolbar .body-list-style').click()
    await expect(menu.getByRole('menuitem', { name: '有序' })).toHaveAttribute('aria-checked', 'false')
    await expect(menu.getByRole('menuitem', { name: '无序' })).toHaveAttribute('aria-checked', 'true')
    await menu.getByRole('menuitem', { name: '有序' }).click()
    await expect(card.locator('.body-index').first()).toHaveText('1')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('输入停顿后自动保存：芯片变已保存，不弹 toast', { tag: '@smoke' }, async ({ page }) => {
  const fixture = createStagedArticle('_studio-autosave-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '自动保存测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [{ type: 'paragraph', text: '原段落。' }],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('自动保存测试稿')
    const field = page.locator('[data-edit="0"]')
    const saved = page.waitForResponse((res) => res.request().method() === 'PATCH' && res.ok())
    await field.fill('输入停顿后这句话自动落盘。')
    await saved
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
    await expect(page.locator('.studio-toast-viewport')).not.toContainText('输入停顿后这句话自动落盘')
    await field.blur()
    await expect(page.locator('.studio-toast-viewport')).not.toContainText('输入停顿后这句话自动落盘')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('章节目录随滚动高亮当前节，文末显示全文统计', async ({ page }) => {
  const fixture = createStagedArticle('_studio-section-spy-e2e')
  const filler = Array.from({ length: 10 }, (_, index) => ({
    type: 'paragraph',
    text: `第一章用来撑出滚动高度的第 ${index + 1} 段。`,
  }))
  const filler2 = Array.from({ length: 10 }, (_, index) => ({
    type: 'paragraph',
    text: `第二章用来撑出滚动高度的第 ${index + 1} 段。`,
  }))
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '章节跟随测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [
          { type: 'section', no: '01', title: '先写代价' },
          ...filler,
          { type: 'section', no: '02', title: '再写机制' },
          ...filler2,
        ],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('章节跟随测试稿')
    const listToggle = page.getByRole('button', { name: '稿件列表' })
    if (await listToggle.isVisible()) await listToggle.click()
    await expect(page.locator('.ship-statusbar [data-body-stats]')).toContainText('字')
    await expect(page.locator('.ship-statusbar [data-body-stats]')).toContainText('约')
    const outline = page.getByRole('list', { name: '目录' })
    const chapter1 = outline.getByRole('button', { name: /先写代价/ })
    const chapter2 = outline.getByRole('button', { name: /再写机制/ })
    await expect(chapter1).toHaveText('01先写代价')
    await expect(chapter2).toHaveText('02再写机制')
    // 开头是标题、封面和正文分节，摘要与发布信息排在正文之后，还没滚进任何章节
    await expect(chapter1).not.toHaveClass(/is-current/)
    await expect(chapter2).not.toHaveClass(/is-current/)
    const scroll = page.locator('.ship-scroll')
    await page.locator('[data-edit="0"]').evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await expect(chapter1).toHaveClass(/is-current/)
    await expect(chapter2).not.toHaveClass(/is-current/)
    await page.locator('[data-edit]').evaluateAll((els) => {
      const hit = els.find((el) => el instanceof HTMLTextAreaElement && el.value === '再写机制')
      hit?.scrollIntoView({ block: 'start' })
    })
    await expect(chapter2).toHaveClass(/is-current/)
    await expect(chapter1).not.toHaveClass(/is-current/)
    // 文末是发布记录。滚到底时，阅读线落在这一节。
    await scroll.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await expect(outline.getByRole('button', { name: '发布记录' })).toHaveClass(/is-current/)
    await expect(chapter2).not.toHaveClass(/is-current/)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('正文栏不因禁用词标检查点', async ({ page }) => {
  const fixture = createStagedArticle('_studio-inline-issue-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '内联标卡测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [
          { type: 'paragraph', text: '这一段没有问题。' },
          { type: 'paragraph', text: '这一段提到赋能发挥。' },
        ],
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('内联标卡测试稿')
    await expect(page.getByRole('button', { name: /赋能/ })).toHaveCount(0)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('中栏滚动带动右栏，右栏滚动不带动中栏', async ({ page }) => {
  await page.setViewportSize({ width: 1716, height: 900 })
  const fixture = createStagedArticle('_studio-scroll-follow-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '滚动跟随测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: Array.from({ length: 24 }, (_, index) => ({
          type: 'paragraph',
          text: `用于撑开编辑区和预览的第 ${index + 1} 段。这一句写长一点，让两边都需要滚动。`,
        })),
      },
      null,
      2,
    )}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('滚动跟随测试稿')
    await expect(page.locator('.device-screen')).toBeVisible()
    await settleLaunch(page)
    const gap = () =>
      page.evaluate(() => {
        const scroller = document.querySelector('.ship-scroll')
        const screen = document.querySelector('.device-screen-content')
        if (!(scroller instanceof HTMLElement) || !(screen instanceof HTMLElement)) return null
        const edge = scroller.getBoundingClientRect().top
        const fields = [...scroller.querySelectorAll('[data-edit]')].filter(
          (el): el is HTMLElement => el instanceof HTMLElement && el.getClientRects().length > 0,
        )
        let hit: HTMLElement | null = null
        for (const field of fields) {
          const box = field.getBoundingClientRect()
          if (box.bottom <= edge + 1) continue
          if (box.top > edge + 1) {
            hit = hit ?? field
            break
          }
          hit = field
        }
        if (!hit) return null
        const anchor = hit.getAttribute('data-edit') ?? ''
        const preview = screen.querySelector(`[data-preview="${CSS.escape(anchor)}"]`)
        if (!(preview instanceof HTMLElement)) return null
        const card = hit.closest('.body-card')
        const source =
          card instanceof HTMLElement && card.getBoundingClientRect().top >= edge - 1
            ? card
            : (hit.closest('.body-block') ?? hit)
        const bar = screen.closest('.device-screen')?.querySelector(':scope > .device-switch')
        const limit = bar instanceof HTMLElement ? bar.getBoundingClientRect().bottom : source.getBoundingClientRect().top
        return {
          anchor,
          gap: Math.abs(preview.getBoundingClientRect().top - Math.max(source.getBoundingClientRect().top, limit)),
          editor: scroller.scrollTop,
          preview: screen.scrollTop,
        }
      })

    const scroll = page.locator('.ship-scroll')
    const moved = await scroll.evaluate((el) => {
      el.scrollTop = Math.min(720, el.scrollHeight - el.clientHeight)
      return el.scrollTop
    })
    expect(moved).toBeGreaterThan(200)
    await expect.poll(async () => (await gap())?.gap ?? 99).toBeLessThan(3)
    const followed = await gap()
    expect(followed?.preview).toBeGreaterThan(0)
    await expect(page.locator('.pane-preview [data-focused]')).toHaveCount(0)

    const editorTop = followed?.editor ?? 0
    const screen = page.locator('.device-screen-content')
    const previewMoved = await screen.evaluate((el) => {
      const before = el.scrollTop
      el.scrollTop = Math.max(0, before - 160)
      return Math.abs(el.scrollTop - before)
    })
    expect(previewMoved).toBeGreaterThan(40)
    await settleLayout(page)
    expect(await scroll.evaluate((el) => el.scrollTop)).toBe(editorTop)

    const lockedAnchor = await scroll.evaluate((el) => {
      const edge = el.getBoundingClientRect().top
      const field = [...el.querySelectorAll<HTMLElement>('[data-edit]')].find((item) => {
        const box = item.getBoundingClientRect()
        return box.top - edge >= 90 && box.top - edge <= 180
      })
      return field?.getAttribute('data-edit') ?? ''
    })
    expect(lockedAnchor).not.toBe('')
    const locked = page.locator(`.ship-scroll [data-edit="${lockedAnchor}"]`)
    await locked.click()
    await expect(page.locator(`.device-screen [data-preview="${lockedAnchor}"][data-focused]`)).toBeVisible()
    // 用户滚动接管后，聚焦字段还在编辑区里、上沿已经换成上一个字段，右栏仍对齐当前聚焦字段。
    const box = await scroll.boundingBox()
    if (!box) throw new Error('没有中栏滚动区')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 40)
    await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(editorTop + 20)
    const lockedGap = () =>
      page.evaluate((anchor) => {
        const scroller = document.querySelector('.ship-scroll')
        const screen = document.querySelector('.device-screen-content')
        const field = scroller?.querySelector(`[data-edit="${anchor}"]`)
        const preview = screen?.querySelector(`[data-preview="${anchor}"]`)
        if (!(scroller instanceof HTMLElement) || !(screen instanceof HTMLElement) || !(field instanceof HTMLElement) || !(preview instanceof HTMLElement)) return null
        const edge = scroller.getBoundingClientRect().top
        const card = field.closest('.body-card')
        const source =
          card instanceof HTMLElement && card.getBoundingClientRect().top >= edge - 1
            ? card
            : (field.closest('.body-block') ?? field)
        const bar = screen.closest('.device-screen')?.querySelector(':scope > .device-switch')
        const limit = bar instanceof HTMLElement ? bar.getBoundingClientRect().bottom : source.getBoundingClientRect().top
        const topFields = [...scroller.querySelectorAll('[data-edit]')].filter(
          (el): el is HTMLElement => el instanceof HTMLElement && el.getClientRects().length > 0,
        )
        let topAnchor = ''
        for (const item of topFields) {
          const box = item.getBoundingClientRect()
          if (box.bottom <= edge + 1) continue
          if (box.top > edge + 1) {
            topAnchor = topAnchor || (item.getAttribute('data-edit') ?? '')
            break
          }
          topAnchor = item.getAttribute('data-edit') ?? ''
        }
        return {
          gap: Math.abs(preview.getBoundingClientRect().top - Math.max(source.getBoundingClientRect().top, limit)),
          topAnchor,
        }
      }, lockedAnchor)
    await expect.poll(async () => (await lockedGap())?.gap ?? 99).toBeLessThan(3)
    expect((await lockedGap())?.topAnchor).not.toBe(lockedAnchor)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('改字、插入、删除和搬移时，画面上的段落留在原处', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1716, height: 900 })
  const fixture = createStagedArticle('_studio-scroll-anchor-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '滚动锚定测试稿',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: Array.from({ length: 24 }, (_, index) => ({
          type: 'paragraph',
          text: `用于核对滚动的第 ${index + 1} 段。这一句写长一点，让中栏必须往下滚。`,
        })),
      },
      null,
      2,
    )}\n`,
  )

  function place(text: string) {
    return page.evaluate((needle) => {
      const scroller = document.querySelector('.ship-scroll')
      const field = [...document.querySelectorAll('textarea')].find((el) => el.value.includes(needle))
      const screen = document.querySelector('.device-screen-content')
      if (!(scroller instanceof HTMLElement) || !(field instanceof HTMLTextAreaElement)) return null
      return {
        top: field.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
        scrollTop: scroller.scrollTop,
        preview: screen instanceof HTMLElement ? screen.scrollTop : 0,
      }
    }, text)
  }

  function expectAnchored(text: string, baseline: number) {
    return expect.poll(async () => {
      const now = await place(text)
      return now ? Math.abs(now.top - baseline) : 99
    }).toBeLessThan(3)
  }

  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    await expect(page.locator('.ship-title')).toHaveValue('滚动锚定测试稿')
    // 窗口化后第 24 段不在渲染范围里：先滚到底确认整篇都在，再滚到第 9 段附近。
    await page.evaluate(() => {
      const scroller = document.querySelector('.ship-scroll')
      if (scroller instanceof HTMLElement) scroller.scrollTop = scroller.scrollHeight
    })
    await expect(page.locator('textarea').filter({ hasText: '第 24 段' })).toBeAttached()
    await page.evaluate(async () => {
      const scroller = document.querySelector('.ship-scroll')
      if (!(scroller instanceof HTMLElement)) return
      scroller.scrollTop = 0
      for (let step = 0; step < 60; step += 1) {
        if ([...document.querySelectorAll('textarea')].some((el) => el.value.includes('第 9 段。'))) return
        scroller.scrollTop += 160
        await new Promise((resolve) => requestAnimationFrame(resolve))
      }
    })
    await page.evaluate(() => {
      const scroller = document.querySelector('.ship-scroll')
      const field = [...document.querySelectorAll('textarea')].find((el) => el.value.includes('第 9 段。'))
      if (!(scroller instanceof HTMLElement) || !(field instanceof HTMLElement)) return
      scroller.scrollTop += field.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 80
    })
    const row = page.locator('.body-block').filter({ hasText: '第 9 段。' })
    // 这里测的是真实点击不改滚动锚点；用定位点击会触发 Playwright 自动滚入视口，干扰被测的 scrollTop。
    const fieldBox = await row.locator('.body-field').boundingBox()
    expect(fieldBox).toBeTruthy()
    await page.mouse.click(fieldBox!.x + fieldBox!.width / 2, fieldBox!.y + fieldBox!.height / 2)
    await settleDock(row)
    const before = await place('第 9 段。')
    expect(before).toBeTruthy()
    expect(before!.scrollTop).toBeGreaterThan(80)
    let releaseInsertSave: () => void = () => {}
    const insertSaveGate = new Promise<void>((resolve) => {
      releaseInsertSave = resolve
    })
    let seenInsertSave: () => void = () => {}
    const insertSaveSeen = new Promise<void>((resolve) => {
      seenInsertSave = resolve
    })
    let heldInsertSave = false
    await page.route('**/api/articles/**', async (route) => {
      const request = route.request()
      if (!heldInsertSave && request.method() === 'PATCH' && request.url().includes(fixture.id) && (request.postData() ?? '').includes('heading')) {
        heldInsertSave = true
        seenInsertSave()
        await insertSaveGate
      }
      await route.continue()
    })
    const insert = await blockTool(row, '.body-insert')
    await insert.click()
    await page.getByRole('menu', { name: '插入' }).getByRole('menuitem', { name: '小标题' }).click()
    await expect(page.locator('.body-card').filter({ hasText: '小标题' })).toHaveCount(1)
    await insertSaveSeen
    await expectAnchored('第 9 段。', before!.top)

    await page.keyboard.press('Meta+z')
    await expect(page.locator('.body-card').filter({ hasText: '小标题' })).toHaveCount(0)
    await expectAnchored('第 9 段。', before!.top)
    releaseInsertSave()
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
    await page.unroute('**/api/articles/**')
    await settleLayout(page)

    const rested = await place('第 9 段。')
    await page.evaluate(() => {
      // 第 0 段已滚出渲染范围，改用画面里的上一段制造高度变化。
      const field = document.querySelector('[data-edit="8"]')
      if (!(field instanceof HTMLTextAreaElement)) return
      const next = `${field.value}\n${'补上一行高度。'.repeat(8)}`
      field.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: next }))
      const proto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')
      proto?.set?.call(field, next)
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: next }))
    })
    await expect(page.locator('[data-edit="8"]')).toHaveValue(/补上一行高度。/)
    await expectAnchored('第 9 段。', rested!.top)
    const grown = await place('第 9 段。')
    await expect.poll(async () => page.evaluate(() => {
      const screen = document.querySelector('.device-screen-content')
      const preview = [...document.querySelectorAll('.device-screen [data-preview]')].find((el) => el.textContent?.includes('第 9 段。'))
      if (!(screen instanceof HTMLElement) || !(preview instanceof HTMLElement)) return false
      const view = screen.getBoundingClientRect()
      const box = preview.getBoundingClientRect()
      return box.bottom > view.top + 8 && box.top < view.bottom - 8
    })).toBe(true)

    await page.evaluate(() => {
      const field = [...document.querySelectorAll('textarea')].find((el) => el.value.includes('第 10 段。'))
      field?.closest('.body-card')?.querySelector<HTMLElement>('.body-remove')?.click()
    })
    await expect.poll(async () => (await place('第 10 段。')) ?? 'gone').toBe('gone')
    await expectAnchored('第 9 段。', grown!.top)

    const above = await place('第 8 段。')
    const movedSaved = page.waitForResponse((response) => {
      if (response.request().method() !== 'PATCH' || !response.url().includes(fixture.id)) return false
      const patch = response.request().postDataJSON() as { blocks?: { text?: string }[] }
      const texts = patch.blocks?.map((block) => block.text ?? '') ?? []
      const movedIndex = texts.findIndex((text) => text.includes('第 9 段。'))
      const nextIndex = texts.findIndex((text) => text.includes('第 11 段。'))
      return movedIndex >= 0 && nextIndex >= 0 && movedIndex > nextIndex
    })
    await page.evaluate(() => {
      const field = [...document.querySelectorAll('textarea')].find((el) => el.value.includes('第 9 段。'))
      field?.closest('.body-card')?.querySelector<HTMLElement>('[aria-label="下移"]')?.click()
    })
    const movedResponse = await movedSaved
    expect(movedResponse.ok()).toBe(true)
    await expect.poll(async () => (await place('第 9 段。'))?.top ?? 0).toBeGreaterThan(before!.top + 20)
    await expectAnchored('第 8 段。', above!.top)
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('连续输入时预览立即更新，未改动的段落保留原节点', async ({ page }) => {
  await page.setViewportSize({ width: 1716, height: 900 })
  const fixture = createStagedArticle('_studio-preview-live-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify({
      id: fixture.id,
      title: '预览同步测试稿',
      status: 'draft',
      cover: { art: 'cover.png' },
      blocks: [
        { type: 'paragraph', text: '第一段原文。' },
        { type: 'paragraph', text: '第二段保持不动。' },
        { type: 'paragraph', text: '第三段原文。' },
      ],
    })}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    const field = page.locator('[data-edit="0"]').last()
    await expect(field).toBeVisible()
    await page.evaluate(() => {
      const body = document.querySelector('.phone-body')
      const stable = body?.querySelector('[data-preview="1"]')
      if (!(body instanceof HTMLElement) || !stable) throw new Error('预览正文未挂载')
      ;(window as unknown as { __stablePreview: Element }).__stablePreview = stable
      ;(window as unknown as { __previewLatency: Promise<number> }).__previewLatency = new Promise((resolve) => {
        let start = 0
        document.addEventListener('keydown', () => { start = performance.now() }, { capture: true, once: true })
        const observer = new MutationObserver(() => {
          if (!start) return
          observer.disconnect()
          resolve(performance.now() - start)
        })
        observer.observe(body, { childList: true, subtree: true, characterData: true })
      })
    })
    await field.click()
    await field.pressSequentially('X')
    const latency = await page.evaluate(() => (window as unknown as { __previewLatency: Promise<number> }).__previewLatency)
    const result = await page.evaluate(() => ({
      text: document.querySelector('.phone-body [data-preview="0"]')?.textContent ?? '',
      sameStable: document.querySelector('.phone-body [data-preview="1"]') === (window as unknown as { __stablePreview: Element }).__stablePreview,
    }))
    expect(result.text).toContain('X')
    expect(result.sameStable).toBe(true)
    expect(latency).toBeLessThan(200)

    await field.press('Enter')
    await field.pressSequentially('Y')
    await expect(page.locator('.phone-body')).toContainText('Y')
    const afterNewline = await page.evaluate(() => ({
      sameStable: document.querySelector('.phone-body [data-preview="1"]') === (window as unknown as { __stablePreview: Element }).__stablePreview,
      paragraphs: document.querySelectorAll('.phone-body > p').length,
    }))
    expect(afterNewline.sameStable).toBe(true)
    expect(afterNewline.paragraphs).toBe(4)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

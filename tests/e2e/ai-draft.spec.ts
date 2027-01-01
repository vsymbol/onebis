import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { contentRevision } from '../../src/core/itemStore.ts'
import { e2eContentRoot } from './contentRootPath.ts'
import { LAPTOP_VIEWPORT } from './deskViewport.ts'
import { settleAnimations, settleLaunch, settleLayout } from './motion.ts'

const shotsDir = path.resolve(import.meta.dirname, '../../.tmp/ai-draft-shots')
mkdirSync(shotsDir, { recursive: true })

async function connectClient(): Promise<Client> {
  const client = new Client({ name: 'onebis-e2e', version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(
    new URL(`http://127.0.0.1:${process.env.ONEBIS_MCP_PORT ?? 8803}/mcp`),
    {
      requestInit: {
        headers: { Authorization: `Bearer ${process.env.ONEBIS_MCP_TOKEN ?? 'onebis-e2e-mcp-token'}` },
      },
    },
  )
  await client.connect(transport)
  return client
}

async function callJson<T = unknown>(client: Client, name: string, args: Record<string, unknown>): Promise<{ ok: boolean; data: T }> {
  const result = await client.callTool({ name, arguments: args })
  expect(result.isError, JSON.stringify(result.content)).not.toBe(true)
  const text = result.content?.find((row) => row.type === 'text')?.text ?? '{}'
  return JSON.parse(text) as { ok: boolean; data: T }
}

async function start(client: Client, channel: string, id: string, message: string) {
  const result = await callJson(client, 'start_ai_draft', { channel, id, message })
  expect(result.ok).toBe(true)
}

async function report(client: Client, channel: string, id: string, step: string, message: string) {
  const result = await callJson(client, 'report_progress', { channel, id, step, message })
  expect(result.ok).toBe(true)
}

async function finish(client: Client, channel: string, id: string, status: 'completed' | 'failed', message: string) {
  const result = await callJson(client, 'finish_ai_draft', { channel, id, status, message })
  expect(result.ok).toBe(true)
}

async function activeId(page: Page): Promise<string> {
  const href = await page.locator('.pick-list a[aria-current="page"]').first().getAttribute('href')
  const id = (href ?? '').split('/').filter(Boolean).pop() ?? ''
  expect(id, '当前列表项 id').not.toBe('')
  return decodeURIComponent(id)
}

async function clearDraftSessions(page: Page, targets: Array<[string, string]>) {
  if (targets.length === 0) return
  await page.evaluate(async (rows) => {
    for (const [channel, id] of rows) {
      await fetch(`/api/ai-draft/sessions/${encodeURIComponent(channel)}/${encodeURIComponent(id)}`, { method: 'DELETE' })
    }
  }, targets).catch(() => undefined)
}


/** 成稿写回会改标题、正文和阶段，不能落在共享示例稿上；按线复制一份临时稿，用完删掉。 */
function createDraftFixture(channel: 'wechat' | 'x' | 'jike' | 'xiaohongshu' | 'douyin', id: string): () => void {
  const root = e2eContentRoot()
  const source = path.join(root, channel, 'items', '01')
  const dir = path.join(root, channel, 'items', id)
  rmSync(dir, { recursive: true, force: true })
  cpSync(source, dir, { recursive: true })
  const content = JSON.parse(readFileSync(path.join(dir, 'content.json'), 'utf8')) as Record<string, unknown>
  const contentPath = path.join(dir, 'content.json')
  writeFileSync(contentPath, `${JSON.stringify({ ...content, id }, null, 2)}\n`)
  const meta = JSON.parse(readFileSync(path.join(dir, 'item.json'), 'utf8')) as Record<string, unknown>
  writeFileSync(
    path.join(dir, 'item.json'),
    `${JSON.stringify({ ...meta, id, revision: contentRevision(contentPath), updatedAt: new Date().toISOString() }, null, 2)}\n`,
  )
  return () => rmSync(dir, { recursive: true, force: true })
}

async function startDraftFlow(page: Page, idea: string) {
  await page.getByRole('button', { name: 'AI 成稿', exact: true }).click()
  const popup = page.locator('.ai-draft-popover')
  await expect(popup).toBeVisible()
  await popup.getByRole('textbox', { name: '写作想法' }).fill(idea)
  await popup.getByRole('button', { name: '复制指令' }).click()
  await expect(popup.locator('.ai-draft-status')).toHaveText('等待 AI 调用')
  return popup
}

test('AI 成稿：复制指令、SSE 进度、锁定中栏、收起流光与完成解锁', async ({ page, context }) => {
  test.setTimeout(90_000)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize(LAPTOP_VIEWPORT)
  const client = await connectClient()
  const targets: Array<[string, string]> = []
  const fixtureId = `_studio-ai-draft-wechat-${Date.now().toString(36)}`
  const cleanup = createDraftFixture('wechat', fixtureId)
  try {
    await page.goto(`/wechat/articles/${fixtureId}`, { waitUntil: 'domcontentloaded' })
    await settleLaunch(page)
    const sessionId = await activeId(page)
    targets.push(['wechat', sessionId])
    const articleLink = page.locator(`.pick-list a[href$="/wechat/articles/${fixtureId}"]`)

    const trigger = page.getByRole('button', { name: 'AI 成稿', exact: true })
    await expect(trigger).toBeVisible()
    await trigger.click()
    const popup = page.locator('.ai-draft-popover')
    await expect(popup).toBeVisible()
    await expect(popup.locator('.ai-draft-side-head strong')).toHaveText('提交写作想法')
    await expect(popup.locator('.ai-draft-ring-center')).toHaveText('未开始')
    await expect(popup).toHaveCSS('opacity', '1')
    await page.screenshot({ path: path.join(shotsDir, 'idle.png') })

    const popupBox = await popup.boundingBox()
    const docBox = await page.locator('.pane-doc').boundingBox()
    const shipBox = await page.locator('.ship-column').boundingBox()
    const previewBox = await page.locator('.pane-preview').boundingBox()
    expect(popupBox).not.toBeNull()
    expect(docBox).not.toBeNull()
    expect(shipBox).not.toBeNull()
    expect(previewBox).not.toBeNull()
    expect(popupBox!.width).toBeCloseTo(456, 0)
    expect(popupBox!.x + popupBox!.width / 2).toBeCloseTo(shipBox!.x + shipBox!.width / 2, 0)
    expect(popupBox!.y + popupBox!.height / 2).toBeCloseTo(shipBox!.y + shipBox!.height / 2, 0)
    expect(popupBox!.x + popupBox!.width).toBeLessThanOrEqual(previewBox!.x)

    // 遮罩只盖中栏和右栏，平台栏和稿单仍可点击。系统要求减少透明时，模糊按设计退回 none。
    const reduceTransparency = await page.evaluate(() => window.matchMedia('(prefers-reduced-transparency: reduce)').matches)
    const scrimCoverage = await page.evaluate(() => {
      const list = document.querySelector('.pane-list')!.getBoundingClientRect()
      const doc = document.querySelector('.pane-doc')!.getBoundingClientRect()
      const listHit = document.elementFromPoint(list.x + list.width / 2, list.y + list.height / 2)
      const docHit = document.elementFromPoint(doc.x + 30, doc.y + doc.height - 60)
      const scrim = getComputedStyle(document.querySelector('.panes')!, '::after')
      return {
        listCovered: Boolean(listHit?.closest('.panes') && !listHit.closest('.pane-list')),
        docCovered: docHit?.classList.contains('panes') ?? false,
        scrim: scrim.opacity,
        scrimBackground: scrim.backgroundColor,
        scrimBlur: scrim.backdropFilter,
        scrimMask: scrim.maskImage,
      }
    })
    expect(scrimCoverage.listCovered).toBe(false)
    expect(scrimCoverage.docCovered).toBe(true)
    expect(scrimCoverage.scrim).toBe('1')
    // 轻遮罩：低透明度表面色薄纱（24%）加轻微背景模糊（2px），均匀铺满、无左缘渐变；底层内容保持可见。
    expect(scrimCoverage.scrimBackground).toContain('0.24)')
    expect(scrimCoverage.scrimBlur).toBe(reduceTransparency ? 'none' : 'blur(2px)')
    expect(scrimCoverage.scrimMask).toBe('none')

    // 弹窗内部排布：20px 统一内边距、168 + 40 + 208 两列、右侧上下 8px 间距与 36px 胶囊按钮。
    const rhythm = await page.evaluate(() => {
      const box = (selector: string) => {
        const el = document.querySelector(selector)
        return el ? el.getBoundingClientRect() : null
      }
      const pop = box('.ai-draft-popover')!
      const head = box('.ai-draft-head')!
      const rail = box('.ai-draft-rail')!
      const side = box('.ai-draft-side')!
      const sideHead = box('.ai-draft-side-head')!
      const idea = box('.ai-draft-idea')!
      const action = box('.ai-draft-action')!
      return {
        paddingLeft: rail.left - pop.left,
        paddingRight: pop.right - side.right,
        paddingTop: head.top - pop.top,
        paddingBottom: pop.bottom - action.bottom,
        columnGap: side.left - rail.right,
        headGap: idea.top - sideHead.bottom,
        actionGap: action.top - idea.bottom,
        actionHeight: action.height,
        sideHeight: side.height,
        ideaLineHeight: parseFloat(getComputedStyle(document.querySelector('.ai-draft-idea')!).lineHeight),
      }
    })
    expect(rhythm.paddingLeft).toBeCloseTo(rhythm.paddingRight, 0)
    expect(rhythm.paddingLeft).toBeCloseTo(21, 0)
    expect(rhythm.paddingTop).toBeCloseTo(21, 0)
    expect(rhythm.paddingBottom).toBeCloseTo(21, 0)
    expect(rhythm.columnGap).toBeCloseTo(40, 0)
    expect(rhythm.headGap).toBeCloseTo(8, 0)
    expect(rhythm.actionGap).toBeCloseTo(8, 0)
    expect(rhythm.actionHeight).toBeCloseTo(36, 0)
    expect(rhythm.sideHeight).toBeCloseTo(192, 0)
    expect(rhythm.ideaLineHeight).toBeCloseTo(20.3, 1)

    const idea = '写一篇讲透 AI 写作工作流的文章，面向内容团队'
    await popup.getByRole('textbox', { name: '写作想法' }).fill(idea)
    const copyButton = popup.getByRole('button', { name: '复制指令' })
    const copyStyle = await copyButton.evaluate((el) => {
      const style = getComputedStyle(el)
      return { radius: parseFloat(style.borderTopLeftRadius), height: parseFloat(style.height), background: style.backgroundImage, icon: el.querySelectorAll('svg').length }
    })
    expect(copyStyle.icon).toBe(1)
    expect(copyStyle.background).toBe('none')
    expect(copyStyle.radius).toBeGreaterThanOrEqual(copyStyle.height / 2)
    await copyButton.click()
    await expect(popup.locator('.ai-draft-status')).toHaveText('等待 AI 调用')
    const copiedButton = popup.getByRole('button', { name: '已复制，去 AI 工具粘贴' })
    await expect(copiedButton).toBeVisible()
    await expect(copiedButton).toBeEnabled()
    await expect(copiedButton).toHaveClass(/is-copied/)
    const copiedStyle = await copiedButton.evaluate((el) => {
      const style = getComputedStyle(el)
      return { radius: parseFloat(style.borderTopLeftRadius), height: parseFloat(style.height), background: style.backgroundImage, icon: el.querySelectorAll('svg').length }
    })
    expect(copiedStyle.icon).toBe(1)
    expect(copiedStyle.background).toBe('none')
    expect(copiedStyle.radius).toBeGreaterThanOrEqual(copiedStyle.height / 2)
    // 复制结果只在按钮内反馈，不再叠底部全局提示；正文栏容器不会被聚焦滚动推离视口。
    await expect(page.locator('.studio-toast')).toHaveCount(0)
    expect(await page.locator('.panes').evaluate((el) => el.scrollTop)).toBe(0)
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(`channel: wechat，id: ${sessionId}`)
    const clipboard = await page.evaluate(() => navigator.clipboard.readText())
    expect(clipboard).toContain(`channel: wechat，id: ${sessionId}`)
    expect(clipboard).toContain('report_progress')
    expect(clipboard).toContain('每写完 1–2 段或每写完一节')
    expect(clipboard).toContain(idea)
    // 五步图标各自独立；等待调用时没有运行中节点，全部保持灰度且不透明，编号不再加胶囊底。
    const illustrations = await popup.locator('.ai-loop-node svg').evaluateAll((els) => els.map((el) => el.innerHTML))
    expect(illustrations).toHaveLength(5)
    expect(new Set(illustrations).size).toBe(5)
    expect(await popup.locator('.ai-loop-node svg').evaluateAll((els) => els.map((el) => getComputedStyle(el).filter))).toEqual(Array(5).fill('grayscale(1)'))
    expect(await popup.locator('.ai-loop-node svg').evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity))).toEqual(Array(5).fill('1'))
    expect(await popup.locator('.ai-loop-node i').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
    await page.screenshot({ path: path.join(shotsDir, 'copied.png') })

    // 刷新页面：等待会话由本地服务保存，页面重载后仍恢复等待状态与写作想法。
    await page.reload({ waitUntil: 'domcontentloaded' })
    await settleLaunch(page)
    await expect(popup).toHaveClass(/is-open/)
    await expect(popup.locator('.ai-draft-status')).toHaveText('等待 AI 调用')
    await expect(popup.getByRole('textbox', { name: '写作想法' })).toHaveValue(idea)
    await expect(copiedButton).toContainText('已复制，去 AI 工具粘贴')

    // 外部 AI 通过 start_ai_draft 通知开始：立刻进入运行态，三栏流光同步出现。
    await start(client, 'wechat', sessionId, '开始读取平台字段与写作技能')
    await expect(popup).toHaveClass(/is-running/)
    await expect(popup.locator('.ai-draft-status')).toHaveText('写作中 · 2/5')
    await expect(popup.locator('.ai-draft-log-row')).toHaveText(/开始读取平台字段与写作技能/)
    await expect(popup.locator('.ai-loop-node.is-active')).toHaveCount(1)
    await expect(popup.locator('.ai-loop-node.is-active')).toHaveAttribute('aria-label', /读取平台与技能/)
    await expect(page.locator('.desk-sidebar-link.is-ai-drafting')).toHaveCount(1)
    await expect(page.locator('.pick-list a.is-ai-drafting')).toHaveCount(1)
    const listGlow = await page.evaluate(() => {
      const item = document.querySelector('.pick-list li:has(> a.is-ai-drafting)')
      const link = item?.querySelector('a.is-ai-drafting')
      if (!(item instanceof HTMLElement) || !(link instanceof HTMLElement)) return null
      const itemStyle = getComputedStyle(item, '::after')
      const linkStyle = getComputedStyle(link, '::after')
      return {
        itemHeight: item.getBoundingClientRect().height,
        linkHeight: link.getBoundingClientRect().height,
        itemAnimation: itemStyle.animationName,
        itemDuration: itemStyle.animationDuration,
        linkAnimation: linkStyle.animationName,
      }
    })
    expect(listGlow).not.toBeNull()
    // 稿单行的流光框住整条目录（含展开的正文目录），且不遗漏成只框标题行。
    expect(listGlow!.itemHeight).toBeGreaterThan(listGlow!.linkHeight)
    expect(listGlow!.itemAnimation).toContain('ai-draft-sheen')
    expect(listGlow!.itemDuration).toContain('2.6s')
    expect(listGlow!.linkAnimation).not.toContain('ai-draft-sheen')
    const firstCloseBox = await page.locator('.pane-doc').boundingBox()
    expect(firstCloseBox).not.toBeNull()
    await page.mouse.click(firstCloseBox!.x + firstCloseBox!.width - 24, firstCloseBox!.y + firstCloseBox!.height - 24)
    await expect(popup).toHaveClass(/is-hidden/)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.ship-column')!, '::after').animationName)).toContain('ai-draft-sheen')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await settleLaunch(page)
    await expect(popup).toHaveClass(/is-running/)
    await expect(popup).toHaveClass(/is-open/)

    // 中间进度推进日志与步骤；开始和结束由独立生命周期工具负责。
    await report(client, 'wechat', sessionId, 'research', '已定题并列出三个要点')
    await expect(popup).toHaveClass(/is-running/)
    await expect(popup.locator('.ai-draft-status')).toHaveText('写作中 · 3/5')
    await expect(popup.locator('.ai-draft-log-row')).toHaveCount(2)
    await expect(popup.locator('.ai-loop-node.is-active')).toHaveCount(1)
    await expect(popup.locator('.ai-loop-node.is-active')).toHaveAttribute('aria-label', /定题与取证/)
    // 只有运行中的节点是彩色；已经完成的 01 仍是灰度图标。
    await expect(popup.locator('.ai-loop-node.is-active svg')).toHaveCSS('filter', 'none')
    await expect(popup.locator('.ai-loop-node.is-done svg').first()).toHaveCSS('filter', 'grayscale(1)')

    // 运行中刷新页面：进度与锁定状态原样恢复，外部 AI 继续写不受影响。
    await page.reload({ waitUntil: 'domcontentloaded' })
    await settleLaunch(page)
    await expect(popup).toHaveClass(/is-running/)
    await expect(popup.locator('.ai-draft-status')).toHaveText('写作中 · 3/5')
    await expect(popup.locator('.ai-draft-log-row')).toHaveCount(2)
    await expect(popup.locator('.ai-loop-node.is-active')).toHaveCount(1)
    const closeDocBox = await page.locator('.pane-doc').boundingBox()
    expect(closeDocBox).not.toBeNull()
    expect(await page.locator('.ship-scroll textarea').first().evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none')
    // 中栏的撤销、恢复、版本恢复与删除同样锁定，避免和 AI 写回抢同一份稿件。
    await expect(page.locator('.ship-history [data-tool="undo"]')).toBeDisabled()
    await expect(page.locator('.ship-history [data-tool="redo"]')).toBeDisabled()
    await expect(page.locator('.ship-history [data-tool="versions"]')).toBeDisabled()
    await expect(page.locator('.ship-head-stage .status-picker-trigger')).toHaveCount(0)
    expect(await page.locator('.desk-sidebar-link.is-ai-drafting').count()).toBeGreaterThan(0)
    await expect(page.locator('.pick-list a.is-ai-drafting')).toHaveCount(1)
    // 运行中进度只进入 AI 成稿自己的视图，不再重复弹全局进度条。
    await expect(page.locator('.desk-main > p[role="status"]')).toHaveCount(0)
    await page.screenshot({ path: path.join(shotsDir, 'running.png') })

    // 分段写回：多次 save_item 让中栏与右栏在运行锁定时持续显示已写内容，而不是最后一次性出现。
    const detail = await callJson<{ revision: string }>(client, 'get_item', { channel: 'wechat', id: sessionId })
    const paragraphOne = { type: 'paragraph', text: '第一段流式写回：先让读者看到开头。' }
    const paragraphTwo = { type: 'paragraph', text: '第二段接续写回：中栏和预览同步增长。' }
    const firstSave = await callJson<{ revision: string }>(client, 'save_item', {
      channel: 'wechat',
      id: sessionId,
      expectedRevision: detail.data.revision,
      patch: { title: '流式写回中的标题', blocks: [paragraphOne] },
    })
    expect(firstSave.ok).toBe(true)
    await expect(page.locator('[data-edit="head.title"]')).toHaveValue('流式写回中的标题')
    await expect(page.locator('.pane-preview')).toContainText('第一段流式写回')
    await expect(popup).toHaveClass(/is-running/)
    expect(await page.locator('.ship-scroll textarea').first().evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none')

    await report(client, 'wechat', sessionId, 'write', '已写回第 1 段')
    await expect(popup.locator('.ai-draft-status')).toHaveText('写作中 · 4/5')
    await expect(popup.locator('.ai-loop-node.is-active')).toHaveAttribute('aria-label', /撰写稿件/)
    await expect(popup.locator('.ai-draft-log-row')).toHaveCount(3)

    const secondSave = await callJson<{ revision: string }>(client, 'save_item', {
      channel: 'wechat',
      id: sessionId,
      expectedRevision: firstSave.data.revision,
      patch: { blocks: [paragraphOne, paragraphTwo] },
    })
    expect(secondSave.ok).toBe(true)
    await expect(page.locator('.pane-preview')).toContainText('第一段流式写回')
    await expect(page.locator('.pane-preview')).toContainText('第二段接续写回')
    await expect.poll(async () => page.locator('.ship-scroll textarea[data-edit]').evaluateAll(
      (els) => els.map((el) => (el as HTMLTextAreaElement).value).join('\n'),
    )).toContain('第二段接续写回')
    // 新追加的正文段落有落位过渡，已存在的旧段落不重复动画。
    await expect.poll(async () => page.locator('.body-card.is-arriving').count()).toBe(1)
    expect(await page.locator('.body-card.is-arriving').evaluate((el) => getComputedStyle(el).animationName)).toBe('ai-draft-block-arrive')

    // 改写已经写好的旧段落时，不给新段落误发落位动画，而是给被改写的卡片一次更新提示。
    const revisedOne = { ...paragraphOne, text: '第一段已改写：与第二段衔接更紧。' }
    const revisedSave = await callJson<{ revision: string }>(client, 'save_item', {
      channel: 'wechat',
      id: sessionId,
      expectedRevision: secondSave.data.revision,
      patch: { blocks: [revisedOne, paragraphTwo] },
    })
    expect(revisedSave.ok).toBe(true)
    await expect(page.locator('.pane-preview')).toContainText('第一段已改写')
    await expect.poll(async () => page.locator('.body-card-updated').count()).toBeGreaterThan(0)
    expect(await page.locator('.body-card').first().locator('.body-card-updated').evaluate((el) => getComputedStyle(el).animationName)).toBe('ai-draft-block-updated')
    await settleLayout(page)
    await page.screenshot({ path: path.join(shotsDir, 'running.png') })

    // 点浮层外收起：中栏内容区外框显示流光，平台栏与稿单仍保留并行提示。
    await page.mouse.click(closeDocBox!.x + closeDocBox!.width - 24, closeDocBox!.y + closeDocBox!.height - 24)
    await expect(popup).toHaveClass(/is-hidden/)
    const beam = await page.evaluate(() => {
      const pane = document.querySelector('.pane-doc-ship')!
      const column = document.querySelector('.ship-column')!
      const head = document.querySelector('.ship-head')!
      const style = getComputedStyle(column, '::after')
      return {
        animation: style.animationName,
        content: style.content,
        paneAnimation: getComputedStyle(pane, '::after').animationName,
        columnTop: column.getBoundingClientRect().top,
        headBottom: head.getBoundingClientRect().bottom,
        radius: getComputedStyle(column).borderTopLeftRadius,
      }
    })
    expect(beam.content).not.toBe('none')
    expect(beam.animation).toContain('ai-draft-sheen')
    expect(beam.animation).toContain('ai-draft-breath')
    // 流光只贴圆角内容区，不圈住顶栏；正文栏容器本身不再画直角外框。
    expect(beam.paneAnimation).not.toContain('ai-draft-sheen')
    expect(beam.columnTop).toBeGreaterThanOrEqual(beam.headBottom - 1)
    expect(parseFloat(beam.radius)).toBeGreaterThan(0)
    const beamDuration = await page.evaluate(() => getComputedStyle(document.querySelector('.ship-column')!, '::after').animationDuration)
    expect(beamDuration).toContain('2.6s')
    expect(beamDuration).toContain('1.8s')
    await expect(page.locator('.ai-draft-trigger .ai-draft-trigger-icon')).toBeVisible()
    // 收起后只有正文栏外框有流光，页头的「AI 成稿」按钮不重复描边；菜单里的删除也被锁住。
    const triggerRing = await page.evaluate(() => {
      const el = document.querySelector('.ai-draft-trigger')!
      return ['::before', '::after'].map((pseudo) => {
        const style = getComputedStyle(el, pseudo)
        return `${style.content}|${style.animationName}`
      })
    })
    expect(triggerRing).toEqual(['none|none', 'none|none'])
    await page.locator('.ship-head-more button').click()
    await expect(page.getByRole('menuitem', { name: '删除稿件' })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await page.screenshot({ path: path.join(shotsDir, 'hidden-beam.png') })

    // 切到没有运行 AI 的稿件不弹窗；切回正在运行的稿件自动恢复弹窗。
    await page.locator('.desk-sidebar-link', { hasText: '小红书' }).click()
    await expect(page).toHaveURL(/\/xiaohongshu/)
    await expect(page.locator('.ai-draft-popover')).toHaveCount(0)
    await page.locator('.desk-sidebar-link', { hasText: '公众号' }).first().click()
    await expect(page).toHaveURL(/\/wechat\/articles\//)
    await articleLink.click()
    await expect(page.locator('.ai-draft-popover')).toHaveClass(/is-open/)
    await expect(page.locator('.ai-draft-popover')).toHaveCSS('opacity', '1')
    await expect(page.locator('.ai-draft-popover .ai-draft-log-row')).toHaveCount(3)

    await report(client, 'wechat', sessionId, 'verify', '正在核对字段并写回稿件')
    await finish(client, 'wechat', sessionId, 'completed', '五个步骤已完成，稿件已保存')
    await expect(popup).toHaveClass(/is-done/)
    await expect(popup).toHaveClass(/is-just-done/)
    await expect(popup.locator('.ai-draft-side-head strong')).toHaveText('写作完成')
    await expect(popup.locator('.ai-draft-status')).toHaveText('已写回并保存')
    await expect(popup.locator('.ai-draft-ring-center')).toHaveText('已完成')
    await expect(popup.locator('.ai-loop-node.is-done')).toHaveCount(5)
    await expect(popup.locator('.ai-draft-log-row.is-active')).toHaveCount(0)
    const againButton = page.getByRole('button', { name: '再写一轮' })
    await expect(againButton).toBeVisible()
    const againStyle = await againButton.evaluate((el) => {
      const style = getComputedStyle(el)
      return { radius: parseFloat(style.borderTopLeftRadius), height: parseFloat(style.height), background: style.backgroundImage, icon: el.querySelectorAll('svg').length }
    })
    expect(againStyle.icon).toBe(1)
    expect(againStyle.background).toBe('none')
    expect(againStyle.radius).toBeGreaterThanOrEqual(againStyle.height / 2)
    await settleLayout(page)
    await page.screenshot({ path: path.join(shotsDir, 'stamp.png') })
    await expect(popup).not.toHaveClass(/is-just-done/, { timeout: 4000 })
    await expect.poll(() => popup.locator('.ai-loop-node svg').evaluateAll((els) => els.map((el) => getComputedStyle(el).filter))).toEqual(Array(5).fill('grayscale(1)'))
    await expect(popup.locator('.ai-draft-log-row').last()).toContainText('五个步骤已完成，稿件已保存')
    await expect(page.locator('.desk-sidebar-link.is-ai-drafting')).toHaveCount(0)
    await expect(page.locator('.pick-list a.is-ai-drafting')).toHaveCount(0)
    // 完成态日志视窗固定三行高度并垂直居中在标题与按钮之间，不再出现上重下空。
    const logLayout = await page.evaluate(() => {
      const mid = document.querySelector('.ai-draft-side-mid')!.getBoundingClientRect()
      const log = document.querySelector('.ai-draft-log')!.getBoundingClientRect()
      return { height: log.height, topGap: log.top - mid.top, bottomGap: mid.bottom - log.bottom }
    })
    expect(logLayout.height).toBeCloseTo(63, 0)
    expect(logLayout.topGap).toBeCloseTo(logLayout.bottomGap, 0)
    await expect(page.locator('.ship-head-stage .status-picker-trigger')).toHaveCount(1)
    expect(await page.locator('.ship-scroll textarea').first().evaluate((el) => getComputedStyle(el).pointerEvents)).not.toBe('none')
    await page.screenshot({ path: path.join(shotsDir, 'done.png') })

    // 完成后已不在 AI 调用状态：收起后切走再切回、刷新页面都不会重新弹出弹窗。
    const doneDocBox = await page.locator('.pane-doc').boundingBox()
    expect(doneDocBox).not.toBeNull()
    await page.mouse.click(doneDocBox!.x + doneDocBox!.width - 24, doneDocBox!.y + doneDocBox!.height - 24)
    await expect(popup).toHaveClass(/is-hidden/)
    await page.locator('.desk-sidebar-link', { hasText: '小红书' }).click()
    await expect(page).toHaveURL(/\/xiaohongshu/)
    await page.locator('.desk-sidebar-link', { hasText: '公众号' }).first().click()
    await expect(page).toHaveURL(/\/wechat\/articles\//)
    await articleLink.click()
    await expect(popup).not.toHaveClass(/is-open/)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await settleLaunch(page)
    await expect(popup).not.toHaveClass(/is-open/)
    // 手动点「AI 成稿」仍可查看上次完成结果并发起再写一轮。
    await page.getByRole('button', { name: 'AI 成稿', exact: true }).click()
    await expect(popup).toHaveClass(/is-open/)
    await page.getByRole('button', { name: '再写一轮' }).click()
    const ideaBox = page.getByRole('textbox', { name: '写作想法' })
    await expect(ideaBox).toHaveValue(idea)
    await expect(ideaBox).toBeFocused()
    await settleLayout(page)
    await page.screenshot({ path: path.join(shotsDir, 'again.png') })
  } finally {
    await clearDraftSessions(page, targets)
    await client.close().catch(() => undefined)
    cleanup()
  }
})

test('并行 AI 成稿：多个平台与稿件同时保留流光提示', async ({ page, context }) => {
  test.setTimeout(90_000)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize(LAPTOP_VIEWPORT)
  const client = await connectClient()
  const targets: Array<[string, string]> = []
  try {
    await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
    await settleLaunch(page)
    const wechatId = await activeId(page)
    targets.push(['wechat', wechatId])
    await startDraftFlow(page, '写公众号文章')
    await start(client, 'wechat', wechatId, '公众号开始处理')
    await expect(page.locator('.desk-sidebar-link.is-ai-drafting')).toHaveCount(1)

    await page.locator('.desk-sidebar-link:has([data-label="X"])').click()
    await expect(page).toHaveURL(/\/x(?:\/|$)/)
    await expect(page.locator('.ai-draft-popover')).toHaveCount(0)
    const xId = await activeId(page)
    targets.push(['x', xId])
    await startDraftFlow(page, '写一条 X 短帖')
    await expect(page.locator('.desk-sidebar-link.is-ai-drafting')).toHaveCount(1)
    await start(client, 'x', xId, 'X 短帖开始处理')
    await expect(page.locator('.desk-sidebar-link.is-ai-drafting')).toHaveCount(2)
    await expect(page.locator('.pick-list a.is-ai-drafting')).toHaveCount(1)
    await settleLayout(page)
    await page.screenshot({ path: path.join(shotsDir, 'parallel.png') })

    // 切回公众号时自动恢复该稿的弹窗，平台栏仍同时提示两条运行中的稿件。
    await page.locator('.desk-sidebar-link', { hasText: '公众号' }).first().click()
    await expect(page).toHaveURL(/\/wechat\/articles\//)
    await expect(page.locator('.ai-draft-popover')).toHaveClass(/is-open/)
    await expect(page.locator('.ai-draft-popover')).toHaveClass(/is-running/)
    await expect(page.locator('.desk-sidebar-link.is-ai-drafting')).toHaveCount(2)
    await expect(page.locator('.pick-list a.is-ai-drafting')).toHaveCount(1)

    // finish_ai_draft(failed) 结束未完成的成稿：停止流光、界面显示未完成而不是写作完成。
    await finish(client, 'wechat', wechatId, 'failed', '外部工具中断')
    const popup = page.locator('.ai-draft-popover')
    await expect(popup).toHaveClass(/is-failed/)
    await expect(popup.locator('.ai-draft-status')).toHaveText('已结束')
    await expect(popup.locator('.ai-draft-side-head strong')).toHaveText('写作未完成')
    await expect(popup.locator('.ai-draft-ring-center')).toHaveText('未完成')
    await expect(popup.locator('.ai-draft-log-row').last()).toContainText('外部工具中断')
    await expect(popup.getByRole('button', { name: '再写一轮' })).toBeVisible()
    await expect(page.locator('.desk-sidebar-link.is-ai-drafting')).toHaveCount(1)
    await expect(page.locator('.pick-list a.is-ai-drafting')).toHaveCount(0)
  } finally {
    await clearDraftSessions(page, targets)
    await client.close().catch(() => undefined)
  }
})

test('AI 成稿：动态、图文和视频稿件写回都有字段更新提示', async ({ page, context }) => {
  test.setTimeout(120_000)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize(LAPTOP_VIEWPORT)
  const client = await connectClient()
  const targets: Array<[string, string]> = []
  const cleanups: Array<() => void> = []
  const stamp = Date.now().toString(36)
  const ids = {
    x: `_studio-ai-draft-x-${stamp}`,
    jike: `_studio-ai-draft-jike-${stamp}`,
    xiaohongshu: `_studio-ai-draft-xhs-${stamp}`,
    douyin: `_studio-ai-draft-douyin-${stamp}`,
  } as const
  try {
    const cases: Array<{ channel: keyof typeof ids; id: string; path: string; idea: string; patch: Record<string, unknown>; text: string; prepare?: () => Promise<void> }> = [
      {
        channel: 'x',
        id: ids.x,
        path: `/x/posts/${ids.x}`,
        idea: '写一条 X 短帖',
        patch: { body: '第一段动态正文写回。' },
        text: '第一段动态正文写回',
      },
      {
        channel: 'jike',
        id: ids.jike,
        path: `/jike/posts/${ids.jike}`,
        idea: '写一条即刻动态',
        patch: { segments: [{ type: 'text', text: '第一段动态正文写回。' }] },
        text: '第一段动态正文写回',
      },
      {
        channel: 'xiaohongshu',
        id: ids.xiaohongshu,
        path: `/xiaohongshu/notes/${ids.xiaohongshu}`,
        idea: '写一篇图文笔记',
        patch: { title: '图文更新后的标题', body: '第一段图文正文写回。' },
        text: '第一段图文正文写回',
        prepare: async () => {
          const detail = await callJson<{ revision: string }>(client, 'get_item', { channel: 'xiaohongshu', id: ids.xiaohongshu })
          const ok = await page.evaluate(async ({ id, revision }) => {
            const response = await fetch(`/api/xiaohongshu/${encodeURIComponent(id)}/stage`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ stage: 'draft', expectedRevision: revision, clientId: 'ai-draft-e2e' }),
            })
            return response.ok
          }, { id: ids.xiaohongshu, revision: detail.data.revision })
          expect(ok).toBe(true)
        },
      },
      {
        channel: 'douyin',
        id: ids.douyin,
        path: `/douyin/films/${ids.douyin}`,
        idea: '写一条视频说明',
        patch: { title: '视频更新后的标题', caption: '第一段视频说明写回。' },
        text: '第一段视频说明写回',
      },
    ]
    for (const [channel, id] of Object.entries(ids) as Array<[keyof typeof ids, string]>) cleanups.push(createDraftFixture(channel, id))
    for (const item of cases) {
      await item.prepare?.()
      await page.goto(item.path, { waitUntil: 'domcontentloaded' })
      await settleLaunch(page)
      const id = await activeId(page)
      expect(id).toBe(item.id)
      targets.push([item.channel, id])
      const popup = await startDraftFlow(page, item.idea)
      await start(client, item.channel, id, '开始写稿')
      await expect(popup).toHaveClass(/is-running/)
      const detail = await callJson<{ revision: string }>(client, 'get_item', { channel: item.channel, id })
      const saved = await callJson<{ revision: string }>(client, 'save_item', {
        channel: item.channel,
        id,
        expectedRevision: detail.data.revision,
        patch: item.patch,
      })
      expect(saved.ok).toBe(true)
      await expect(page.locator('.pane-preview')).toContainText(item.text)
      await expect.poll(async () => page.locator('.pane-doc-ship .body-card-updated').count()).toBeGreaterThan(0)
      expect(await page.locator('.pane-doc-ship .body-card-updated').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('ai-draft-block-updated')
      await finish(client, item.channel, id, 'failed', '测试结束')
      await expect(popup).toHaveClass(/is-failed/)
    }
  } finally {
    await clearDraftSessions(page, targets)
    for (const cleanup of cleanups) cleanup()
    await client.close().catch(() => undefined)
  }
})

test('AI 成稿暗色外观：令牌表面与微光在深色下保持清晰', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' })
  await page.setViewportSize(LAPTOP_VIEWPORT)
  await page.goto('/wechat/articles/01', { waitUntil: 'domcontentloaded' })
  await settleLaunch(page)
  await page.getByRole('button', { name: 'AI 成稿', exact: true }).click()
  const popup = page.locator('.ai-draft-popover')
  await expect(popup).toBeVisible()
  await expect(popup).toHaveCSS('opacity', '1')
  await settleAnimations(popup)
  const a11y = await new AxeBuilder({ page }).include('.ai-draft-popover').analyze()
  const blocking = a11y.violations.filter((row) => row.impact === 'serious' || row.impact === 'critical')
  expect(blocking.map((row) => row.id)).toEqual([])
  await page.screenshot({ path: path.join(shotsDir, 'dark-idle.png') })

  // 窄屏下两栏改为上下排列，弹窗不出界、页面不出现横向滚动。
  await page.setViewportSize({ width: 390, height: 844 })
  const narrow = await popup.boundingBox()
  expect(narrow).not.toBeNull()
  expect(narrow!.x).toBeGreaterThanOrEqual(0)
  expect(narrow!.x + narrow!.width).toBeLessThanOrEqual(391)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  await page.screenshot({ path: path.join(shotsDir, 'narrow-idle.png') })
})
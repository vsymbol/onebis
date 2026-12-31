import path from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { expectEqualSegmentWidths } from './segmentWidths.ts'

const shotsDir = path.resolve(import.meta.dirname, '../../.tmp/mcp-shots')

test('MCP B′ 手机布局保留完整拓扑，页头与指标不重叠', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/mcp/tools', (route) => route.abort('failed'))
  await page.goto('/mcp', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.capability-filter-error')).toBeVisible()
  await expect(page.locator('.mcp-host-row')).toHaveCount(13)
  await page.unroute('**/api/mcp/tools')
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(17)
  await page.getByRole('searchbox', { name: '搜索工具' }).fill('save_item')
  await page.locator('.capability-rail .skills-item__select', { hasText: '保存稿件' }).click()
  await expect(page.locator('.mcp-parameter-table')).toBeVisible()

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  const topbar = page.locator('.mcp-topbar')
  const title = await topbar.locator('h1').boundingBox()
  const endpoint = await topbar.locator('.mcp-tag').boundingBox()
  expect(title && endpoint).toBeTruthy()
  expect(title!.x + title!.width).toBeLessThanOrEqual(endpoint!.x + 1)
  const kpiHeads = await page.locator('.mcp-kpi-head').evaluateAll((nodes) =>
    nodes.map((node) => ({ text: node.textContent, height: node.getBoundingClientRect().height })))
  for (const row of kpiHeads) expect(row.height, row.text ?? '').toBeLessThan(28)
  const railHeight = (await page.locator('.capability-rail').boundingBox())?.height ?? 0
  expect(railHeight).toBeGreaterThan(180)
  expect(railHeight).toBeLessThanOrEqual(331)
  await page.getByRole('searchbox', { name: '搜索工具' }).fill('')
  const lastTool = page.locator('.capability-rail .skills-item__select').last()
  await lastTool.scrollIntoViewIfNeeded()
  await expect(lastTool).toBeVisible()
  await expect(page.locator('.mcp-flow-canvas')).toBeVisible()
  await expect(page.locator('.mcp-host-row')).toHaveCount(13)
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('.mcp-flow-cap-meta')].every(
        (element) => element.scrollWidth <= element.clientWidth + 1,
      ),
    ),
  ).toBe(true)
})

test('MCP B′ 拓扑：三列顶对齐、连线跟随实测行高、品牌图标同源', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 1000 })
  await page.goto('/mcp', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.mcp-host-row')).toHaveCount(13)
  await expect(page.locator('.mcp-flow-canvas')).toBeVisible()
  await page.waitForFunction(() => document.querySelectorAll('.mcp-wire-base').length === 18)
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.mcp-host-icon')].every(
      (node) => (node as HTMLImageElement).complete && (node as HTMLImageElement).naturalWidth > 0,
    ),
  )

  const geometry = await page.evaluate(() => {
    const box = (selector: string) => {
      const element = document.querySelector(selector)
      if (!element) throw new Error(selector)
      const rect = element.getBoundingClientRect()
      return { y: rect.y, width: rect.width, height: rect.height }
    }
    const capList = document.querySelector('.mcp-flow-cap-stack') as HTMLElement
    const hostList = document.querySelector('.mcp-host-stack') as HTMLElement
    const capRect = capList.getBoundingClientRect()
    const centerYs = (list: HTMLElement, selector: string) => {
      const top = list.getBoundingClientRect().top
      return [...list.querySelectorAll<HTMLElement>(selector)].map((row) => {
        const rect = row.getBoundingClientRect()
        return rect.top - top + rect.height / 2
      })
    }
    const bridges = [...document.querySelectorAll('.mcp-flow-wire')]
    const dValues = (bridge: Element) =>
      [...bridge.querySelectorAll('path.mcp-wire-base')].map((path) => path.getAttribute('d') ?? '')
    const left = dValues(bridges[0])
    const right = dValues(bridges[1])
    const hub = document.querySelector('.mcp-hub')!.getBoundingClientRect()
    return {
      top: [box('.mcp-flow-cap-stack').y, box('.mcp-hub').y, box('.mcp-flow-client-stack').y],
      hubCenter: hub.top - capRect.top + hub.height / 2,
      capYs: centerYs(capList, '.mcp-flow-cap-row'),
      hostYs: centerYs(hostList, '.mcp-host-row'),
      leftStarts: left.map((d) => Number(d.match(/^M 0,([\d.]+)/)?.[1])),
      leftEnds: left.map((d) => Number(d.match(/86,([\d.]+)$/)?.[1])),
      rightStarts: right.map((d) => Number(d.match(/^M 0,([\d.]+)/)?.[1])),
      rightEnds: right.map((d) => Number(d.match(/86,([\d.]+)$/)?.[1])),
      icons: [...document.querySelectorAll('.mcp-host-icon')].map((image) => ({
        src: (image as HTMLImageElement).getAttribute('src'),
        width: (image as HTMLImageElement).naturalWidth,
      })),
      metaOverflow: [...document.querySelectorAll('.mcp-flow-cap-meta')].some(
        (element) => element.scrollWidth > element.clientWidth + 1,
      ),
      selectedSides: [...document.querySelectorAll('.mcp-wire-selected')].map((path) =>
        bridges.indexOf(path.closest('.mcp-flow-wire')!),
      ),
    }
  })

  expect(geometry.top[1]).toBeCloseTo(geometry.top[0], 1)
  expect(geometry.top[2]).toBeCloseTo(geometry.top[0], 1)
  expect(geometry.icons).toHaveLength(13)
  expect(geometry.icons.every((icon) => icon.width > 0 && icon.src?.startsWith('/host-icons/'))).toBe(true)
  expect(geometry.metaOverflow).toBe(false)
  expect(geometry.selectedSides).toEqual([1])
  expect(geometry.leftStarts).toHaveLength(5)
  expect(geometry.leftEnds).toHaveLength(5)
  expect(geometry.rightStarts).toHaveLength(13)
  expect(geometry.rightEnds).toHaveLength(13)
  geometry.leftEnds.forEach((y) => expect(y).toBeCloseTo(geometry.hubCenter, 1))
  geometry.rightStarts.forEach((y) => expect(y).toBeCloseTo(geometry.hubCenter, 1))
  geometry.leftStarts.forEach((y, index) => expect(y).toBeCloseTo(geometry.capYs[index], 1))
  geometry.rightEnds.forEach((y, index) => expect(y).toBeCloseTo(geometry.hostYs[index], 1))

  await page.setViewportSize({ width: 1440, height: 920 })
  await expect.poll(() =>
    page.evaluate(() =>
      [...document.querySelectorAll('.mcp-flow-cap-meta')].every(
        (element) => element.scrollWidth <= element.clientWidth + 1,
      ),
    ),
  ).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)

  await page.locator('[data-capability="items"]').click()
  await expect(page.locator('.mcp-flow-cap-row.is-selected')).toHaveCount(1)
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(10)
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('.mcp-wire-selected')].map((path) =>
        [...document.querySelectorAll('.mcp-flow-wire')].indexOf(path.closest('.mcp-flow-wire')!),
      ),
    ),
  ).toEqual([0])

  await page.locator('.mcp-host-select', { hasText: 'Cursor' }).click()
  await expect(page.locator('.mcp-insp-name')).toContainText('Cursor')
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('.mcp-wire-selected')].map((path) =>
        [...document.querySelectorAll('.mcp-flow-wire')].indexOf(path.closest('.mcp-flow-wire')!),
      ),
    ),
  ).toEqual([1])
})

test('MCP 控制台：B′ 座舱、能力拓扑、四项自检与宿主配置零跳动切换', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.goto('/mcp', { waitUntil: 'domcontentloaded' })

  await expect(page.getByRole('heading', { name: 'MCP 服务与接入' })).toBeVisible()
  await expect(page.locator('.mcp-cockpit')).toBeVisible()
  await expect(page.locator('.mcp-flow-canvas')).toBeVisible()
  await expect(page.locator('.mcp-host-row')).toHaveCount(13)

  // 等待本机伴生服务就绪并运行四项自检
  await expect(page.locator('.mcp-switch')).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 })
  await page.getByRole('button', { name: '检查', exact: true }).click()
  await expect(page.locator('.mcp-check-item')).toHaveCount(4, { timeout: 15_000 })

  // 浅色无障碍对比度与角色检查
  const a11yLight = await new AxeBuilder({ page }).analyze()
  const badLight = a11yLight.violations.filter((row) => row.impact === 'serious' || row.impact === 'critical')
  expect(badLight.map((row) => ({
    id: row.id,
    impact: row.impact,
    nodes: row.nodes.slice(0, 3).map((node) => ({ target: node.target, summary: node.failureSummary, html: node.html })),
  }))).toEqual([])

  await page.screenshot({ path: path.join(shotsDir, '07-live-onebis-mcp-light.png'), fullPage: true })

  // 每个宿主都能在 HTTP 与 stdio bridge 之间切换，包括 TOML 的 Codex。
  for (const name of ['Qoder IDE', 'Qoder CLI', 'CodeBuddy IDE', 'CodeBuddy CLI', 'VS Code', 'Gemini CLI', 'Windsurf', 'Codex']) {
    await page.locator('.mcp-host-select', { hasText: name }).click()
    await expect(page.locator('.mcp-insp-name')).toContainText(name)
    await page.getByRole('button', { name: 'stdio 桥接', exact: true }).click()
    await expect(page.locator('.mcp-code')).toContainText('onebis-mcp-stdio.mjs')
    await page.getByRole('button', { name: 'HTTP 直连', exact: true }).click()
    if (name === 'Codex') {
      await expect(page.locator('.mcp-code')).toContainText('bearer_token_env_var = "ONEBIS_MCP_TOKEN"')
    }
  }

  await page.locator('.mcp-host-select', { hasText: 'WorkBuddy' }).click()
  await expect(page.getByText('WorkBuddy · 接入向导')).toBeVisible()
  await page.getByRole('button', { name: 'stdio 桥接', exact: true }).click()
  await expect(page.locator('.mcp-code')).toContainText('onebis-mcp-stdio.mjs')

  // 左栏保留全部工具，可按名称或 ID 筛选；选中后，中栏显示注册表返回的参数和调用骨架。
  await page.locator('[data-capability="items"]').click()
  await expect(page.locator('.mcp-flow-cap-row.is-selected')).toHaveCount(1)
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(10)
  await page.getByRole('button', { name: /^全部 17$/ }).click()
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(17)
  await expect(page.locator('.capability-filters button')).toHaveCount(6)
  await expectEqualSegmentWidths(page.locator('.capability-filters button'))
  await page.getByRole('button', { name: /^稿件 10$/ }).click()
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(10)
  await page.getByRole('button', { name: /^附件 2$/ }).click()
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(2)
  await page.getByRole('button', { name: /^稿件 10$/ }).click()
  const toolFilter = page.getByRole('searchbox', { name: '搜索工具' })
  await expect.poll(() => toolFilter.evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('34px')
  await toolFilter.fill('save_item')
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(1)
  await page.locator('.capability-rail .skills-item__select', { hasText: '保存稿件' }).click()
  await expect(page.locator('.mcp-parameter-table')).toContainText('expectedRevision')
  await expect(page.locator('.mcp-parameter-table')).toContainText('必填')
  await expect(page.locator('.mcp-tool-example .mcp-code')).toContainText('"name": "save_item"')
  await expect(page.locator('.mcp-tool-properties')).toContainText('工具 ID')
  await expect(page.locator('.mcp-tool-properties')).toContainText('save_item')
  await toolFilter.fill('get_artifact')
  await expect(page.locator('.capability-filter-empty')).toContainText('没有符合当前筛选条件的工具')
  await page.getByRole('button', { name: '清除筛选', exact: true }).click()
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(17)
  await page.getByRole('button', { name: /^稿件 10$/ }).click()
  await toolFilter.fill('save_item')
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(1)
  await toolFilter.fill('')
  await page.getByRole('button', { name: /^全部 17$/ }).click()
  await expect(page.locator('.mcp-insp-body .mcp-check-item')).toHaveCount(4)
  await page.getByRole('button', { name: '重新检查', exact: true }).click()
  await expect(page.getByRole('button', { name: '重新检查', exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.mcp-tool-properties')).toContainText('save_item')
  await toolFilter.fill('list_items')
  await page.locator('.capability-rail .skills-item__select', { hasText: '列出稿件' }).click()
  await expect(page.locator('.mcp-parameter-table')).toContainText('draft | review | published')
  await expect(page.locator('.mcp-parameter-table')).not.toContainText('null')
  await expect(page.locator('.mcp-tool-example .mcp-code')).not.toContainText('"stage"')
  await expect(page.locator('.mcp-tool-example .mcp-code')).not.toContainText('"limit"')
  await toolFilter.fill('没有这个工具')
  await expect(page.locator('.capability-filter-empty')).toContainText('没有符合当前筛选条件的工具')
  await page.getByRole('button', { name: '清除筛选', exact: true }).click()
  await expect(toolFilter).toHaveValue('')
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(17)
  await toolFilter.press('ArrowDown')
  await expect(page.locator('.capability-rail .skills-item__select:focus')).toHaveCount(1)
  await expect(page.locator('.capability-rail [aria-current="true"]')).toHaveCount(1)
  await expect(page.locator('.mcp-flow-canvas')).toBeVisible()

  // 深色外观只用来核对拓扑和检视台仍能切换。浅色对比度由 a11y.spec 覆盖。
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.locator('.mcp-host-select', { hasText: 'Cursor' }).click()
  await page.screenshot({ path: path.join(shotsDir, '08-live-onebis-mcp-dark.png'), fullPage: true })

  // 验证物理启停开关可真实停止并重新拉起本机伴生进程
  await page.locator('.mcp-switch').click()
  await expect(page.locator('.mcp-switch')).toHaveAttribute('aria-checked', 'false', { timeout: 10_000 })
  await page.locator('.mcp-switch').click()
  await expect(page.locator('.mcp-switch')).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 })
})

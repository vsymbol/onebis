import { expect, test, type Locator } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { contentRevision } from '../../src/core/itemStore.ts'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'
import { expectEqualSegmentWidths } from './segmentWidths.ts'
import { e2eOrigin } from './origin.ts'
import { deskFetch } from './deskAuth.ts'
import { THREE_PANE_VIEWPORT } from './deskViewport.ts'
import { settleLaunch, settleLayout } from './motion.ts'

test.describe.configure({ mode: 'serial' })

async function openWrite(scope: Locator) {
  await scope.hover()
  await scope.getByRole('button', { name: '写稿', exact: true }).click()
}

const FAKE_LINE = '本机模型默认不常驻内存。'
const FAKE_PICK = '写完就从内存卸掉。'
const LONG_DIFF_ROWS = [
  ['应用启动时会读取本地配置。', '应用启动时会读取本地配置。'],
  ['保存配置时直接覆盖旧文件。', '保存配置时先把完整内容写入临时文件。'],
  ['读取配置后立即解析 JSON。', '读取配置后立即解析 JSON。'],
  ['解析失败时把配置当成空对象。', '解析失败时保留旧配置，并向用户说明原因。'],
  ['写入过程由同一个函数负责。', '写入过程由同一个函数负责。'],
  ['函数内部没有检查返回值。', '函数会检查每次写入的返回值，失败就停止后续步骤。'],
  ['临时文件与正式文件放在同一目录。', '临时文件与正式文件放在同一目录。'],
  ['写入结束后直接删除临时文件。', '写入结束并回读一致后，才用临时文件替换正式文件。'],
  ['应用再次启动时重复读取流程。', '应用再次启动时重复读取流程。'],
  ['读取不到配置就使用默认配置。', '读取不到配置时先检查备份，再决定是否使用默认配置。'],
  ['这组步骤覆盖正常保存场景。', '这组步骤覆盖正常保存场景。'],
  ['测试只检查函数是否执行完成。', '测试还会模拟中途失败，确认旧文件没有被破坏。'],
  ['错误信息会写入运行日志。', '错误信息会写入运行日志。'],
  ['日志只记录失败发生的时间。', '日志会记录失败步骤和返回值，方便定位问题。'],
  ['界面会显示保存是否成功。', '界面会显示保存是否成功。'],
  ['保存失败时界面没有后续指引。', '保存失败时界面会保留未保存状态，并允许用户重试。'],
  ['整个流程不依赖网络连接。', '整个流程不依赖网络连接。'],
  ['所有数据都拼接成一行文本。', '数据按 JSON 格式序列化，换行和字段结构都会保留。'],
  ['最后由作者核对保存结果。', '最后由作者核对保存结果。'],
  ['核对时只看文件是否存在。', '核对时还要比较文件内容，确认写入结果完整一致。'],
] as const
const LONG_DIFF_BEFORE = LONG_DIFF_ROWS.map(([before]) => before).join('')
const LONG_DIFF_AFTER = LONG_DIFF_ROWS.map(([, after]) => after).join('')

test.beforeEach(async () => {
  // 本机模型由空闲计时器释放。每条用例从明确的停止态开始，避免上一条用例的释放计时器
  // 在本次请求启动时争抢运行时，导致请求被当成失败。
  const origin = e2eOrigin()
  try {
    await deskFetch(`${origin}/api/llm/stop`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
    })
  } catch {
    /* desk already down */
  }
})

test.afterAll(async () => {
  const origin = e2eOrigin()
  try {
    await deskFetch(`${origin}/api/llm/stop`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
    })
  } catch {
    /* desk already down */
  }
})

test('本机插件可加载、测试连接并释放', async ({ page }) => {
  await page.goto('/llm')
  await expect(page.getByRole('heading', { name: '模型', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '连接方式' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '当前接口' })).toBeVisible()
  await expect(page.getByRole('radio', { name: '本机插件' })).toBeChecked()
  await expect(page.locator('.capability-rail [aria-current="true"]')).toContainText('Qwen3 8B')
  await expect(page.locator('.capability-rail [aria-current="true"]')).toContainText('8bit · 约 8.45 GB')
  await expect(page.locator('.llm-endpoint-properties')).toContainText('OpenAI 兼容')
  await expect(page.locator('.llm-endpoint-properties')).toContainText('本机推理')
  const endpointFilter = page.getByRole('searchbox', { name: '搜索模型或接口' })
  await endpointFilter.fill('external-does-not-exist')
  await expect(page.locator('.capability-filter-empty')).toContainText('没有符合当前筛选条件的模型或接口')
  await endpointFilter.fill('Qwen3 14B')
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(1)
  await endpointFilter.fill('')
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(2)
  await page.getByRole('button', { name: /^本机 2$/ }).click()
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(2)
  await page.getByRole('button', { name: /^外部 0$/ }).click()
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(0)
  await page.getByRole('button', { name: /^全部 2$/ }).click()
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(2)
  await expectEqualSegmentWidths(page.locator('.capability-filters button'))
  await expect(page.getByText('量化与体积')).toHaveCount(0)
  await expect(page.getByText('Qwen3-8B-MLX-8bit')).toBeVisible()
  await expect(page.locator('.llm-body .llm-note')).toHaveText(
    '可以先加载模型，也可以直接选择“写稿”，系统会先加载模型',
  )
  const chip = page.locator('.ai-nav-link[href="/llm"]')
  await expect(chip).toContainText('未加载')
  await expect(page.locator('.llm-plugin-detail')).toHaveText('选择“加载”，把模型载入内存，完成后即可生成')
  await expect(page.getByRole('form', { name: '启动参数' }).locator('[name="idleMinutes"]')).toHaveValue('15')
  await expect(page.locator('.llm-inspector-card')).toContainText('一段时间无请求后，模型会自动释放内存')
  await expect(page.locator('.llm-usage-kicker')).toHaveText(/至今$/)
  await expect(page.locator('.llm-usage-card')).toContainText('上次')
  await expect(page.locator('.llm-usage-card')).not.toContainText('速度')
  await expect(page.locator('.llm-usage-card')).not.toContainText('写稿参数')
  await expect(page.locator('.llm-usage-card')).not.toContainText('最近一次')
  await expect(page.locator('.llm-usage-card dt')).toHaveText(['生成', '提示词', '输出', '上次'])
  await expect(page.getByRole('form', { name: '写稿参数' })).toBeVisible()
  await expect(page.getByRole('form', { name: '写稿参数' }).locator('[name="temperature"]')).toHaveValue('')
  await expect(page.getByRole('form', { name: '写稿参数' }).locator('[name="temperature"]')).toHaveAttribute('placeholder', '使用默认值')
  await expect(page.getByRole('form', { name: '写稿参数' }).locator('[name="maxTokens"]')).toHaveValue('2048')
  const paramOverflow = await page.locator('.llm-num').evaluateAll((labels) => labels
    .filter((label) => label.scrollWidth > label.clientWidth + 1)
    .map((label) => label.textContent?.trim() ?? ''))
  expect(paramOverflow).toEqual([])
  await expect(page.getByRole('button', { name: '清除密钥' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '加载模型' })).toHaveClass(/(?:^|\s)bg-accent(?:\s|$)/)
  await expect(page.getByRole('button', { name: '测试连接' })).not.toHaveClass(/(?:^|\s)bg-accent(?:\s|$)/)
  await page.screenshot({ path: 'test-results/llm-console-unloaded.png', fullPage: true })
  await page.getByRole('button', { name: '测试连接' }).click()
  await expect(page.locator('.llm-test-fail')).toHaveText(/未加载/)
  await page.getByRole('button', { name: '加载模型' }).click()
  await expect(chip).toContainText(/正在加载|就绪/)
  await expect(page.locator('.llm-plugin-detail')).toContainText(/可以生成/)
  await expect(page.locator('.llm-body .llm-note')).toHaveText('在稿件中选择“写稿”，即可使用已载入的本机模型')
  await expect(page.locator('.ai-nav-link[href="/llm"]')).toContainText(/就绪/)
  await page.getByRole('button', { name: '测试连接' }).click()
  await expect(page.locator('.llm-test-ok')).toHaveText('连接测试：已连通')
  await page.screenshot({ path: 'test-results/llm-console-ready.png', fullPage: true })
  await page.getByRole('button', { name: '释放模型' }).click()
  await expect(page.locator('.llm-plugin-detail')).toHaveText('选择“加载”，把模型载入内存，完成后即可生成')
  await expect(page.locator('.llm-body .llm-note')).toHaveText(
    '可以先加载模型，也可以直接选择“写稿”，系统会先加载模型',
  )
  const save14B = page.waitForResponse(
    (response) => response.url().includes('/api/llm/endpoint') && response.request().method() === 'POST',
  )
  let markSaveRequested: () => void = () => undefined
  const saveRequested = new Promise<void>((resolve) => { markSaveRequested = resolve })
  let releaseSave: () => void = () => undefined
  const saveGate = new Promise<void>((resolve) => { releaseSave = resolve })
  await page.route('**/api/llm/endpoint', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    markSaveRequested()
    await saveGate
    await route.continue()
  })
  await page.locator('.capability-rail .skills-item__select', { hasText: 'Qwen3 14B' }).click()
  await saveRequested
  await expect(page.locator('.capability-rail [aria-current="true"]')).toContainText('Qwen3 14B')
  await expect(page.locator('.llm-model-kpi')).toContainText('Qwen3 14B')
  await expect(page.locator('.llm-model-kpi')).toContainText('8bit · 约 15.2 GB')
  await expect(page.locator('.llm-endpoint-properties')).toContainText('8bit · 约 15.2 GB')
  await expect(page.locator('.llm-form .llm-val').filter({ hasText: 'Qwen3-14B-MLX-8bit' })).toBeVisible()
  releaseSave()
  await save14B
  await page.unroute('**/api/llm/endpoint')
  await expect(page.getByText('Qwen3-14B-MLX-8bit')).toBeVisible()
  await page.locator('.capability-rail .skills-item__select', { hasText: 'Qwen3 8B' }).click()
  await expect(page.locator('.capability-rail [aria-current="true"]')).toContainText('Qwen3 8B')
  const writeForm = page.getByRole('form', { name: '写稿参数' })
  await writeForm.locator('[name="temperature"]').fill('0.2')
  await writeForm.locator('[name="maxTokens"]').fill('512')
  await writeForm.getByRole('button', { name: '保存' }).click()
  await expect(writeForm.locator('[name="temperature"]')).toHaveValue('0.2')
  await expect(writeForm.locator('[name="maxTokens"]')).toHaveValue('512')
  await writeForm.locator('[name="temperature"]').fill('0.7')
  await writeForm.locator('[name="maxTokens"]').fill('2048')
  await writeForm.getByRole('button', { name: '保存' }).click()
  await expect(writeForm.locator('[name="temperature"]')).toHaveValue('0.7')
  // 还原为默认值，避免残留影响后续用例与视觉基线
  await writeForm.locator('[name="temperature"]').fill('')
  await writeForm.locator('[name="maxTokens"]').fill('2048')
  await writeForm.getByRole('button', { name: '保存' }).click()
  await expect(writeForm.locator('[name="temperature"]')).toHaveValue('')
  const idleForm = page.getByRole('form', { name: '启动参数' })
  await idleForm.locator('[name="idleMinutes"]').fill('5')
  await idleForm.getByRole('button', { name: '保存' }).click()
  await expect(page.getByRole('form', { name: '启动参数' }).locator('[name="idleMinutes"]')).toHaveValue('5')
  await idleForm.locator('[name="idleMinutes"]').fill('15')
  await idleForm.getByRole('button', { name: '保存' }).click()
  await expect(page.getByRole('form', { name: '启动参数' }).locator('[name="idleMinutes"]')).toHaveValue('15')
})

test('能力页与稿件栏共享宽度偏好和拖拽范围', async ({ page }) => {
  await page.setViewportSize(THREE_PANE_VIEWPORT)
  await page.goto('/llm')
  await expect(page.locator('.capability-rail')).toBeVisible()
  await settleLaunch(page)
  const rail = page.locator('.capability-rail')
  const grip = page.locator('.llm-layout > .list-grip')
  const box = await rail.boundingBox()
  const handle = await grip.boundingBox()
  expect(box).not.toBeNull()
  expect(handle).not.toBeNull()
  await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + 120)
  await page.mouse.down()
  await page.mouse.move(box!.x + 340, handle!.y + 120, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => rail.evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(340)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('studio-list-width'))).toBe('340')

  await page.goto('/skills')
  await expect(page.locator('.capability-rail')).toBeVisible()
  await expect.poll(() => page.locator('.capability-rail').evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(340)
  await page.goto('/mcp')
  await expect(page.locator('.capability-rail')).toBeVisible()
  await expect.poll(() => page.locator('.capability-rail').evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(340)
  await page.goto('/wechat')
  await expect(page.locator('.pane-list')).toBeVisible()
  await expect.poll(() => page.locator('.pane-list').evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(340)

  await page.goto('/llm')
  await settleLaunch(page)
  await expect.poll(() => rail.evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(340)
  await settleLayout(page)
  const restored = await rail.boundingBox()
  const restoredHandle = await grip.boundingBox()
  await page.mouse.move(restoredHandle!.x + restoredHandle!.width / 2, restoredHandle!.y + 120)
  await page.mouse.down()
  await page.mouse.move(restored!.x + 280, restoredHandle!.y + 120, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('studio-list-width'))).toBe('280')
})

test('模型手机布局保留筛选和写稿表单，指标不挤成竖排', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/llm')
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  const kpiHeads = await page.locator('.console-kpi-head').evaluateAll((nodes) =>
    nodes.map((node) => ({ text: node.textContent, height: node.getBoundingClientRect().height })))
  for (const row of kpiHeads) expect(row.height, row.text ?? '').toBeLessThan(28)
  const railHeight = (await page.locator('.capability-rail').boundingBox())?.height ?? 0
  expect(railHeight).toBeGreaterThan(180)
  expect(railHeight).toBeLessThanOrEqual(331)
  const writeForm = page.getByRole('form', { name: '写稿参数' })
  await writeForm.scrollIntoViewIfNeeded()
  await expect(writeForm).toBeVisible()
})

test('外部接口可以新增多条、编辑、切换、测试和删除，密钥不回显也不落普通配置', async ({ page }) => {
  const probe = createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end('data: {"choices":[{"delta":{"content":"好"}}]}\n\ndata: [DONE]\n\n')
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const address = probe.address()
  const probePort = typeof address === 'object' && address ? address.port : 0
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/llm')
  const add = page.getByRole('button', { name: '添加外部接口', exact: true })
  const settingsFile = path.join(process.env.STUDIO_CONFIG_DIR!, 'llm.json')

  async function addRemote(name: string, port: number, model: string, key?: string) {
    await add.first().click()
    const dialog = page.getByRole('dialog', { name: '添加外部接口' })
    await dialog.getByLabel('连接名称').fill(name)
    await dialog.getByLabel('接口地址').fill(`http://127.0.0.1:${port}/v1`)
    await dialog.getByLabel('模型名称').fill(model)
    if (key) await dialog.getByLabel('API 密钥').fill(key)
    // 模型页每 2 秒轮询一次连接列表；填完草稿后再等一次轮询响应落进界面，确认草稿名没被新连接对象重置。
    await dialog.getByLabel('连接名称').fill(`${name}草稿`)
    const polled = page.waitForResponse((response) =>
      response.request().method() === 'GET' && new URL(response.url()).pathname === '/api/llm')
    await polled
    await settleLayout(page)
    await expect(dialog.getByLabel('连接名称')).toHaveValue(`${name}草稿`)
    await dialog.getByLabel('连接名称').fill(name)
    await dialog.getByRole('button', { name: '保存并使用' }).click()
    await expect(dialog).toHaveCount(0)
  }

  await addRemote('失效写作接口', 19999, 'demo', 'browser-secret-one')
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(3)
  await expect(page.locator('.llm-endpoint-properties')).toContainText('失效写作接口')
  await expect(page.locator('.llm-endpoint-properties')).toContainText('已保存')
  await expect(page.locator('body')).not.toContainText('browser-secret-one')
  await expect(page.locator('.llm-body .llm-note')).toHaveText('在稿件中选择“写稿”后，将通过已保存的外部接口请求 demo')
  await page.getByRole('button', { name: '测试连接' }).click()
  await expect(page.locator('.llm-test-fail')).toHaveText(/无法连接模型服务/)
  await expect(page.locator('body')).not.toContainText('fetch failed')
  await page.screenshot({ path: 'test-results/llm-console-remote.png', fullPage: true })

  await addRemote('备用本机兼容接口', probePort, 'missing-name', 'browser-secret-two')
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(4)
  await expect(page.locator('.llm-model-kpi')).toContainText('missing-name')
  await page.locator('.capability-rail .skills-item__select', { hasText: '失效写作接口' }).click()
  await expect(page.locator('.llm-model-kpi')).toContainText('demo')
  await page.locator('.capability-rail .skills-item__select', { hasText: '备用本机兼容接口' }).click()
  await page.getByRole('button', { name: '测试连接' }).click()
  await expect(page.locator('.llm-test-ok')).toHaveText('连接测试：已连通')

  const writeForm = page.getByRole('form', { name: '写稿参数' })
  const temperature = writeForm.getByLabel('温度')
  await temperature.fill('0.4')
  await writeForm.getByRole('button', { name: '保存', exact: true }).click()
  await expect(temperature).toHaveValue('0.4')
  await temperature.fill('')
  await writeForm.getByRole('button', { name: '保存', exact: true }).click()
  await expect(temperature).toHaveValue('')
  await expect(writeForm.getByRole('button', { name: '保存', exact: true })).toHaveCount(0)
  const savedSettings = JSON.parse(readFileSync(settingsFile, 'utf8')) as { write: { temperature: number | null } }
  expect(savedSettings.write.temperature).toBe(null)

  await page.getByRole('button', { name: '编辑连接' }).click()
  const dialog = page.getByRole('dialog', { name: '编辑 备用本机兼容接口' })
  await expect(dialog.getByLabel('API 密钥')).toHaveValue('')
  await dialog.getByLabel('连接名称').fill('已改名的备用接口')
  await dialog.getByLabel('API 密钥').fill('rotated-browser-secret')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.capability-rail')).toContainText('已改名的备用接口')
  await expect(page.locator('body')).not.toContainText('rotated-browser-secret')

  await page.locator('.capability-rail .skills-item__select', { hasText: 'Qwen3 8B' }).click()
  await expect(page.getByRole('radio', { name: '本机插件' })).toBeChecked()
  await expect(page.getByRole('radio', { name: '外部接口' })).toBeEnabled()
  await page.locator('.capability-rail .skills-item__select', { hasText: '已改名的备用接口' }).click()
  await expect(page.getByRole('radio', { name: '外部接口' })).toBeChecked()
  await expect(page.locator('.llm-endpoint-properties')).toContainText('已改名的备用接口')

  await page.locator('.capability-rail .skills-item__select', { hasText: '失效写作接口' }).click()
  await page.getByRole('button', { name: '删除连接' }).click()
  let confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('删除“失效写作接口”？')
  await expect(confirm.getByRole('button', { name: '取消' })).toBeFocused()
  await confirm.getByRole('button', { name: '取消' }).click()
  await expect(confirm).toHaveCount(0)
  await page.getByRole('button', { name: '删除连接' }).click()
  confirm = page.getByRole('alertdialog')
  await confirm.getByRole('button', { name: '删除连接', exact: true }).click()
  await expect(confirm).toHaveCount(0)
  await expect(page.locator('.capability-rail .skills-item')).toHaveCount(3)
  await expect(page.getByRole('radio', { name: '本机插件' })).toBeChecked()

  const settings = readFileSync(settingsFile, 'utf8')
  expect(settings).toContain('已改名的备用接口')
  expect(settings).not.toContain('browser-secret')
  expect(settings).not.toContain('rotated-browser-secret')
  await new Promise<void>((resolve, reject) => probe.close((err) => (err ? reject(err) : resolve())))
})

test('改稿栏可以对当前字段采用生成，空闲后释放', async ({ page }) => {
  await page.goto('/wechat')
  const title = page.locator('.ship-title')
  await expect(title).toBeVisible()
  const original = await title.inputValue()
  const titleCard = page.locator('.body-card').filter({ has: title })
  await titleCard.hover()
  await expect(titleCard.getByRole('button', { name: '写稿', exact: true })).toBeVisible()
  await openWrite(titleCard)
  const askPop = page.getByRole('dialog', { name: '写稿' })
  await expect(askPop.locator('.llm-scheme-summary')).toContainText('当前会同时执行：理清')
  await askPop.locator('summary').click()
  await expect(askPop.getByRole('checkbox', { name: '理清' })).toBeChecked()
  await expect(askPop.getByRole('checkbox', { name: '缩写' })).not.toBeChecked()
  await expect(askPop.getByRole('checkbox', { name: '补解释' })).not.toBeChecked()
  const hintBar = askPop.locator('.llm-scheme-hintbar')
  await expect(hintBar).toContainText('指向或聚焦一种写作方式时')
  const clarifyScheme = askPop.locator('label.llm-scheme').filter({ hasText: /^理清/ })
  await clarifyScheme.hover()
  await expect(hintBar).toContainText('整理现有文字')
  await askPop.getByRole('checkbox', { name: '理清' }).focus()
  await expect(hintBar).toContainText('整理现有文字')
  await askPop.getByRole('checkbox', { name: '缩写' }).check()
  const summary = askPop.locator('.llm-scheme-summary')
  const trim = askPop.locator('.llm-scheme-trim')
  await expect(askPop.locator('.llm-decision')).toContainText('表达比较')
  await expect(summary).toContainText('当前会同时执行：理清 · 缩写')
  await askPop.getByRole('checkbox', { name: '补解释' }).check()
  await expect(trim).toContainText('本次先生成前 2 份')
  await expect(trim).toContainText('补解释')
  await askPop.getByRole('checkbox', { name: '更直白' }).check()
  await expect(trim).toContainText('更直白')
  await askPop.getByRole('checkbox', { name: '更直白' }).uncheck()
  await askPop.getByRole('checkbox', { name: '补解释' }).uncheck()
  await expect(summary).toContainText('当前会同时执行：理清 · 缩写')
  await expect(trim).toHaveCount(0)
  await askPop.getByRole('checkbox', { name: '缩写' }).uncheck()
  await expect(summary).toContainText('当前会同时执行：理清')
  await askPop.getByRole('checkbox', { name: '理清' }).uncheck()
  await expect(summary).toContainText('还没有选择写作方式')
  await expect(askPop.getByRole('button', { name: '写稿', exact: true })).toBeDisabled()
  await askPop.getByRole('checkbox', { name: '理清' }).check()
  await askPop.getByRole('checkbox', { name: '缩写' }).check()
  const ask = askPop.getByPlaceholder(/例如/)
  await expect(ask).toBeVisible()
  await ask.press('Enter')
  const pop = page.getByRole('dialog', { name: /写稿|查看/ })
  await expect(pop.locator('.llm-write-status')).toContainText(/正在加载|正在生成|内容已生成/)
  await expect(page.getByRole('button', { name: '停止' }).or(page.getByRole('button', { name: /^采用/ }))).toBeVisible()
  await expect(pop.locator('.llm-progress').or(pop.locator('.llm-caret')).or(page.getByRole('button', { name: /^采用/ }))).toBeVisible()
  await page.screenshot({ path: 'test-results/llm-field-writing.png', fullPage: true })
  await expect(page.getByRole('button', { name: /^采用/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^采用/ })).toHaveClass(/bg-accent/)
  await expect(page.getByRole('button', { name: '都不采用，补充要求后重试' })).toBeVisible()
  await expect(title).toHaveValue(original)
  await expect(pop).toContainText(FAKE_LINE)
  await expect(page.getByRole('tab', { name: '理清' })).toBeVisible()
  await expect(page.getByRole('tab', { name: '缩写' })).toBeVisible()
  await expect(pop.locator('.llm-diff')).toContainText('主要差异')
  await page.getByRole('tab', { name: '缩写' }).click()
  await expect(pop.locator('.llm-hunks')).toContainText('卸掉')
  await expect(pop.locator('.llm-think')).toContainText('思考过程')
  await expect(pop.locator('.llm-think')).toContainText('先看这一处要写什么。')
  const view = page.viewportSize()
  const sideBox = await pop.boundingBox()
  expect(view).toBeTruthy()
  expect(sideBox, '方案浮层应限制高度').toBeTruthy()
  expect(sideBox!.height).toBeLessThanOrEqual(Math.min(view!.height * 0.8, 36 * 16) + 1)
  await expect(pop.locator('.llm-write-status')).toContainText(/内容已生成/)
  await expect(page.locator('.ai-nav-link[href="/llm"]')).toContainText(/就绪|正在生成/)
  await page.screenshot({ path: 'test-results/llm-field-review.png', fullPage: true })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: '查看' })).toHaveCount(0)
  const viewDrafts = page.getByRole('button', { name: '查看', exact: true }).first()
  await expect(viewDrafts).toBeVisible()
  await viewDrafts.click()
  await expect(page.getByRole('dialog', { name: '查看' })).toContainText(FAKE_PICK)
  await page.getByRole('button', { name: /^采用/ }).click()
  await expect(page.getByRole('dialog', { name: '查看' })).toHaveCount(0)
  await expect(title).toHaveValue(FAKE_PICK)
  if (original && original !== FAKE_PICK) {
    const restored = page.waitForResponse(
      (res) =>
        res.request().method() === 'PATCH' &&
        res.url().includes('/api/articles/') &&
        res.ok() &&
        (res.request().postDataJSON() as { title?: string } | null)?.title === original,
    )
    await title.fill(original)
    await title.blur()
    await restored
    await expect(title).toHaveValue(original)
  }
  await expect(page.locator('.ai-nav-link[href="/llm"]')).toContainText(/就绪|正在释放|未加载/)
  await expect(page.locator('.ai-nav-link[href="/llm"]')).toContainText('未加载', { timeout: 12_000 })
  await page.goto('/llm')
  await expect(page.locator('.llm-usage-card')).toContainText(/token\/秒/i)
})

test('摘要栏也可以生成', async ({ page }) => {
  await page.goto('/wechat/articles/01')
  const digest = page.getByRole('textbox', { name: '摘要' })
  await expect(digest).toBeVisible()
  const card = page.locator('.body-card').filter({ has: digest })
  await openWrite(card)
  await page.getByRole('dialog', { name: '写稿' }).getByPlaceholder(/例如/).press('Enter')
  const reviewPop = page.getByRole('dialog', { name: /写稿|查看/ })
  await expect(reviewPop.locator('.llm-write-status')).toContainText(/正在加载|正在生成|内容已生成/)
  const adopt = page.getByRole('button', { name: /^采用(勾选的 \d+ 处(?:改动)?)?$/ })
  await expect(adopt).toBeVisible()
  await expect(adopt).toHaveClass(/bg-accent/)
  await expect(page.getByRole('button', { name: '重新生成' }).or(page.getByRole('button', { name: '都不采用，补充要求后重试' }))).toBeVisible()
  await page.getByRole('button', { name: '取消' }).or(page.getByRole('button', { name: '保留当前稿' })).click()
  await expect(reviewPop).toHaveCount(0)
})

test('生成中可以停止', async ({ page }) => {
  await page.goto('/wechat')
  await openWrite(page.locator('.body-card').filter({ has: page.locator('.ship-title') }))
  await page.getByRole('dialog', { name: '写稿' }).getByPlaceholder(/例如/).press('Enter')
  await expect(page.getByRole('button', { name: '停止' })).toBeVisible()
  await page.getByRole('button', { name: '停止' }).click()
  await expect(page.getByRole('button', { name: '停止' })).toHaveCount(0)
})

test('差异编辑按句子展示十处改动，单滚动并可预览部分采纳结果', async ({ page }) => {
  const fixture = createStagedArticle('_studio-llm-partial-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify(
      {
        id: fixture.id,
        title: '本地配置的保存流程',
        status: 'draft',
        cover: { art: 'cover.png' },
        blocks: [{ type: 'paragraph', text: LONG_DIFF_BEFORE }],
      },
      null,
      2,
    )}\n`,
  )
  await page.route('**/api/llm/generate', async (route) => {
    const events = [
      { status: 'generating' },
      { delta: LONG_DIFF_AFTER, index: 0 },
      {
        done: true,
        usage: { at: Date.now(), promptTokens: 1, completionTokens: 1, durationMs: 1 },
        truncated: [],
      },
    ]
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: events.map((event) => `data: ${JSON.stringify(event)}`).join('\n\n'),
    })
  })
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    const paragraph = page.getByRole('textbox', { name: '段落', exact: true })
    await expect(paragraph).toHaveValue(LONG_DIFF_BEFORE)
    await openWrite(page.locator('.body-card').filter({ has: paragraph }))
    const pop = page.getByRole('dialog', { name: '写稿' })
    await pop.getByRole('textbox', { name: '写作要求' }).fill('把每处修改讲清楚。')
    await pop.getByRole('textbox', { name: '写作要求' }).press('Enter')
    const review = page.getByRole('dialog', { name: '查看' })
    const hunks = review.locator('.llm-hunk')
    await expect(hunks).toHaveCount(10)
    await expect(hunks.first().locator('del')).toHaveText(LONG_DIFF_ROWS[1][0])
    await expect(hunks.first().locator('ins')).toHaveText(LONG_DIFF_ROWS[1][1])
    await expect(review.locator('mark')).toHaveCount(0)
    // Popover 的定位可能晚于 starting-style 移除；连续两次读到同一纵坐标再记录 before。
    let previousY = Number.NaN
    await expect.poll(async () => {
      const y = await review.evaluate((element) => element.getBoundingClientRect().y)
      const settled = y === previousY
      previousY = y
      return settled ? y : Number.NaN
    }).not.toBeNaN()

    const body = review.locator('.llm-write-body')
    const scrollers = await review.evaluate((root) => {
      const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))]
      return elements
        .filter((element) => {
          const style = getComputedStyle(element)
          return /auto|scroll/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1
        })
        .map((element) => element.className)
    })
    expect(scrollers).toEqual(['llm-write-body scroll-fade-y'])
    const head = review.locator('.llm-write-head')
    const footer = review.locator('.llm-review-footer')
    const headBefore = await head.boundingBox()
    const footerBefore = await footer.boundingBox()
    await body.evaluate((element) => { element.scrollTop = element.scrollHeight })
    expect(await body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
    const headAfter = await head.boundingBox()
    const footerAfter = await footer.boundingBox()
    expect(headAfter?.y).toBe(headBefore?.y)
    expect(footerAfter?.y).toBe(footerBefore?.y)
    await body.evaluate((element) => { element.scrollTop = 0 })

    await hunks.first().getByRole('button', { name: '折叠' }).click()
    await expect(hunks.first().locator('del')).toHaveCount(0)
    await hunks.first().getByRole('button', { name: '展开' }).click()
    await expect(hunks.first().locator('del')).toBeVisible()
    await review.getByRole('button', { name: '取消全选' }).click()
    await expect(review.locator('input[type="checkbox"]:checked')).toHaveCount(0)
    await expect(review.getByRole('button', { name: '采用勾选的 0 处改动' })).toBeDisabled()
    await expect(review.locator('.llm-accept-note')).toHaveText('原文保持不变，请先勾选要采用的改动')
    await review.getByRole('button', { name: '全选', exact: true }).click()
    await expect(review.locator('input[type="checkbox"]:checked')).toHaveCount(10)
    await hunks.first().getByRole('checkbox').uncheck()
    await expect(hunks.first().locator('.llm-hunk-state')).toHaveText('保留原文')
    await page.screenshot({ path: 'test-results/llm-diff-sentence-hunks.png', fullPage: true })

    await review.locator('.llm-result summary').click()
    const preview = review.locator('.llm-result-preview')
    await expect(preview).toContainText(LONG_DIFF_ROWS[1][0])
    await expect(preview).toContainText(LONG_DIFF_ROWS[3][1])
    const expected = LONG_DIFF_ROWS.map(([before, after], index) => index === 1 ? before : after).join('')
    const saved = page.waitForResponse((response) => {
      if (response.request().method() !== 'PATCH' || !response.url().includes(`/api/articles/${fixture.id}`)) return false
      const patch = response.request().postDataJSON()
      return patch?.blockEdit?.block?.text === expected || patch?.blocks?.[0]?.text === expected
    })
    await review.getByRole('button', { name: '采用勾选的 9 处改动' }).click()
    await expect(review).toHaveCount(0)
    await expect(paragraph).toHaveValue(expected)
    expect((await saved).ok()).toBe(true)
    await expect(page.locator('.ship-save-chip')).toHaveText('已保存')
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

test('都不采用并带反馈重试', async ({ page }) => {
  const fixture = createStagedArticle('_studio-llm-decline-e2e')
  const article = {
    id: fixture.id,
    title: '甲本机模型默认不常驻内存。乙',
    cover: { art: 'cover.png' },
    blocks: [{ type: 'paragraph', text: '只用于重试测试。' }],
  }
  writeFileSync(fixture.sourcePath, `${JSON.stringify(article, null, 2)}\n`)
  const metaPath = path.join(path.dirname(fixture.sourcePath), 'item.json')
  const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as { title: string; revision: string }
  meta.title = article.title
  meta.revision = contentRevision(fixture.sourcePath)
  writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`)
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    const title = page.locator('.ship-title')
    await expect(title).toHaveValue('甲本机模型默认不常驻内存。乙')
    await openWrite(page.locator('.body-card').filter({ has: title }))
    const pop = page.getByRole('dialog', { name: '写稿' })
    await pop.locator('summary.llm-scheme-summary').click()
    await pop.getByRole('checkbox', { name: '缩写' }).check()
    await pop.getByRole('textbox', { name: '写作要求' }).press('Enter')
    const review = page.getByRole('dialog', { name: '查看' })
    await expect(review.getByRole('button', { name: '都不采用，补充要求后重试' })).toBeVisible()
    await review.getByRole('button', { name: '都不采用，补充要求后重试' }).click()
    // 草稿不采用：浮层收起回到表单态，标题保持原值；重新打开补写要求再试
    await expect(page.getByRole('dialog', { name: /写稿|查看/ })).toHaveCount(0)
    await expect(title).toHaveValue('甲本机模型默认不常驻内存。乙')
    await openWrite(page.locator('.body-card').filter({ has: title }))
    const form = page.getByRole('dialog', { name: '写稿' })
    await expect(form.getByRole('textbox', { name: '写作要求' })).toBeVisible()
    await form.getByRole('textbox', { name: '写作要求' }).fill('更短一些。')
    await form.getByRole('textbox', { name: '写作要求' }).press('Enter')
    const again = page.getByRole('dialog', { name: /写稿|查看/ })
    await expect(again.locator('.llm-write-status')).toContainText(/正在加载|正在生成|内容已生成/)
    await expect(again.getByRole('button', { name: /^采用/ })).toBeVisible()
    await expect(again.getByText('写作要求：更短一些。')).toBeVisible()
    await again.getByRole('button', { name: '取消' }).or(again.getByRole('button', { name: '保留当前稿' })).click()
    await expect(page.getByRole('dialog', { name: /写稿|查看/ })).toHaveCount(0)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
})

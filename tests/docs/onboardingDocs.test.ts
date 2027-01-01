import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { MCP_HOSTS } from '../../src/mcpHosts.ts'
import { readMcpToolCatalog } from '../../src/mcp.ts'

const root = path.resolve(import.meta.dirname, '../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')
const readme = read('README.md')
const mcpGuide = read('docs/MCP接入.md')
const faq = read('docs/常见问题.md')
const pkg = JSON.parse(read('package.json')) as {
  scripts: Record<string, string>
  engines: { node: string }
}

function minorVersion(range: string): string {
  return range.replace('>=', '').split('.').slice(0, 2).join('.')
}

test('README 明确桌面、npx、源码三种入口和真实发布状态', () => {
  expect(readme.split('\n').length).toBeLessThanOrEqual(240)
  expect(readme).toContain(`需要 Node.js ${minorVersion(pkg.engines.node)} 或更新版本`)
  for (const phrase of [
    'git clone https://github.com/vsymbol/onebis.git',
    'cd onebis',
    'npm run studio',
    'http://127.0.0.1:8800/',
    'SHA256SUMS',
    'npx onebis',
    '下载与安装',
    '核心能力',
    '适用人群',
    '<strong>多平台稿件管理与营销工作台</strong>',
    '完成第一篇稿',
    '新建稿件',
    '将阶段从“起草”切到“审校”',
    '复制全文',
    '发布记录',
    '## 功能现状与路线图',
    '- 平台账号登录（当前支持少数派，用于复制全文时预传配图）',
    '### 开发中',
    '- 平台直接发布',
    '- 发布排期',
    'http://127.0.0.1:8790/mcp',
    '桌面版和 `npx onebis` 默认使用随机端口；源码开发模式默认使用 `8800`',
    'codex mcp add onebis --url http://127.0.0.1:8790/mcp',
    './docs/MCP接入.md',
    './docs/常见问题.md',
  ]) expect(readme).toContain(phrase)
  expect(pkg.scripts.studio).toContain('npm run build')
  expect(pkg.scripts.pretest).toBe('npm run build && npm run setup:python')
  expect(pkg.scripts.test).toBe('vitest run --coverage')
  expect(pkg.scripts.build).toContain('web:build')
  expect(pkg.scripts.build).toContain('mcp:build')
})

test('完整 MCP 宿主、命令和工具约定集中在接入文档', async () => {
  expect(mcpGuide).toContain('http://127.0.0.1:8790/mcp')
  expect(mcpGuide).toContain('claude mcp add --transport http onebis http://127.0.0.1:8790/mcp')
  for (const host of MCP_HOSTS) {
    expect(mcpGuide).toContain(`\`${host.id}\``)
  }
  expect(pkg.scripts['mcp:config']).toContain('scripts/mcp-config.ts')
  expect(pkg.scripts['mcp:doctor']).toContain('scripts/mcp-doctor.ts')

  for (const [file, text] of [['README.md', readme], ['docs/MCP接入.md', mcpGuide], ['docs/常见问题.md', faq]] as const) {
    const commands = [...text.matchAll(/npm run ([a-zA-Z0-9:_-]+)([^\n`]*)/g)]
    for (const command of commands) {
      const [, script = ''] = command
      expect(pkg.scripts[script], `${file} 中的 npm run ${script} 必须存在`).toBeTruthy()
    }
  }

  const tools = await readMcpToolCatalog()
  for (const name of ['health', 'get_pipeline', 'list_items', 'create_item', 'get_item', 'save_item', 'check_item', 'set_stage', 'export_item', 'list_skills', 'get_skill']) {
    expect(tools.some((tool) => tool.name === name), `所需工具 ${name} 应存在`).toBe(true)
    expect(mcpGuide).toContain(`\`${name}\``)
  }
  for (const phrase of [
    'expectedRevision',
    '返回 `conflict` 时，让 AI 重新 `get_item`',
    '`check_item` 的 `items` 只表示字段和素材是否齐全',
    '`ship` 是发布记录',
    '`list_skills` 只列出可选的写作技能，`get_skill` 才读取正文',
    '桥接进程只负责转发，**不会自行启动 onebis**',
    '"ship": {',
    '"x": {',
    '"url":',
    '"stats":',
  ]) expect(mcpGuide, `MCP 文档应包含：${phrase}`).toContain(phrase)
})

test('源码开发命令不会写成 npm 包可直接执行的命令', () => {
  for (const [file, text] of [
    ['docs/MCP接入.md', mcpGuide],
    ['docs/常见问题.md', faq],
    ['docs/稿件台.md', read('docs/稿件台.md')],
  ] as const) {
    const sections = text.split(/^#{2,3} /m)
    for (const section of sections) {
      if (!/npm run (?:studio|mcp:)/.test(section)) continue
      expect(section, `${file} 的源码命令应说明适用范围`).toMatch(/完整源码仓库|完整工作区|源码运行/)
    }
  }
})

test('故障与字段细节归入常见问题，README 不重复承载', () => {
  for (const phrase of [
    'npm run studio -- 8821',
    'ONEBIS_MCP_PORT=8791 npx onebis',
    '完整源码仓库把上述命令中的 `npx onebis` 换成 `npm run studio`。',
    'invalid_patch',
    '这篇稿件的 `assets/` 目录',
    '公众号 `cover` 使用 `{ "art": "cover.png" }` 这样的对象',
    '显式指定的稿件目录必须已经存在',
    '稿件在发布后又有修改',
  ]) expect(faq, `FAQ 应包含：${phrase}`).toContain(phrase)

  expect(readme).not.toContain('ONEBIS_MCP_PORT')
  expect(readme).not.toContain('--host codebuddy')
  expect(readme).not.toContain('"expectedRevision": "最近一次读取到的 revision"')
  expect(readFileSync(path.join(root, 'CONTRIBUTING.md'), 'utf8')).toContain('npm run verify:onboarding')
})

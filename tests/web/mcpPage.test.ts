import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { copyEn } from '../../web/src/lib/copy/en'
import { copyZh } from '../../web/src/lib/copy/zh'
import { MCP_HOSTS } from '../../src/mcpHosts.ts'

const root = dirname(fileURLToPath(import.meta.url))
const webSrc = join(root, '../../web/src')

test('MCP 控制台采用 B′ 能力拓扑并覆盖双语文案、图标与设计令牌约束', () => {
  const page = readFileSync(join(webSrc, 'pages/Mcp.tsx'), 'utf8')
  const components = readFileSync(join(webSrc, 'styles/components.css'), 'utf8')
  const marker = '/* ───────────── MCP 服务与接入控制台'
  const idx = components.indexOf(marker)
  expect(idx).toBeGreaterThan(0)
  const mcpCss = components.slice(idx)

  expect(mcpCss).not.toMatch(/#[0-9a-fA-F]{3,8}/)
  expect(mcpCss).not.toMatch(/rgb\(/)
  expect(mcpCss).not.toMatch(/-?\d+(?:\.\d+)?rem\b/)
  const px = mcpCss.match(/-?\d+(?:\.\d+)?px\b/g) ?? []
  expect(px.every((value) => value === '1px' || value === '-1px')).toBe(true)
  expect(mcpCss).not.toMatch(/line-height:\s*\d/)
  expect(mcpCss).not.toMatch(/font-weight:\s*\d/)
  expect(mcpCss).not.toMatch(/:disabled[^{]*\{[^}]*opacity/)

  expect(page).toContain('mcp-cockpit')
  expect(page).toContain('mcp-flow-canvas')
  expect(page).toContain('mcp-flow-cap-stack')
  expect(page).toContain('mcp-flow-hub-stats')
  expect(page).toContain('mcp-flow-guide')
  expect(page).toContain('data-capability')
  expect(page).toContain('mcp-wire-svg')
  expect(page).toContain('SegmentedControl')
  expect(page).toContain('startedAt')
  expect(page).not.toContain('?? 8790')
  expect(page).not.toContain('?? 12')
  expect(page).not.toContain('seeded')

  expect(page).not.toContain('HOST_ICON_SRC')
  expect(page).not.toContain('HOST_ROW_HEIGHT')
  expect(page).not.toContain('CAP_ROW_HEIGHT')
  expect(page).toContain('ResizeObserver')
  expect(page).toContain('wires.cap.rowYs')
  expect(page).toContain('wires.host.rowYs')

  const hostIds = MCP_HOSTS.map((host) => host.id)
  expect(MCP_HOSTS.every((host) => host.icon.startsWith('/host-icons/'))).toBe(true)
  expect(MCP_HOSTS.every((host) => !('mark' in host))).toBe(true)
  for (const host of MCP_HOSTS) {
    expect(existsSync(join(webSrc, '../public', host.icon.replace(/^\//, ''))), host.id).toBe(true)
  }
  expect(Object.keys(copyZh.mcp.hosts)).toEqual(hostIds)
  expect(Object.keys(copyEn.mcp.hosts)).toEqual(Object.keys(copyZh.mcp.hosts))
  expect(Object.keys(copyZh.mcp.checkLabels)).toEqual(['health', 'dist', 'http', 'bridge'])
  expect(Object.keys(copyEn.mcp.checkLabels)).toEqual(Object.keys(copyZh.mcp.checkLabels))
  expect(Object.keys(copyZh.mcp.tools)).toHaveLength(15)
  expect(Object.keys(copyEn.mcp.tools).sort()).toEqual(Object.keys(copyZh.mcp.tools).sort())
})

import { expect, test } from 'vitest'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { MCP_TOOL_GROUPS, mcpToolGroup } from '../../web/src/lib/capabilityFilters.ts'

test('MCP 工具按用途完整分组，未知工具进入其他', () => {
  const names = Object.keys(copyZh.mcp.tools)
  const groups = new Map(names.map((name) => [name, mcpToolGroup(name)]))

  expect(names).toHaveLength(17)
  expect(groups.get('list_items')).toBe('items')
  expect(groups.get('save_item')).toBe('items')
  expect(groups.get('export_item')).toBe('items')
  expect(groups.get('start_ai_draft')).toBe('items')
  expect(groups.get('finish_ai_draft')).toBe('items')
  expect(groups.get('list_channels')).toBe('platforms')
  expect(groups.get('get_pipeline')).toBe('platforms')
  expect(groups.get('list_skills')).toBe('skills')
  expect(groups.get('get_skill')).toBe('skills')
  expect(groups.get('put_artifact')).toBe('artifacts')
  expect(groups.get('get_artifact')).toBe('artifacts')
  expect(groups.get('health')).toBe('service')
  expect(mcpToolGroup('future_tool')).toBe('other')

  const counts = Object.fromEntries(MCP_TOOL_GROUPS.map((group) => [group, 0]))
  for (const group of groups.values()) counts[group] += 1
  expect(counts).toEqual({
    items: 10,
    platforms: 2,
    skills: 2,
    artifacts: 2,
    service: 1,
    other: 0,
  })
  expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(names.length)
})

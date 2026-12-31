export const MCP_TOOL_GROUPS = ['items', 'platforms', 'skills', 'artifacts', 'service', 'other'] as const

export type McpToolGroup = (typeof MCP_TOOL_GROUPS)[number]

const toolGroups: Record<string, Exclude<McpToolGroup, 'other'>> = {
  list_items: 'items',
  get_item: 'items',
  create_item: 'items',
  save_item: 'items',
  check_item: 'items',
  set_stage: 'items',
  start_ai_draft: 'items',
  report_progress: 'items',
  finish_ai_draft: 'items',
  export_item: 'items',
  list_channels: 'platforms',
  get_pipeline: 'platforms',
  list_skills: 'skills',
  get_skill: 'skills',
  put_artifact: 'artifacts',
  get_artifact: 'artifacts',
  health: 'service',
}

export function mcpToolGroup(toolName: string): McpToolGroup {
  return toolGroups[toolName] ?? 'other'
}

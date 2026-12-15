/**
 * MCP 宿主的唯一清单。配置生成、客户端识别和 Desk 接入页共用。
 * clientMatch 用于识别 initialize.clientInfo.name；icon 是 Desk 使用的品牌图标。
 * 空 clientMatch 表示没有专属客户端可识别。
 */
export const MCP_HOSTS = [
  { id: 'cursor', icon: '/host-icons/cursor.svg', clientMatch: ['cursor'] },
  { id: 'claude-code', icon: '/host-icons/claude-code.svg', clientMatch: ['claude'] },
  { id: 'codex', icon: '/host-icons/codex.svg', clientMatch: ['codex'] },
  { id: 'trae', icon: '/host-icons/trae.svg', clientMatch: ['trae'] },
  { id: 'qoder', icon: '/host-icons/qoder.svg', clientMatch: ['qoder'] },
  { id: 'qoder-cli', icon: '/host-icons/qoder.svg', clientMatch: ['qoder cli', 'qoder-cli'] },
  { id: 'codebuddy', icon: '/host-icons/codebuddy.svg', clientMatch: ['codebuddy'] },
  { id: 'codebuddy-cli', icon: '/host-icons/codebuddy.svg', clientMatch: ['codebuddy cli', 'codebuddy-cli'] },
  { id: 'workbuddy', icon: '/host-icons/workbuddy.svg', clientMatch: ['workbuddy'] },
  { id: 'vscode', icon: '/host-icons/vscode.svg', clientMatch: ['vscode', 'visual studio code'] },
  { id: 'gemini-cli', icon: '/host-icons/gemini-cli.svg', clientMatch: ['gemini'] },
  { id: 'windsurf', icon: '/host-icons/windsurf.svg', clientMatch: ['windsurf'] },
  { id: 'generic', icon: '/host-icons/mcp.svg', clientMatch: [] },
] as const

export type McpHostId = (typeof MCP_HOSTS)[number]['id']

export function hostForClientName(name: string): McpHostId | 'other' {
  const normalized = name.trim().toLowerCase()
  let match: { id: McpHostId; length: number } | null = null
  for (const host of MCP_HOSTS) {
    for (const part of host.clientMatch) {
      if (normalized.includes(part) && (!match || part.length > match.length)) {
        match = { id: host.id, length: part.length }
      }
    }
  }
  return match?.id ?? 'other'
}

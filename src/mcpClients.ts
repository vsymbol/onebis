/**
 * MCP 客户端活动记录。
 *
 * 服务端不保存长连接会话，只能根据标准 initialize.clientInfo 和每请求的
 * _meta.clientInfo 判断最近一次活动。这里不把它当作实时连接状态。
 */
import { hostForClientName, type McpHostId } from './mcpHosts.ts'

export type ActiveClient = {
  name: string
  version: string | null
  host: McpHostId | 'other'
  lastSeen: number
}

/** 近一分钟上报过客户端信息视为活跃。与 Desk 的轮询窗口一致，避免状态瞬间闪断。 */
const ACTIVE_WINDOW_MS = 60_000

const clients = new Map<string, ActiveClient>()

/** 从标准 clientInfo 记录一次活动。info 为空或 name 缺失时不记录。 */
export function recordClient(info: unknown): void {
  if (typeof info !== 'object' || info === null) return
  const record = info as { name?: unknown; version?: unknown }
  const name = typeof record.name === 'string' ? record.name.trim() : ''
  if (!name) return
  const key = name.toLowerCase()
  const previous = clients.get(key)
  clients.set(key, {
    name,
    version: typeof record.version === 'string' ? record.version : previous?.version ?? null,
    host: hostForClientName(name),
    lastSeen: Date.now(),
  })
}

/** 返回活跃窗口内的客户端，按最近活动倒序。 */
export function activeClients(): ActiveClient[] {
  const now = Date.now()
  for (const [key, client] of clients) {
    if (now - client.lastSeen > ACTIVE_WINDOW_MS) clients.delete(key)
  }
  return [...clients.values()].sort((a, b) => b.lastSeen - a.lastSeen)
}

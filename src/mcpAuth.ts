import { newSecret, readToken } from './core/secrets.ts'

export const MCP_TOKEN_ENV = 'ONEBIS_MCP_TOKEN'

/** 环境变量用于自动化和显式部署；普通桌面与独立进程共用本机令牌文件中的同一条令牌。 */
export function mcpToken(createIfMissing = true): string {
  const configured = process.env[MCP_TOKEN_ENV]?.trim()
  if (configured) return configured
  const stored = readToken('mcp')
  if (stored) return stored
  if (!createIfMissing) {
    throw new Error('MCP 访问令牌尚不存在，请先启动 Onebis MCP 服务，或通过 ONEBIS_MCP_TOKEN 提供令牌')
  }
  return newSecret('mcp')
}

export function mcpAuthorization(token: string): string {
  return `Bearer ${token}`
}
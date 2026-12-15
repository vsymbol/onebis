import { newSecret, systemSecrets, type SecretStore } from './core/secrets.ts'

export const MCP_TOKEN_ENV = 'ONEBIS_MCP_TOKEN'
const MCP_TOKEN_KEY = 'mcp:access-token'
const resolved = new WeakMap<SecretStore, string>()

/** 环境变量用于自动化和显式部署；普通桌面与独立进程共用系统钥匙串中的同一条目。 */
export function mcpToken(secrets: SecretStore = systemSecrets, createIfMissing = true): string {
  const configured = process.env[MCP_TOKEN_ENV]?.trim()
  if (configured) return configured
  const cached = resolved.get(secrets)
  if (cached) return cached
  const stored = secrets.get(MCP_TOKEN_KEY)
  if (stored) {
    resolved.set(secrets, stored)
    return stored
  }
  if (!createIfMissing) {
    throw new Error('MCP 访问令牌尚不存在，请先启动 Onebis MCP 服务，或通过 ONEBIS_MCP_TOKEN 提供令牌')
  }
  const generated = newSecret(secrets, MCP_TOKEN_KEY)
  resolved.set(secrets, generated)
  return generated
}

export function mcpAuthorization(token: string): string {
  return `Bearer ${token}`
}

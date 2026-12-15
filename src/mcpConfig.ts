import path from 'node:path'
import { STUDIO_PACKAGE_ROOT } from './paths.ts'
import { mcpBaseUrl, mcpPort } from './mcp.ts'
import { MCP_HOSTS, type McpHostId } from './mcpHosts.ts'
import { MCP_TOKEN_ENV, mcpAuthorization, mcpToken } from './mcpAuth.ts'

export function mcpEndpoint(): string {
  return `${mcpBaseUrl(mcpPort())}/mcp`
}

export function renderMcpConfig(host: McpHostId, transport: 'http' | 'stdio' = 'http'): string {
  const url = mcpEndpoint()
  if (host === 'codex') return codexConfig(transport, url)
  if (transport === 'stdio') return stdioConfig(host, url)
  const authorization = { Authorization: mcpAuthorization(mcpToken()) }
  if (['claude-code', 'qoder-cli', 'codebuddy-cli', 'vscode'].includes(host)) {
    return jsonConfig(host, { type: 'http', url, headers: authorization })
  }
  if (host === 'codebuddy' || host === 'workbuddy') {
    return jsonConfig(host, { type: 'streamableHttp', url, headers: authorization })
  }
  if (host === 'qoder') return jsonConfig(host, { type: 'streamable-http', url, headers: authorization })
  if (host === 'gemini-cli') return jsonConfig(host, { httpUrl: url, headers: authorization })
  if (host === 'windsurf') return jsonConfig(host, { serverUrl: url, headers: authorization })
  if (host === 'generic') return jsonConfig(host, { type: 'http', url, headers: authorization })
  return jsonConfig(host, { url, headers: authorization })
}

function codexConfig(transport: 'http' | 'stdio', url: string): string {
  if (transport === 'stdio') {
    return `[mcp_servers.onebis]\ncommand = ${JSON.stringify(process.execPath)}\nargs = [${JSON.stringify(bridgePath())}]\nenv = ${tomlInline(mcpEnvironment(url))}\n`
  }
  return `[mcp_servers.onebis]\nurl = ${JSON.stringify(url)}\nbearer_token_env_var = ${JSON.stringify(MCP_TOKEN_ENV)}\n`
}

function jsonConfig(host: McpHostId, server: Record<string, unknown>): string {
  const root = host === 'vscode' ? 'servers' : 'mcpServers'
  return `${JSON.stringify({ [root]: { onebis: server } }, null, 2)}\n`
}

export function bridgePath(): string {
  return path.join(STUDIO_PACKAGE_ROOT, 'bin', 'onebis-mcp-stdio.mjs')
}

function mcpEnvironment(url: string): Record<string, string> {
  return {
    ONEBIS_MCP_URL: url,
    ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
    ...(process.env[MCP_TOKEN_ENV]?.trim() ? { [MCP_TOKEN_ENV]: mcpToken() } : {}),
  }
}

function tomlInline(values: Record<string, string>): string {
  return `{ ${Object.entries(values).map(([key, value]) => `${key} = ${JSON.stringify(value)}`).join(', ')} }`
}

function stdioConfig(host: McpHostId, url: string): string {
  return jsonConfig(host, {
    ...(host === 'gemini-cli' || host === 'windsurf' ? {} : { type: 'stdio' }),
    command: process.execPath,
    args: [bridgePath()],
    env: mcpEnvironment(url),
  })
}

export function parseHost(value: string | undefined): McpHostId {
  if (value && MCP_HOSTS.some((host) => host.id === value)) return value as McpHostId
  throw new Error(`不支持的 AI 工具“${value ?? ''}”。可选值：${MCP_HOSTS.map((host) => host.id).join('、')}`)
}

import { execFileSync } from 'node:child_process'
import { describe, expect, test } from 'vitest'
import { bridgePath, parseHost, renderMcpConfig } from '../../src/mcpConfig.ts'
import { MCP_HOSTS } from '../../src/mcpHosts.ts'

const endpoint = 'http://127.0.0.1:8790/mcp'
const authorization = { Authorization: `Bearer ${process.env.ONEBIS_MCP_TOKEN}` }

type ConfigShape = {
  mcpServers?: Record<string, Record<string, unknown>>
  servers?: Record<string, Record<string, unknown>>
}

function parseJson(text: string): ConfigShape {
  return JSON.parse(text) as ConfigShape
}

describe('MCP 宿主配置', () => {
  test('HTTP 片段使用各家实际字段', () => {
    const withoutAuth = (host: Parameters<typeof renderMcpConfig>[0]) => {
      const config = parseJson(renderMcpConfig(host))
      const server = (config.servers ?? config.mcpServers)!.onebis
      delete server.headers
      return config
    }
    expect(withoutAuth('cursor')).toEqual({
      mcpServers: { onebis: { url: endpoint } },
    })
    expect(withoutAuth('claude-code')).toEqual({
      mcpServers: { onebis: { type: 'http', url: endpoint } },
    })
    expect(withoutAuth('qoder')).toEqual({
      mcpServers: { onebis: { type: 'streamable-http', url: endpoint } },
    })
    expect(withoutAuth('qoder-cli')).toEqual({
      mcpServers: { onebis: { type: 'http', url: endpoint } },
    })
    expect(withoutAuth('codebuddy')).toEqual({
      mcpServers: { onebis: { type: 'streamableHttp', url: endpoint } },
    })
    expect(withoutAuth('codebuddy-cli')).toEqual({
      mcpServers: { onebis: { type: 'http', url: endpoint } },
    })
    expect(withoutAuth('workbuddy')).toEqual({
      mcpServers: { onebis: { type: 'streamableHttp', url: endpoint } },
    })
    expect(withoutAuth('trae')).toEqual({
      mcpServers: { onebis: { url: endpoint } },
    })
    expect(withoutAuth('generic')).toEqual({
      mcpServers: { onebis: { type: 'http', url: endpoint } },
    })
    expect(withoutAuth('vscode')).toEqual({
      servers: { onebis: { type: 'http', url: endpoint } },
    })
    expect(withoutAuth('gemini-cli')).toEqual({
      mcpServers: { onebis: { httpUrl: endpoint } },
    })
    expect(withoutAuth('windsurf')).toEqual({
      mcpServers: { onebis: { serverUrl: endpoint } },
    })
    const codex = renderMcpConfig('codex')
    expect(codex).toContain('[mcp_servers.onebis]')
    expect(codex).toContain(`url = "${endpoint}"`)
    expect(codex).toContain('bearer_token_env_var = "ONEBIS_MCP_TOKEN"')
    expect(codex).not.toContain(process.env.ONEBIS_MCP_TOKEN)
    expect(codex).not.toContain('timeout_sec')
  })

  test('每个 JSON 宿主的 HTTP 与 stdio 片段都指向同一台服务', () => {
    for (const host of MCP_HOSTS) {
      if (host.id === 'codex') continue
      const http = parseJson(renderMcpConfig(host.id))
      const httpServer = (http.servers ?? http.mcpServers)!.onebis
      expect(JSON.stringify(httpServer)).toContain(endpoint)
      expect(httpServer.headers).toEqual(authorization)

      const stdio = parseJson(renderMcpConfig(host.id, 'stdio'))
      const stdioServer = (stdio.servers ?? stdio.mcpServers)!.onebis
      expect(stdioServer).toMatchObject({
        ...(host.id === 'gemini-cli' || host.id === 'windsurf' ? {} : { type: 'stdio' }),
        args: [bridgePath()],
        env: { ONEBIS_MCP_URL: endpoint },
      })
    }

    const configured = process.env.ONEBIS_MCP_TOKEN
    try {
      for (const value of [undefined, '   ']) {
        if (value === undefined) delete process.env.ONEBIS_MCP_TOKEN
        else process.env.ONEBIS_MCP_TOKEN = value
        const text = parseJson(renderMcpConfig('cursor', 'stdio'))
        expect(text.mcpServers!.onebis.env).toEqual({ ONEBIS_MCP_URL: endpoint })
      }
    } finally {
      if (configured === undefined) delete process.env.ONEBIS_MCP_TOKEN
      else process.env.ONEBIS_MCP_TOKEN = configured
    }
  })

  test('Codex 的 HTTP 与 stdio 都使用 TOML', () => {
    expect(renderMcpConfig('codex')).toContain(`url = "${endpoint}"`)
    const stdio = renderMcpConfig('codex', 'stdio')
    expect(stdio).toContain(`command = ${JSON.stringify(process.execPath)}`)
    expect(stdio).toContain(`args = [${JSON.stringify(bridgePath())}]`)
    expect(stdio).toContain(`ONEBIS_MCP_URL = ${JSON.stringify(endpoint)}`)
    expect(stdio).toContain(`ONEBIS_MCP_TOKEN = ${JSON.stringify(process.env.ONEBIS_MCP_TOKEN)}`)
  })

  test('配置命令接受新增宿主并拒绝未知宿主', { timeout: 15_000 }, () => {
    const output = execFileSync(process.execPath, ['--import', 'tsx', 'scripts/mcp-config.ts', '--host', 'qoder'], {
      cwd: new URL('../..', import.meta.url),
      encoding: 'utf8',
    })
    expect(parseJson(output).mcpServers!.onebis.url).toBe(endpoint)
    expect(() => parseHost('unknown-client')).toThrow(/不支持的 AI 工具/)
  })
})

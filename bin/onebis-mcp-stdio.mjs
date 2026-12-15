#!/usr/bin/env node
/**
 * stdio 到常驻 HTTP 的转发。没有稿件逻辑。
 * 常驻服务没开时写 nextAction 并退出，不在这里拉起服务。
 */
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { systemSecrets } from '../dist/core/secrets.js'
import { mcpAuthorization, mcpToken } from '../dist/mcpAuth.js'

const endpoint = new URL(process.env.ONEBIS_MCP_URL || 'http://127.0.0.1:8790/mcp')
const health = new URL(endpoint)
health.pathname = '/health'
let headers
try {
  headers = { authorization: mcpAuthorization(mcpToken(systemSecrets, false)) }
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
}

try {
  const response = await fetch(health, { headers, signal: AbortSignal.timeout(2000) })
  if (!response.ok) throw new Error(String(response.status))
} catch {
  process.stderr.write('nextAction: 请先启动 Onebis Desk\n')
  process.exit(1)
}

const stdio = new StdioServerTransport()
const http = new StreamableHTTPClientTransport(endpoint, { requestInit: { headers } })

stdio.onmessage = (message) => {
  void http.send(message).catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.message : err}\n`)
  })
}
http.onmessage = (message) => {
  void stdio.send(message).catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.message : err}\n`)
  })
}

let closed = false
async function shutdown(code) {
  if (closed) return
  closed = true
  await Promise.allSettled([http.close(), stdio.close()])
  process.exit(code)
}

stdio.onclose = () => void shutdown(0)
http.onclose = () => void shutdown(0)
stdio.onerror = (err) => process.stderr.write(`${err instanceof Error ? err.message : err}\n`)
http.onerror = (err) => process.stderr.write(`${err instanceof Error ? err.message : err}\n`)

await http.start()
await stdio.start()

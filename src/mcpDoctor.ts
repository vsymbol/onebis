import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { STUDIO_PACKAGE_ROOT } from './paths.ts'
import { bridgePath, mcpEndpoint } from './mcpConfig.ts'
import { mcpAuthorization, mcpToken } from './mcpAuth.ts'

export type DoctorCheck = { name: string; ok: boolean; detail: string }

async function toolNames(connect: () => Promise<Client>): Promise<string[]> {
  const client = await connect()
  try {
    const listed = await client.listTools()
    return listed.tools.map((tool) => tool.name).sort()
  } finally {
    await client.close()
  }
}

function httpClient(mode: 'modern' | 'legacy'): Client {
  return new Client(
    { name: 'onebis-doctor', version: '0.0.0' },
    mode === 'modern' ? { versionNegotiation: { mode: 'auto' } } : undefined,
  )
}

export async function runDoctor(): Promise<{ ok: boolean; checks: DoctorCheck[] }> {
  const checks: DoctorCheck[] = []
  const endpoint = mcpEndpoint()
  const token = mcpToken()
  const headers = { authorization: mcpAuthorization(token) }
  const healthUrl = new URL(endpoint)
  healthUrl.pathname = '/health'
  const port = healthUrl.port || (healthUrl.protocol === 'https:' ? '443' : '80')
  let protocolVersions: string[] = []
  let healthOk = false
  try {
    const response = await fetch(healthUrl, { headers, signal: AbortSignal.timeout(2000) })
    const body = (await response.json()) as { version?: string; contentRoot?: string; protocolVersions?: string[] }
    healthOk = response.ok && Boolean(body.version) && Boolean(body.contentRoot) && Array.isArray(body.protocolVersions)
    protocolVersions = body.protocolVersions ?? []
    checks.push({
      name: 'health',
      ok: healthOk,
      detail: healthOk ? `${body.version} · 端口 ${port} 响应正常` : `HTTP ${response.status}`,
    })
  } catch (err) {
    checks.push({ name: 'health', ok: false, detail: err instanceof Error ? err.message : '无法连接服务，请确认 Onebis Desk 已启动' })
  }
  checks.push(distCheck())
  if (!healthOk) {
    checks.push({ name: 'http', ok: false, detail: '请先启动 Onebis Desk' })
    checks.push({ name: 'bridge', ok: false, detail: '请先启动 Onebis Desk' })
    return { ok: false, checks }
  }
  try {
    const modern = await toolNames(async () => {
      const client = httpClient('modern')
      await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), { requestInit: { headers } }))
      return client
    })
    const legacy = await toolNames(async () => {
      const client = httpClient('legacy')
      await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), { requestInit: { headers } }))
      return client
    })
    const same = modern.join() === legacy.join() && modern.includes('health') && modern.includes('export_item')
    const pair = protocolVersions.length >= 2 ? `${protocolVersions[0]} 与 ${protocolVersions[1]}` : '两代协议'
    checks.push({
      name: 'http',
      ok: same,
      detail: same ? `${pair}的工具列表一致` : `新版返回 ${modern.length} 个工具，旧版返回 ${legacy.length} 个工具，两边列表不一致`,
    })
  } catch (err) {
    checks.push({ name: 'http', ok: false, detail: err instanceof Error ? err.message : '协议握手失败，请重新启动 Onebis Desk 后再试' })
  }
  try {
    const names = await toolNames(async () => {
      const client = httpClient('legacy')
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: [bridgePath()],
          env: { ...process.env, ONEBIS_MCP_URL: endpoint, ONEBIS_MCP_TOKEN: token },
          stderr: 'pipe',
        }),
      )
      return client
    })
    checks.push({
      name: 'bridge',
      ok: names.includes('health') && names.includes('list_channels'),
      detail: 'onebis-mcp-stdio.mjs 连通正常',
    })
  } catch (err) {
    checks.push({ name: 'bridge', ok: false, detail: err instanceof Error ? err.message : 'stdio 桥接失败，请确认 Onebis Desk 正在运行' })
  }
  return { ok: checks.every((check) => check.ok), checks }
}

function distCheck(): DoctorCheck {
  const dist = path.join(STUDIO_PACKAGE_ROOT, 'dist', 'mcp.js')
  const source = path.join(STUDIO_PACKAGE_ROOT, 'src', 'mcp.ts')
  try {
    const built = statSync(dist).mtimeMs
    if (!existsSync(source)) {
      return { name: 'dist', ok: true, detail: '正在运行随 npm 包发布的构建产物' }
    }
    const edited = statSync(source).mtimeMs
    const fresh = built >= edited
    return { name: 'dist', ok: fresh, detail: fresh ? '构建产物的修改时间不早于源码' : '构建产物比源码旧，请运行 npm run mcp:build' }
  } catch {
    const advice = existsSync(source) ? '请运行 npm run mcp:build' : '请重新安装完整的 onebis 包'
    return { name: 'dist', ok: false, detail: `尚未生成 dist/mcp.js，${advice}` }
  }
}

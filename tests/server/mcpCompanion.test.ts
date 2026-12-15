import { createServer } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { startMcpCompanion, stopMcpCompanion } from '../../src/server/mcpCompanion.ts'

const originalPort = process.env.ONEBIS_MCP_PORT
const originalToken = process.env.ONEBIS_MCP_TOKEN
const originalRoot = process.env.STUDIO_CONTENT_ROOT
const dirs: string[] = []

afterEach(async () => {
  await stopMcpCompanion()
  if (originalPort === undefined) delete process.env.ONEBIS_MCP_PORT
  else process.env.ONEBIS_MCP_PORT = originalPort
  if (originalToken === undefined) delete process.env.ONEBIS_MCP_TOKEN
  else process.env.ONEBIS_MCP_TOKEN = originalToken
  if (originalRoot === undefined) delete process.env.STUDIO_CONTENT_ROOT
  else process.env.STUDIO_CONTENT_ROOT = originalRoot
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

async function unusedPort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('无法分配端口')
  const { port } = address
  await new Promise<void>((resolve) => server.close(() => resolve()))
  return port
}

test('带令牌时并发启动只保留一个 MCP 子进程', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'onebis-mcp-companion-'))
  dirs.push(root)
  process.env.STUDIO_CONTENT_ROOT = root
  process.env.ONEBIS_MCP_PORT = String(await unusedPort())
  process.env.ONEBIS_MCP_TOKEN = 'test-token'

  await Promise.all([startMcpCompanion(), startMcpCompanion()])
  const state = await import('../../src/server/mcpCompanion.ts').then((module) => module.handleMcpApi('/api/mcp', 'GET', new URL('http://127.0.0.1/api/mcp')))
  const body = JSON.parse(state?.body ?? '{}') as { state: string; pid: number | null }
  expect(body.state).toBe('ready')
  expect(body.pid).toBeGreaterThan(0)
  const pid = body.pid!
  await stopMcpCompanion()
  let exists = true
  try { process.kill(pid, 0) } catch (error) {
    exists = (error as NodeJS.ErrnoException).code === 'EPERM'
  }
  expect(exists).toBe(false)
}, 30_000)

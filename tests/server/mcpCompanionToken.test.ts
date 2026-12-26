import { EventEmitter } from 'node:events'
import type { ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { readToken } from '../../src/core/secrets.ts'
import { startMcpCompanion, stopMcpCompanion } from '../../src/server/mcpCompanion.ts'

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }))

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>()
  return { ...actual, spawn: spawnMock }
})

const originalToken = process.env.ONEBIS_MCP_TOKEN
const originalConfigDir = process.env.STUDIO_CONFIG_DIR
const dirs: string[] = []

afterEach(async () => {
  await stopMcpCompanion()
  vi.unstubAllGlobals()
  spawnMock.mockReset()
  if (originalToken === undefined) delete process.env.ONEBIS_MCP_TOKEN
  else process.env.ONEBIS_MCP_TOKEN = originalToken
  if (originalConfigDir === undefined) delete process.env.STUDIO_CONFIG_DIR
  else process.env.STUDIO_CONFIG_DIR = originalConfigDir
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

test('首次生成 MCP 令牌时，启动子进程使用父进程解析出的同一个值', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'onebis-mcp-companion-'))
  dirs.push(dir)
  process.env.STUDIO_CONFIG_DIR = dir
  delete process.env.ONEBIS_MCP_TOKEN
  expect(readToken('mcp')).toBe('')

  const child = new EventEmitter() as ChildProcess
  Object.assign(child, {
    pid: 4321,
    exitCode: null,
    signalCode: null,
    stderr: new EventEmitter(),
    kill: vi.fn(() => {
      queueMicrotask(() => child.emit('exit', 0))
      return true
    }),
  })
  spawnMock.mockReturnValue(child)
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ pid: child.pid }), { status: 200 })))

  await startMcpCompanion()

  const token = readToken('mcp')
  expect(token.length).toBeGreaterThanOrEqual(40)
  expect(spawnMock).toHaveBeenCalledTimes(1)
  const [, , options] = spawnMock.mock.calls[0] as [string, string[], { env: Record<string, string | undefined> }]
  expect(options.env.ONEBIS_MCP_TOKEN).toBe(token)
  expect(process.env.ONEBIS_MCP_TOKEN).toBeUndefined()
})
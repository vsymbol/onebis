import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { readToken, writeToken } from '../../src/core/secrets.ts'
import { MCP_TOKEN_ENV, mcpAuthorization, mcpToken } from '../../src/mcpAuth.ts'

const originalEnv = process.env[MCP_TOKEN_ENV]
const originalConfigDir = process.env.STUDIO_CONFIG_DIR
const dirs: string[] = []

afterEach(() => {
  if (originalEnv === undefined) delete process.env[MCP_TOKEN_ENV]
  else process.env[MCP_TOKEN_ENV] = originalEnv
  if (originalConfigDir === undefined) delete process.env.STUDIO_CONFIG_DIR
  else process.env.STUDIO_CONFIG_DIR = originalConfigDir
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function useConfigDir(): void {
  const dir = mkdtempSync(path.join(tmpdir(), 'onebis-mcp-auth-'))
  dirs.push(dir)
  process.env.STUDIO_CONFIG_DIR = dir
}

test('未配置环境变量时，MCP 令牌只生成一次并写入本机令牌文件', () => {
  useConfigDir()
  delete process.env[MCP_TOKEN_ENV]
  const first = mcpToken()
  expect(first.length).toBeGreaterThanOrEqual(40)
  expect(mcpToken()).toBe(first)
  expect(readToken('mcp')).toBe(first)
  expect(mcpAuthorization(first)).toBe(`Bearer ${first}`)
})

test('环境变量优先于本机令牌文件，适合隔离测试和显式部署', () => {
  useConfigDir()
  writeToken('mcp', 'stored-token')
  process.env[MCP_TOKEN_ENV] = 'configured-token'
  expect(mcpToken()).toBe('configured-token')
  expect(readToken('mcp')).toBe('stored-token')
})

test('纯空白环境变量按未设置处理，不覆盖已保存的令牌', () => {
  useConfigDir()
  writeToken('mcp', 'stored-token')
  process.env[MCP_TOKEN_ENV] = '   '
  expect(mcpToken()).toBe('stored-token')
})

test('stdio 桥接只读取服务端已经保存的令牌，不自行生成另一份', () => {
  useConfigDir()
  delete process.env[MCP_TOKEN_ENV]
  expect(() => mcpToken(false)).toThrow(/请先启动 Onebis MCP 服务/)
  expect(readToken('mcp')).toBe('')
})
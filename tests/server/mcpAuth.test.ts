import { afterEach, expect, test } from 'vitest'
import { memorySecrets } from '../memorySecrets.ts'
import { MCP_TOKEN_ENV, mcpAuthorization, mcpToken } from '../../src/mcpAuth.ts'

const original = process.env[MCP_TOKEN_ENV]

afterEach(() => {
  if (original === undefined) delete process.env[MCP_TOKEN_ENV]
  else process.env[MCP_TOKEN_ENV] = original
})

test('未配置环境变量时，MCP 令牌只生成一次并保存在指定秘密存储', () => {
  delete process.env[MCP_TOKEN_ENV]
  const secrets = memorySecrets()
  const first = mcpToken(secrets)
  expect(first.length).toBeGreaterThanOrEqual(40)
  expect(mcpToken(secrets)).toBe(first)
  expect(secrets.get('mcp:access-token')).toBe(first)
  expect(mcpAuthorization(first)).toBe(`Bearer ${first}`)
})

test('环境变量优先于钥匙串，适合隔离测试和显式部署', () => {
  process.env[MCP_TOKEN_ENV] = 'configured-token'
  const secrets = memorySecrets({ 'mcp:access-token': 'stored-token' })
  expect(mcpToken(secrets)).toBe('configured-token')
  expect(secrets.get('mcp:access-token')).toBe('stored-token')
})

test('纯空白环境变量按未设置处理，不覆盖已保存的令牌', () => {
  process.env[MCP_TOKEN_ENV] = '   '
  const secrets = memorySecrets({ 'mcp:access-token': 'stored-token' })
  expect(mcpToken(secrets)).toBe('stored-token')
})

test('stdio 桥接只读取服务端已经保存的令牌，不自行生成另一份', () => {
  delete process.env[MCP_TOKEN_ENV]
  const secrets = memorySecrets()
  expect(() => mcpToken(secrets, false)).toThrow(/请先启动 Onebis MCP 服务/)
  expect(secrets.get('mcp:access-token')).toBe('')
})

import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { readToken, writeToken } from '../../src/core/secrets.ts'

const originalConfigDir = process.env.STUDIO_CONFIG_DIR
const dirs: string[] = []

afterEach(() => {
  if (originalConfigDir === undefined) delete process.env.STUDIO_CONFIG_DIR
  else process.env.STUDIO_CONFIG_DIR = originalConfigDir
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function configDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'onebis-tokens-'))
  dirs.push(dir)
  process.env.STUDIO_CONFIG_DIR = dir
  return dir
}

test('令牌文件按 0600、目录按 0700 创建，写入另一条令牌时保留已有内容', () => {
  const dir = configDir()
  const file = path.join(dir, 'tokens.json')
  expect(readToken('desk')).toBe('')

  writeToken('desk', 'desk-token')
  writeToken('mcp', 'mcp-token')

  expect(readToken('desk')).toBe('desk-token')
  expect(readToken('mcp')).toBe('mcp-token')
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ desk: 'desk-token', mcp: 'mcp-token' })
  expect(readdirSync(dir).filter((name) => name.endsWith('.tmp'))).toEqual([])
  if (process.platform !== 'win32') {
    expect(statSync(dir).mode & 0o777).toBe(0o700)
    expect(statSync(file).mode & 0o777).toBe(0o600)
  }
})

test.skipIf(process.platform === 'win32')('已有令牌文件或目录权限偏松时自动收紧到仅当前用户可访问', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'onebis-tokens-loose-'))
  dirs.push(dir)
  process.env.STUDIO_CONFIG_DIR = dir
  const file = path.join(dir, 'tokens.json')
  writeFileSync(file, JSON.stringify({ desk: 'old-token' }), { mode: 0o644 })
  chmodSync(dir, 0o755)

  expect(readToken('desk')).toBe('old-token')
  expect(statSync(file).mode & 0o777).toBe(0o600)

  writeToken('mcp', 'new-token')
  expect(statSync(dir).mode & 0o777).toBe(0o700)
  expect(statSync(file).mode & 0o777).toBe(0o600)
})

test('令牌文件为空或损坏时按尚未生成处理，写入后恢复有效 JSON', () => {
  const dir = configDir()
  const file = path.join(dir, 'tokens.json')
  writeFileSync(file, '{broken')
  expect(readToken('desk')).toBe('')

  writeToken('desk', 'fresh-token')
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ desk: 'fresh-token' })
  expect(existsSync(file)).toBe(true)
})

test('目录不存在时连同父目录一起创建，不写入稿件目录', () => {
  const base = mkdtempSync(path.join(tmpdir(), 'onebis-tokens-nested-'))
  dirs.push(base)
  const nested = path.join(base, 'user', 'config')
  process.env.STUDIO_CONFIG_DIR = nested

  writeToken('desk', 'nested-token')
  expect(readFileSync(path.join(nested, 'tokens.json'), 'utf8')).toContain('nested-token')
  if (process.platform !== 'win32') {
    expect(statSync(nested).mode & 0o777).toBe(0o700)
  }
})
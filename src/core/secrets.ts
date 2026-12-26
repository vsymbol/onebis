import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { userConfigDir } from '../../local-llm/paths.mjs'
import { writeFileAtomic } from './atomicFile.ts'

const TOKENS_FILE = 'tokens.json'

function tokenFile(): string {
  return path.join(userConfigDir(), TOKENS_FILE)
}

function readTokens(): Record<string, string> {
  try {
    const parsed = JSON.parse(readFileSync(tokenFile(), 'utf8')) as Record<string, unknown> | null
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === 'string')) as Record<string, string>
  } catch {
    // 文件不存在、为空或损坏时按尚未生成处理。
    return {}
  }
}

/** macOS/Linux 收紧到仅当前用户可访问；Windows 依赖用户配置目录自身的 NTFS 权限。 */
function restrict(target: string, mode: number): void {
  if (process.platform === 'win32') return
  try {
    if ((statSync(target).mode & 0o077) !== 0) chmodSync(target, mode)
  } catch {
    // 目标不存在或无法收紧时保持现状。
  }
}

/** 读取当前用户配置目录 tokens.json 中的本机访问令牌。 */
export function readToken(name: string): string {
  restrict(tokenFile(), 0o600)
  return readTokens()[name] ?? ''
}

/** 把本机访问令牌写入当前用户配置目录的 tokens.json：目录 0700、文件 0600。 */
export function writeToken(name: string, value: string): void {
  const tokens = readTokens()
  tokens[name] = value
  const dir = userConfigDir()
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  restrict(dir, 0o700)
  const file = tokenFile()
  writeFileAtomic(file, `${JSON.stringify(tokens)}\n`, 0o600)
  restrict(file, 0o600)
}

/** 生成一条 32 字节随机令牌并写入本地令牌文件；Desk 与 MCP 使用同一强度。 */
export function newSecret(name: string): string {
  const value = randomBytes(32).toString('base64url')
  writeToken(name, value)
  return value
}
import {
  accessSync,
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { userConfigDir } from '../local-llm/paths.mjs'
import { writeFileAtomic } from './core/atomicFile.ts'
import { isPlatformRail, type PlatformRail } from './core/manuscript.ts'

const here = path.dirname(fileURLToPath(import.meta.url))

/** 引擎包目录，用来定位随包示例和读取版本号。 */
export const PACKAGE_ROOT = path.resolve(here, '..')

/**
 * 把路径换算成真实位置。目标尚不存在时，沿父目录找到最近的已存在祖先，
 * 再拼回剩余部分；保存的目录后来被删除时仍能得到稳定的路径。
 */
function canonicalPath(target: string): string {
  const resolved = path.resolve(target)
  const missing: string[] = []
  let current = resolved
  for (;;) {
    try {
      return path.join(realpathSync(current), ...missing.reverse())
    } catch {
      const parent = path.dirname(current)
      if (parent === current) return resolved
      missing.push(path.basename(current))
      current = parent
    }
  }
}

/** 随包示例目录。还没换稿件目录时默认从这里读写，和普通稿件目录一致。 */
export const EXAMPLES_DIR = canonicalPath(path.join(PACKAGE_ROOT, 'examples'))

export type StudioSettings = {
  contentRoot?: string
  platformRail?: PlatformRail
}

export const PACKAGE_VERSION = readPackageVersion()

function readPackageVersion(): string {
  try {
    const raw = JSON.parse(readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')) as {
      version?: unknown
    }
    return typeof raw.version === 'string' ? raw.version : ''
  } catch {
    return ''
  }
}

/** 设置接口返回给页面的形状。服务端和网页共用这一份定义。 */
export type SettingsPayload = {
  contentRoot: {
    /** 当前运行的稿件目录。 */
    path: string
    /** 设置文件里保存的目录；null 表示没有保存过，由运行入口决定默认位置。 */
    saved: string | null
    exists: boolean
    locked: boolean
  }
  /** 左栏平台的完整顺序与隐藏项。 */
  platformRail: PlatformRail
  /** 用户主目录，目录选择弹窗从这里开始。 */
  home: string
  version: string
}

/** 展开开头的 ~。只处理用户主目录，其他路径原样返回。 */
function expandHome(input: string): string {
  const trimmed = input.trim()
  if (trimmed === '~') return os.homedir()
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) return path.join(os.homedir(), trimmed.slice(2))
  return trimmed
}

export function settingsFile(): string {
  return path.join(userConfigDir(), 'settings.json')
}

export class InvalidSettingsError extends Error {
  constructor(file: string, cause?: unknown) {
    super(`设置文件无法读取，请修复 JSON 格式或移走该文件，然后重启 Onebis：${file}`, { cause })
    this.name = 'InvalidSettingsError'
  }
}

export function readSettings(): StudioSettings {
  const file = settingsFile()
  if (!existsSync(file)) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown
  } catch (error) {
    throw new InvalidSettingsError(file, error)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new InvalidSettingsError(file)
  }
  const rawRoot = (parsed as { contentRoot?: unknown }).contentRoot
  if (rawRoot !== undefined && typeof rawRoot !== 'string') throw new InvalidSettingsError(file)
  const rawRail = (parsed as { platformRail?: unknown }).platformRail
  if (rawRail !== undefined && !isPlatformRail(rawRail)) throw new InvalidSettingsError(file)
  const contentRoot = typeof rawRoot === 'string' ? rawRoot.trim() : ''
  return {
    ...(contentRoot ? { contentRoot } : {}),
    ...(rawRail ? { platformRail: rawRail } : {}),
  }
}

export function writeSettings(settings: StudioSettings): void {
  mkdirSync(userConfigDir(), { recursive: true, mode: 0o700 })
  writeFileAtomic(settingsFile(), `${JSON.stringify(settings, null, 2)}\n`)
}

/** 生产启动器没有可用目录时，初始化当前用户自己的示例副本。 */
export function initializeUserContentRoot(home = os.homedir()): string | null {
  if (process.env.STUDIO_CONTENT_ROOT?.trim()) return null
  const settings = readSettings()
  if (settings.contentRoot) return null
  const contentRoot = path.join(home, 'Onebis')
  mkdirSync(contentRoot, { recursive: true })
  if (readdirSync(contentRoot).length === 0) cpSync(EXAMPLES_DIR, contentRoot, { recursive: true })
  writeSettings({ ...settings, contentRoot })
  process.env.STUDIO_CONTENT_ROOT = contentRoot
  return contentRoot
}

export type ResolvedContentRoot = {
  root: string
}

/**
 * 内容根优先级：STUDIO_CONTENT_ROOT > 用户设置文件 > 随包示例。
 * 用户没有换过稿件目录时，默认加载随包示例目录。
 */
export function resolveContentRoot(
  env = process.env.STUDIO_CONTENT_ROOT,
  settings?: StudioSettings,
): ResolvedContentRoot {
  const override = env?.trim()
  if (override) return { root: canonicalPath(expandHome(override)) }
  const saved = (settings ?? readSettings()).contentRoot?.trim()
  if (saved) return { root: canonicalPath(expandHome(saved)) }
  return { root: EXAMPLES_DIR }
}

type ContentRootError =
  | 'contentRootEmpty'
  | 'contentRootAbsolute'
  | 'contentRootMissing'
  | 'contentRootNotDirectory'
  | 'contentRootUnwritable'

export type ContentRootCheck = { ok: true; path: string } | { ok: false; error: ContentRootError }

type PathInputError = 'contentRootEmpty' | 'contentRootAbsolute'

function expandAbsolute(input: string): { ok: true; path: string } | { ok: false; error: PathInputError } {
  const trimmed = input.trim()
  if (!trimmed) return { ok: false, error: 'contentRootEmpty' }
  const expanded = expandHome(trimmed)
  if (!path.isAbsolute(expanded)) return { ok: false, error: 'contentRootAbsolute' }
  return { ok: true, path: path.resolve(expanded) }
}

/** 保存设置前的校验：必须是已存在、可写的目录。 */
export function checkContentRoot(input: string): ContentRootCheck {
  const expanded = expandAbsolute(input)
  if (!expanded.ok) return expanded
  const target = expanded.path
  if (!existsSync(target)) return { ok: false, error: 'contentRootMissing' }
  try {
    if (!statSync(target).isDirectory()) return { ok: false, error: 'contentRootNotDirectory' }
    accessSync(target, constants.W_OK)
  } catch {
    return { ok: false, error: 'contentRootUnwritable' }
  }
  return { ok: true, path: canonicalPath(target) }
}

export type BrowseEntry = { name: string; path: string }

type BrowseError = 'browsePathAbsolute' | 'browsePathMissing' | 'browsePathNotDirectory'

export type BrowseResult = { ok: true; entries: BrowseEntry[] } | { ok: false; error: BrowseError }

/**
 * 列出某个目录下的子目录，供设置页弹窗浏览选择稿件目录。
 * 只要求路径是已存在的目录，不校验是否可写（选定时另由 checkContentRoot 拦截）。
 */
export function browseDirectory(input: string): BrowseResult {
  const expanded = expandAbsolute(input)
  if (!expanded.ok) return { ok: false, error: 'browsePathAbsolute' }
  const target = expanded.path
  if (!existsSync(target)) return { ok: false, error: 'browsePathMissing' }
  try {
    if (!statSync(target).isDirectory()) return { ok: false, error: 'browsePathNotDirectory' }
  } catch {
    return { ok: false, error: 'browsePathNotDirectory' }
  }
  const entries = readdirSync(target, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => ({ name: entry.name, path: path.join(target, entry.name) }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return { ok: true, entries }
}

import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { platformAvatarUrl } from './avatar.ts'
import { pyramidHref, type PyramidLayer } from './pyramid.ts'
import type { StudioLine } from './ship.ts'
import { writeAllowedJson } from './save.ts'
import { skillsForStandard } from './skills.ts'
import { loadTemplates, type Template } from './templates.ts'
import { platformAssetsDir, platformPositioningFile, platformProfileFile, platformStandardsFile } from '../paths.ts'

/** 每个平台独立的作者身份。不再有 face 人设和 bio/thesis。 */
export type KitIdentity = {
  name: string
  promise: string
  avatarUrl?: string
}

/** 平台资料文档。每平台一份 profile.json + positioning.md 组装。 */
export type PlatformKitDocument = {
  positioning: {
    base: KitIdentity | null
    idea?: string
    aims: string[]
    layers: PyramidLayer[]
    text: string
  }
  templates: Template[]
  standards: { name: string; text: string }[]
  standardSkills: { name: string; dir: string }[]
}

/** profile.json 不存在或解析失败时的内置默认。 */
const DEFAULT_PROFILE: Record<string, unknown> = {
  name: '',
  promise: '',
  avatarFile: '',
  pyramid: { idea: '', aims: [], layers: [] },
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value == null || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

function readText(file: string): string | null {
  if (!existsSync(file)) return null
  const text = readFileSync(file, 'utf8').trim()
  return text || null
}

function namedFile(file: string, name: string): { name: string; text: string }[] {
  const text = readText(file)
  return text ? [{ name, text }] : []
}

/** 读某平台的 profile.json，文件不存在或损坏时回落到默认。 */
function readProfile(line: StudioLine): Record<string, unknown> {
  const file = platformProfileFile(line)
  if (!existsSync(file)) return { ...DEFAULT_PROFILE }
  try {
    const parsed = asRecord(JSON.parse(readFileSync(file, 'utf8')))
    return parsed ?? { ...DEFAULT_PROFILE }
  } catch {
    return { ...DEFAULT_PROFILE }
  }
}

function identityFrom(line: StudioLine, raw: Record<string, unknown>): KitIdentity | null {
  const name = str(raw.name)
  const promise = str(raw.promise)
  if (!name && !promise) return null
  const avatarFile = str(raw.avatarFile)
  const avatarUrl = platformAvatarUrl(line, avatarFile)
  return {
    name: name || promise,
    promise: promise || name,
    ...(avatarUrl ? { avatarUrl } : {}),
  }
}

function readPyramid(raw: Record<string, unknown>): Pick<PlatformKitDocument['positioning'], 'idea' | 'aims' | 'layers'> {
  const pyramid = asRecord(raw.pyramid)
  if (!pyramid) return { aims: [], layers: [] }
  const idea = str(pyramid.idea)
  const aims = Array.isArray(pyramid.aims) ? pyramid.aims.map(str).filter(Boolean) : []
  const layers = Array.isArray(pyramid.layers)
    ? pyramid.layers.flatMap((row) => {
        const item = asRecord(row)
        if (!item) return []
        const name = str(item.name)
        if (!name) return []
        const job = str(item.job)
        const open = str(item.open)
        const href = pyramidHref(str(item.href))
        const layer: PyramidLayer = { name }
        if (job) layer.job = job
        if (href) layer.href = href
        if (open) layer.open = open
        return [layer]
      })
    : []
  return { ...(idea ? { idea } : {}), aims, layers }
}

/** 每平台从 profile.json + positioning.md 组装定位。 */
function platformPositioning(line: StudioLine): PlatformKitDocument['positioning'] {
  const profile = readProfile(line)
  const base = identityFrom(line, profile)
  const pyramid = readPyramid(profile)
  const text = readText(platformPositioningFile(line)) ?? ''
  return { base, ...pyramid, text }
}

function standardsFor(line: StudioLine): { name: string; text: string }[] {
  return namedFile(platformStandardsFile(line), '成稿标准.md')
}

/** 只替换某平台 profile.json 里金字塔的层。文件不存在时自动创建默认 profile。 */
export function savePlatformPyramid(
  line: StudioLine,
  layers: PyramidLayer[],
): { ok: true } | { ok: false; error: 'pyramidMissing' } {
  const file = platformProfileFile(line)
  let raw: unknown
  if (!existsSync(file)) {
    mkdirSync(platformAssetsDir(line), { recursive: true })
    raw = { ...DEFAULT_PROFILE }
  } else {
    try {
      raw = JSON.parse(readFileSync(file, 'utf8')) as unknown
    } catch {
      raw = { ...DEFAULT_PROFILE }
    }
  }
  const record = asRecord(raw) ?? { ...DEFAULT_PROFILE }
  const pyramid = asRecord(record.pyramid) ?? {}
  record.pyramid = { ...pyramid, layers }
  writeAllowedJson(file, record)
  return { ok: true }
}

export function loadPlatformKit(line: StudioLine): PlatformKitDocument {
  return {
    positioning: platformPositioning(line),
    templates: loadTemplates(line),
    standards: standardsFor(line),
    standardSkills: skillsForStandard(line).map((skill) => ({ name: skill.name, dir: skill.dir })),
  }
}

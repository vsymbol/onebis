import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import type { PyramidLayer } from './pyramid.ts'
import type { StudioLine } from './ship.ts'
import { writeAllowedJson } from './save.ts'
import { PLATFORM_MATERIALS } from './platformMaterials/index.ts'
import type { Template } from './templates.ts'
import { platformAssetsDir, platformProfileFile } from '../paths.ts'

/**
 * 平台资料文档。平台定位、平台规则与稿件模板都内置在
 * core/platformMaterials，不随用户稿件目录变化。
 */
export type PlatformKitDocument = {
  positioning: { text: string }
  templates: Template[]
  rules: { text: string }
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
  const material = PLATFORM_MATERIALS[line]
  return {
    positioning: { text: material.positioning },
    templates: material.templates,
    rules: { text: material.rules },
  }
}
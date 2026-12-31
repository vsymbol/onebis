import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { DIGEST_MAX } from '../core/digestLimit.ts'
import { IMAGE_LIMITS, VIDEO_CAPTION_MAX } from '../core/kindBase.ts'
import { ZHIHU_BODY_MAX } from '../core/outboxLimits.ts'
import { CONTENT_ROOT } from '../paths.ts'
import type { ArtifactInfo } from '../core/artifacts.ts'
import { readinessFor, type Readiness } from '../core/exportGate.ts'
import { skillsHintFor } from '../core/skills.ts'
import { SHIP_METRICS, type ShipOutlet } from '../core/ship.ts'
import { STAGES, isPublishedBehind, type Stage } from '../core/status.ts'
import type { AssetRef, ChannelRequirements, ContentTypeSpec, ExportBundle, FieldSpec, ItemDetail, ItemSummary } from './types.ts'

export const LIMITS = {
  wechat: { digest: DIGEST_MAX },
  xiaohongshu: {
    title: IMAGE_LIMITS.xiaohongshu.titleMax,
    body: IMAGE_LIMITS.xiaohongshu.bodyMax,
    images: IMAGE_LIMITS.xiaohongshu.imagesMax,
    topics: IMAGE_LIMITS.xiaohongshu.topicsMax,
    topic: IMAGE_LIMITS.xiaohongshu.topicMax,
  },
  'wechat-pic': {
    title: IMAGE_LIMITS['wechat-pic'].titleMax,
    body: IMAGE_LIMITS['wechat-pic'].bodyMax,
    images: IMAGE_LIMITS['wechat-pic'].imagesMax,
  },
  x: {},
  weibo: {},
  threads: {},
  bluesky: {},
  mastodon: {},
  jike: {},
  zhihu: { body: ZHIHU_BODY_MAX },
  sspai: { body: ZHIHU_BODY_MAX },
  v2ex: { body: ZHIHU_BODY_MAX },
  juejin: { body: ZHIHU_BODY_MAX },
  appinn: { body: ZHIHU_BODY_MAX },
  douyin: { caption: VIDEO_CAPTION_MAX },
  'wechat-channels': { caption: VIDEO_CAPTION_MAX },
} as const

export const CHANNEL_CAPABILITIES = ['list', 'get', 'create', 'save', 'check', 'stage', 'export'] as const
export const CHANNEL_STAGES: Stage[] = [...STAGES]

const CONTENT_TYPE_LABEL: Record<string, string> = {
  article: '文章',
  note: '笔记',
  post: '帖子',
  answer: '回答',
  film: '成片',
}

export function contentTypeSpec(
  id: string,
  fieldSpecs: readonly FieldSpec[],
  exportFormats: readonly string[],
  assetRoles: AssetRef['role'][],
): ContentTypeSpec {
  return {
    id,
    label: CONTENT_TYPE_LABEL[id] ?? id,
    fieldSpecs: [...fieldSpecs],
    exportFormats: [...exportFormats],
    requirements: requirementsOf(fieldSpecs),
    assetRoles,
  }
}

export function requirementsOf(specs: readonly FieldSpec[]): ChannelRequirements {
  return {
    export: specs.filter((spec) => spec.requiredFor?.includes('export')).map((spec) => spec.name === 'segments' ? 'body' : spec.name),
  }
}

/** 发布记录不属于正文，结构随当前平台出口返回，避免调用方猜 ship 的键和值。 */
function shipSpec(outlets: readonly string[]): FieldSpec {
  const outlet = (outlets[0] ?? 'channel') as ShipOutlet
  const specs = SHIP_METRICS[outlet] ?? []
  const metrics: Record<string, number | boolean> = {}
  for (const spec of specs) metrics[spec.key] = spec.kind === 'flag' ? true : spec.kind === 'percent' ? 32.5 : 100
  const keys = specs.map((spec) => spec.key).join('、')
  return {
    name: 'ship',
    type: 'object',
    example: { [outlet]: { url: 'https://example.com/post/123', stats: { capturedAt: '2026-12-31', metrics } } },
    note: `发布记录，以出口为键；当前可用出口：${outlets.join('、')}。每项包含 url（已发布链接，可为空字符串）和 stats（一周数据，可为 null 或 { capturedAt, metrics }；capturedAt 是 YYYY-MM-DD 采集日期，metrics 只接受当前出口声明的指标，留空的指标不要传，传 null 清除）。当前出口可用指标：${outlet} → ${keys}。只登记发布链接和数据，不是正文，不改变 revision，也不会产生“发布后有改动”。`,
  }
}

export function withShipSpec(specs: readonly FieldSpec[], outlets: readonly string[]): FieldSpec[] {
  return [...specs, shipSpec(outlets)]
}

export function updatedAtOf(abs: string): string {
  // 稿件可能在请求中途被新建/删除会话移除，缺失时按最早时间返回，不打断整条列表。
  try {
    return statSync(abs).mtime.toISOString()
  } catch {
    return new Date(0).toISOString()
  }
}

export function relPath(abs: string): string {
  return path.relative(CONTENT_ROOT, abs).split(path.sep).join('/')
}

/** 内容根内的相对路径。符号链接和逃出内容根的路径不返回。 */
export function assetRef(abs: string, role: AssetRef['role'], file: string): AssetRef | null {
  const resolved = path.resolve(abs)
  const rel = path.relative(path.resolve(CONTENT_ROOT), resolved)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null
  const display = rel.split(path.sep).join('/')
  if (!existsSync(resolved)) return { role, file, path: display, exists: false }
  if (lstatSync(resolved).isSymbolicLink()) return null
  return { role, file, path: display, exists: true }
}

/** 素材名落在指定目录里，并且不是逃出内容根的符号链接。 */
export function assetReady(dir: string, name: string): boolean {
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) return false
  const ref = assetRef(path.join(dir, name), 'file', name)
  return ref?.exists === true
}

export function readJson(abs: string): Record<string, unknown> {
  const parsed = JSON.parse(readFileSync(abs, 'utf8')) as unknown
  if (typeof parsed !== 'object' || parsed == null || Array.isArray(parsed)) return {}
  return parsed as Record<string, unknown>
}

export function projectItem(input: {
  summary: Omit<ItemSummary, 'publishedBehind'>
  content: Record<string, unknown>
  fieldSpecs: readonly FieldSpec[]
  requirements: ChannelRequirements
  assets: AssetRef[]
  ship: ItemDetail['ship']
  revision: string
  publishedRevision: string | null
  parsed?: boolean
  artifacts?: ArtifactInfo[]
  warnings?: string[]
}): ItemDetail {
  const readiness: Readiness = readinessFor({
    channel: input.summary.channel,
    stage: input.summary.stage,
    parsed: input.parsed !== false,
    content: input.content,
    fileExists: (name) => input.assets.some((asset) => asset.file === name && asset.exists),
  })
  return {
    ...input.summary,
    publishedBehind: isPublishedBehind(input.summary.stage, input.revision, input.publishedRevision),
    content: input.content,
    fieldSpecs: [...input.fieldSpecs],
    requirements: input.requirements,
    assets: input.assets,
    ship: input.ship,
    revision: input.revision,
    publishedRevision: input.publishedRevision,
    readiness,
    artifacts: input.artifacts ?? [],
    skills: skillsHintFor(input.summary.itemPath),
    warnings: input.warnings ?? [],
  }
}

function bundleId(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 20)
}

export function finishBundle(
  input: Omit<ExportBundle, 'exportId' | 'generatedAt' | 'warnings'> & { warnings?: string[] },
): ExportBundle {
  const warnings = input.warnings ?? []
  const exportId = bundleId({
    channel: input.channel,
    outlet: input.outlet,
    format: input.format,
    title: input.title ?? '',
    text: input.text ?? '',
    html: input.html ?? '',
    assets: input.assets.map((asset) => [asset.role, asset.file, asset.path ?? '', asset.url ?? '']),
  })
  return { ...input, warnings, exportId, generatedAt: new Date().toISOString() }
}

export function summaryOf(detail: ItemDetail): ItemSummary {
  return {
    channel: detail.channel,
    id: detail.id,
    itemPath: detail.itemPath,
    title: detail.title,
    stage: detail.stage,
    publishedBehind: detail.publishedBehind,
    contentType: detail.contentType,
    outlets: detail.outlets,
    publishedAt: detail.publishedAt,
    updatedAt: detail.updatedAt,
  }
}

export function matchesQuery(id: string, title: string, query: string | undefined): boolean {
  if (!query) return true
  return id.includes(query) || title.includes(query)
}

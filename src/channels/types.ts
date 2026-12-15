import type { ArtifactInfo } from '../core/artifacts.ts'
import type { Readiness } from '../core/exportGate.ts'
import type { ShipEntry } from '../core/ship.ts'
import type { Stage } from '../core/status.ts'
import type { SkillHint } from '../core/skills.ts'

export type ContentKind = 'text' | 'image' | 'video'

export type FieldSpec = {
  name: string
  type: 'string' | 'number' | 'boolean' | 'array' | 'object'
  example?: unknown
  note?: string
  /** 出现 `export` 时，该字段是导出必填。 */
  requiredFor?: 'export'[]
}

export type ChannelRequirements = { export: string[] }

export type ContentTypeSpec = {
  id: string
  label: string
  fieldSpecs: FieldSpec[]
  exportFormats: string[]
  requirements: ChannelRequirements
  assetRoles: AssetRef['role'][]
}

export type ChannelCapability = {
  id: string
  label: string
  contentKind: ContentKind
  contentType: string
  contentTypes: ContentTypeSpec[]
  outlets: string[]
  capabilities: ('list' | 'get' | 'create' | 'save' | 'check' | 'stage' | 'export')[]
  fieldSpecs: FieldSpec[]
  requirements: ChannelRequirements
  exportFormats: string[]
  limits: Record<string, number>
  stages: Stage[]
}

export type ItemSummary = {
  channel: string
  id: string
  itemPath: string
  title: string
  stage: Stage
  contentType: string
  outlets: string[]
  publishedAt: string | null
  publishedBehind: boolean
  updatedAt: string
}

export type AssetRef = {
  role: 'cover' | 'image' | 'video' | 'inline' | 'still' | 'cut' | 'file'
  file: string
  path?: string
  url?: string
  exists: boolean
}

export type ItemDetail = ItemSummary & {
  content: Record<string, unknown>
  fieldSpecs: FieldSpec[]
  requirements: ChannelRequirements
  assets: AssetRef[]
  ship: Record<string, ShipEntry>
  revision: string
  publishedRevision: string | null
  readiness: Readiness
  artifacts: ArtifactInfo[]
  skills: SkillHint[]
  warnings: string[]
}

export type ExportBundle = {
  exportId: string
  generatedAt: string
  channel: string
  contentKind: ContentKind
  outlet: string
  format: 'text' | 'html' | 'images' | 'video'
  title?: string
  text?: string
  html?: string
  assets: AssetRef[]
  warnings: string[]
}

export type ExportPreview = { preview: true; channel: string; id: string }

type ListFilter = { stage?: Stage; query?: string }

export type ChannelAdapter = {
  readonly id: string
  readonly label: string
  readonly contentKind: ContentKind
  readonly contentType: string
  readonly contentTypes: readonly ContentTypeSpec[]
  readonly outlets: readonly string[]
  readonly fieldSpecs: readonly FieldSpec[]
  readonly requirements: ChannelRequirements
  readonly exportFormats: readonly string[]
  readonly limits: Record<string, number>
  list(filter: ListFilter): { rows: ItemSummary[]; readErrors: string[] }
  get(id: string): ItemDetail | null
  create(title: string, fields: Record<string, unknown> | undefined, contentType?: string): ItemDetail
  save(id: string, patch: Record<string, unknown>, expectedRevision: string): ItemDetail
  check(id: string): Readiness
  setStage(id: string, stage: Stage): ItemDetail
  export(id: string, outlet: string, format: string): ExportBundle
}

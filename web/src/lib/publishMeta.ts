import { composePublishText, type PublishTextMeta } from '../../../src/core/platformContent.ts'
import { postSegmentText, type PostSegment } from '../../../src/core/postSegments.ts'

export type PublishMetaShot = {
  node: string
  category: string
  tags: string[]
  summary: string
  coverFile: string
  coverNote: string
  declaration: string
  websiteUrl: string
  price: string
}

export function metaOf(value: Partial<PublishMetaShot> | null | undefined): PublishMetaShot {
  return {
    node: value?.node ?? '',
    category: value?.category ?? '',
    tags: value?.tags ?? [],
    summary: value?.summary ?? '',
    coverFile: value?.coverFile ?? '',
    coverNote: value?.coverNote ?? '',
    declaration: value?.declaration ?? 'none',
    websiteUrl: value?.websiteUrl ?? '',
    price: value?.price ?? '',
  }
}

export function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

const META_KEYS = ['node', 'category', 'tags', 'summary', 'coverFile', 'coverNote', 'declaration', 'websiteUrl', 'price'] as const

export function sameMeta(a: PublishMetaShot, b: PublishMetaShot): boolean {
  return META_KEYS.every((key) => key === 'tags' ? sameList(a.tags, b.tags) : a[key] === b[key])
}

/** 只提交发生变化的平台字段，避免把其他平台的空值写入请求。 */
export function changedMeta(before: PublishMetaShot, current: PublishMetaShot): Partial<PublishMetaShot> {
  const patch: Partial<PublishMetaShot> = {}
  for (const key of META_KEYS) {
    const equal = key === 'tags' ? sameList(before.tags, current.tags) : before[key] === current[key]
    if (!equal) Object.assign(patch, { [key]: key === 'tags' ? [...current.tags] : current[key] })
  }
  return patch
}

export function withMetaPatch(meta: PublishMetaShot, patch: Partial<PublishMetaShot>): PublishMetaShot {
  return { ...meta, ...patch, ...(patch.tags ? { tags: [...patch.tags] } : {}) }
}

/** 标签与话题共用的唯一拆分规则：去首尾空白、去前导 #、去空、去重。 */
export function splitChipTokens(value: string, splitWhitespace: boolean): string[] {
  const parts = value.split(splitWhitespace ? /[,，\s]+/ : /[，,]/)
  return [...new Set(parts.map((part) => part.trim().replace(/^#+/, '')).filter(Boolean))]
}

export function parseTagsInput(value: string): string[] {
  return splitChipTokens(value, true)
}

export function composeWebPublishText(input: {
  line: string
  title: string
  body: string
  segments?: readonly PostSegment[]
  topics?: readonly string[]
  meta?: PublishTextMeta
  declaration?: string
  formatTopics?: (topics: readonly string[]) => string
}): string {
  const declaration = input.declaration
  return composePublishText({
    channel: input.line,
    title: input.title,
    body: input.segments ? postSegmentText(input.segments, input.formatTopics) : input.body,
    topics: input.segments ? [] : input.topics,
    meta: input.meta,
    formatTopics: input.formatTopics,
    formatDeclaration: declaration ? () => declaration : undefined,
  })
}

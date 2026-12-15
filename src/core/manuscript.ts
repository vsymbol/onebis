import { IMAGE_LINES, VIDEO_LINES } from './kindBase.ts'
import { LINE_OUTLETS, type StudioLine } from './ship.ts'

/** 渠道按内容形态分成长文、动态、图文和视频四类。长文有公开标题和结构正文，动态以一条帖子为主。 */
export const MANUSCRIPT_KINDS = ['text', 'social', 'image', 'video'] as const
export type ManuscriptKind = (typeof MANUSCRIPT_KINDS)[number]

/** 侧栏产线的顺序。同一形态里保持原先的相对次序。 */
export const LINES_BY_MANUSCRIPT = {
  text: ['wechat', 'zhihu', 'sspai', 'v2ex', 'juejin', 'appinn'],
  social: ['x', 'weibo', 'threads', 'bluesky', 'mastodon', 'jike'],
  image: IMAGE_LINES,
  video: VIDEO_LINES,
} as const satisfies Record<ManuscriptKind, readonly StudioLine[]>

const STUDIO_LINE_ORDER: readonly StudioLine[] = MANUSCRIPT_KINDS.flatMap(
  (kind) => LINES_BY_MANUSCRIPT[kind],
)

export type PlatformRail = {
  order: StudioLine[]
  hidden: StudioLine[]
}

export function defaultPlatformRail(): PlatformRail {
  return { order: [...STUDIO_LINE_ORDER], hidden: [] }
}

function isStudioLine(value: unknown): value is StudioLine {
  return typeof value === 'string' && (STUDIO_LINE_ORDER as readonly string[]).includes(value)
}

export function isPlatformRail(value: unknown): value is PlatformRail {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const { order, hidden } = value as { order?: unknown; hidden?: unknown }
  if (!Array.isArray(order) || order.length !== STUDIO_LINE_ORDER.length) return false
  if (!order.every(isStudioLine) || new Set(order).size !== order.length) return false
  if (!Array.isArray(hidden) || !hidden.every(isStudioLine)) return false
  if (new Set(hidden).size !== hidden.length) return false
  const groupedOrder = MANUSCRIPT_KINDS.flatMap((kind) =>
    order.filter((line) => lineKind(line) === kind),
  )
  return order.every((line, index) => line === groupedOrder[index])
}

/** 渠道手册里没有产线的站。即刻、朋友圈和技术群在手册里合成 social，发布记录只跟随即刻；Linux.do 不建稿。 */
const HANDBOOK_KIND = {
  social: 'social',
  linuxdo: 'text',
} as const satisfies Record<string, ManuscriptKind>

function lineKind(line: StudioLine): ManuscriptKind {
  for (const kind of MANUSCRIPT_KINDS) {
    if ((LINES_BY_MANUSCRIPT[kind] as readonly string[]).includes(line)) return kind
  }
  throw new Error(`平台 ${line} 未配置稿件类型`)
}

/** 产线用 LINES_BY_MANUSCRIPT。产线带出的出口跟该产线。手册里多出来的站用 HANDBOOK_KIND。 */
export function manuscriptKindOf(id: string): ManuscriptKind {
  if ((Object.keys(LINE_OUTLETS) as string[]).includes(id)) return lineKind(id as StudioLine)
  for (const line of Object.keys(LINE_OUTLETS) as StudioLine[]) {
    if ((LINE_OUTLETS[line] as readonly string[]).includes(id)) return lineKind(line)
  }
  if (Object.prototype.hasOwnProperty.call(HANDBOOK_KIND, id)) {
    return HANDBOOK_KIND[id as keyof typeof HANDBOOK_KIND]
  }
  throw new Error(`平台 ${id} 未配置稿件类型`)
}

/** 按形态分组，组内保持传入顺序。某一形态没有条目时不给出空组。 */
export function groupByManuscript<T>(rows: readonly T[], idOf: (row: T) => string): { kind: ManuscriptKind; rows: T[] }[] {
  const buckets = new Map<ManuscriptKind, T[]>(MANUSCRIPT_KINDS.map((kind) => [kind, []]))
  for (const row of rows) buckets.get(manuscriptKindOf(idOf(row)))!.push(row)
  return MANUSCRIPT_KINDS.flatMap((kind) => {
    const items = buckets.get(kind) ?? []
    return items.length > 0 ? [{ kind, rows: items }] : []
  })
}

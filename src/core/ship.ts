import type { BlockLine } from './kindBase.ts'
import { nowDay } from './topic.ts'

export const SHIP_OUTLETS = ['wechat', 'xiaohongshu', 'wechat-pic', 'x', 'weibo', 'threads', 'bluesky', 'mastodon', 'zhihu', 'sspai', 'v2ex', 'juejin', 'appinn', 'jike', 'douyin', 'wechat-channels'] as const
export type ShipOutlet = (typeof SHIP_OUTLETS)[number]

export const LINE_OUTLETS = {
  wechat: ['wechat'],
  xiaohongshu: ['xiaohongshu'],
  'wechat-pic': ['wechat-pic'],
  x: ['x'],
  weibo: ['weibo'],
  threads: ['threads'],
  bluesky: ['bluesky'],
  mastodon: ['mastodon'],
  zhihu: ['zhihu'],
  sspai: ['sspai'],
  v2ex: ['v2ex'],
  juejin: ['juejin'],
  appinn: ['appinn'],
  jike: ['jike'],
  douyin: ['douyin'],
  'wechat-channels': ['wechat-channels'],
} as const satisfies Record<string, readonly ShipOutlet[]>
export type StudioLine = keyof typeof LINE_OUTLETS
/** 公众号文章使用独立资源前缀，其余稿件渠道的接口与产线同名。 */
export function manuscriptApiOfLine(line: StudioLine): string {
  return line === 'wechat' ? '/api/articles' : `/api/${line}`
}

export { BLOCK_LINES, isBlockLine } from './kindBase.ts'
export type { BlockLine } from './kindBase.ts'

/** 知乎粘贴语义 HTML。少数派、V2EX、掘金、小众软件的编辑器吃 Markdown。 */
const MARKDOWN_LINES = ['sspai', 'v2ex', 'juejin', 'appinn'] as const

export function blockCopiesMarkdown(line: BlockLine): boolean {
  return (MARKDOWN_LINES as readonly string[]).includes(line)
}

export type ShipField = 'url' | 'stats'
type ShipMetricKind = 'count' | 'percent' | 'flag'
/** 平台后台的一周指标：key 是 MCP 与文件里的字段名，kind 决定输入与校验方式。 */
export type ShipMetric = { key: string; kind: ShipMetricKind }
type ShipMetricValue = number | boolean
export type ShipStats = { capturedAt: string; metrics: Record<string, ShipMetricValue> }
type ShipMetricPatch = ShipMetricValue | null
export type ShipStatsPatch = { capturedAt?: string; metrics?: Record<string, ShipMetricPatch> }
export type ShipEntryPatch = { url?: string; stats?: ShipStatsPatch | null }
export type ShipEntry = { url: string; stats: ShipStats | null }
export type Ship = Partial<Record<ShipOutlet, ShipEntry>>
export type ShipPatch = Partial<Record<ShipOutlet, ShipEntryPatch | null>>

/** 每个平台登记哪些项。全部平台共用同一套记录结构和读写逻辑，只在这里声明差异。 */
export const SHIP_FIELDS: Record<ShipOutlet, readonly ShipField[]> = {
  wechat: ['url', 'stats'],
  xiaohongshu: ['url', 'stats'],
  'wechat-pic': ['url', 'stats'],
  x: ['url', 'stats'],
  weibo: ['url', 'stats'],
  threads: ['url', 'stats'],
  bluesky: ['url', 'stats'],
  mastodon: ['url', 'stats'],
  zhihu: ['url', 'stats'],
  sspai: ['url', 'stats'],
  v2ex: ['url', 'stats'],
  juejin: ['url', 'stats'],
  appinn: ['url', 'stats'],
  jike: ['url', 'stats'],
  douyin: ['url', 'stats'],
  'wechat-channels': ['url', 'stats'],
}

/** 一周数据按平台声明固定指标；留空的指标不写入，不当作 0。 */
export const SHIP_METRICS: Record<ShipOutlet, readonly ShipMetric[]> = {
  wechat: [
    { key: 'read', kind: 'count' },
    { key: 'share', kind: 'count' },
    { key: 'love', kind: 'count' },
    { key: 'message', kind: 'count' },
  ],
  xiaohongshu: [
    { key: 'view', kind: 'count' },
    { key: 'like', kind: 'count' },
    { key: 'save', kind: 'count' },
    { key: 'comment', kind: 'count' },
  ],
  'wechat-pic': [
    { key: 'read', kind: 'count' },
    { key: 'like', kind: 'count' },
    { key: 'share', kind: 'count' },
  ],
  x: [
    { key: 'impression', kind: 'count' },
    { key: 'reply', kind: 'count' },
    { key: 'repost', kind: 'count' },
  ],
  weibo: [
    { key: 'read', kind: 'count' },
    { key: 'repost', kind: 'count' },
    { key: 'comment', kind: 'count' },
    { key: 'like', kind: 'count' },
  ],
  threads: [
    { key: 'view', kind: 'count' },
    { key: 'reply', kind: 'count' },
    { key: 'repost', kind: 'count' },
    { key: 'like', kind: 'count' },
  ],
  bluesky: [
    { key: 'impression', kind: 'count' },
    { key: 'reply', kind: 'count' },
    { key: 'repost', kind: 'count' },
    { key: 'like', kind: 'count' },
  ],
  mastodon: [
    { key: 'impression', kind: 'count' },
    { key: 'reply', kind: 'count' },
    { key: 'repost', kind: 'count' },
    { key: 'favorite', kind: 'count' },
  ],
  zhihu: [
    { key: 'read', kind: 'count' },
    { key: 'vote', kind: 'count' },
    { key: 'comment', kind: 'count' },
    { key: 'save', kind: 'count' },
  ],
  sspai: [
    { key: 'read', kind: 'count' },
    { key: 'comment', kind: 'count' },
    { key: 'like', kind: 'count' },
  ],
  v2ex: [
    { key: 'reply', kind: 'count' },
    { key: 'click', kind: 'count' },
  ],
  juejin: [
    { key: 'read', kind: 'count' },
    { key: 'like', kind: 'count' },
    { key: 'comment', kind: 'count' },
  ],
  appinn: [
    { key: 'listed', kind: 'flag' },
    { key: 'read', kind: 'count' },
  ],
  jike: [
    { key: 'repost', kind: 'count' },
    { key: 'reply', kind: 'count' },
  ],
  douyin: [
    { key: 'play', kind: 'count' },
    { key: 'completion', kind: 'percent' },
    { key: 'like', kind: 'count' },
    { key: 'comment', kind: 'count' },
  ],
  'wechat-channels': [
    { key: 'like', kind: 'count' },
    { key: 'share', kind: 'count' },
    { key: 'love', kind: 'count' },
    { key: 'comment', kind: 'count' },
    { key: 'friendFollow', kind: 'count' },
  ],
}

const STATS_DUE_DAYS = 7

function asRecord(value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== 'object' || value == null || Array.isArray(value)) throw new Error(`${where} 须是对象`)
  return value as Record<string, unknown>
}

function readUrl(value: unknown, where: string): string {
  const text = String(value ?? '').trim()
  if (text !== '' && !/^https?:\/\//.test(text)) throw new Error(`${where} 链接须以 http:// 或 https:// 开头`)
  return text
}

function isDayText(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const [year, month, day] = text.split('-').map(Number)
  const date = new Date(Date.UTC(year!, month! - 1, day!))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day
}

function readCapturedAt(value: unknown, where: string): string {
  const text = value == null ? '' : String(value).trim()
  if (text === '') return nowDay(new Date())
  if (!isDayText(text)) throw new Error(`${where}.capturedAt 须是 YYYY-MM-DD 日期`)
  return text
}

function readMetricValue(spec: ShipMetric, value: unknown, where: string): ShipMetricValue {
  if (spec.kind === 'flag') {
    if (typeof value !== 'boolean') throw new Error(`${where}.${spec.key} 须是 true 或 false`)
    return value
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${where}.${spec.key} 须是数字`)
  if (spec.kind === 'count') {
    if (!Number.isInteger(value) || value < 0) throw new Error(`${where}.${spec.key} 须是不小于 0 的整数`)
  } else if (value < 0 || value > 100) {
    throw new Error(`${where}.${spec.key} 须在 0 到 100 之间`)
  }
  return value
}

function metricSpecsOf(outlet: ShipOutlet): Map<string, ShipMetric> {
  return new Map(SHIP_METRICS[outlet].map((spec) => [spec.key, spec]))
}

function emptyShipEntry(): ShipEntry {
  return { url: '', stats: null }
}

function parseMetrics(raw: unknown, outlet: ShipOutlet, where: string): Record<string, ShipMetricValue> {
  const specs = metricSpecsOf(outlet)
  const source = raw == null ? {} : asRecord(raw, where)
  const metrics: Record<string, ShipMetricValue> = {}
  for (const key of Object.keys(source)) {
    const spec = specs.get(key)
    if (!spec) throw new Error(`${where} 不支持的指标 ${key}`)
    const value = source[key]
    if (value == null) continue
    metrics[key] = readMetricValue(spec, value, where)
  }
  return metrics
}

function parseStats(raw: unknown, outlet: ShipOutlet, where: string): ShipStats | null {
  if (raw == null || typeof raw === 'string') return null
  const row = asRecord(raw, where)
  const metrics = parseMetrics(row.metrics, outlet, `${where}.metrics`)
  if (Object.keys(metrics).length === 0) return null
  return { capturedAt: readCapturedAt(row.capturedAt, where), metrics }
}

function parseEntry(raw: unknown, outlet: ShipOutlet, where: string): ShipEntry {
  if (raw == null) return emptyShipEntry()
  const row = asRecord(raw, where)
  return {
    url: readUrl(row.url, where),
    stats: parseStats(row.stats, outlet, where),
  }
}

/** 一个稿件只读本产线的主平台；文件里其它渠道的记录不进入这篇稿件。 */
export function parseShip(raw: unknown, outlets: readonly ShipOutlet[], sourcePath: string): Ship {
  const ship: Ship = {}
  for (const key of outlets) ship[key] = emptyShipEntry()
  if (raw == null) return ship
  const row = asRecord(raw, `${sourcePath} ship`)
  for (const key of Object.keys(row)) {
    if (!(SHIP_OUTLETS as readonly string[]).includes(key)) throw new Error(`${sourcePath} ship 不合法`)
    if (!(outlets as readonly string[]).includes(key)) continue
    ship[key as ShipOutlet] = parseEntry(row[key], key as ShipOutlet, `${sourcePath} ship.${key}`)
  }
  return ship
}

function sameStats(a: ShipStats | null, b: ShipStats | null): boolean {
  if (a === b) return true
  if (!a || !b || a.capturedAt !== b.capturedAt) return false
  const keys = Object.keys(a.metrics)
  return keys.length === Object.keys(b.metrics).length && keys.every((key) => a.metrics[key] === b.metrics[key])
}

function sameShipEntry(a: ShipEntry | undefined, b: ShipEntry | undefined): boolean {
  const left = a ?? emptyShipEntry()
  const right = b ?? emptyShipEntry()
  return left.url === right.url && sameStats(left.stats, right.stats)
}

/** 编辑栈比较整份发布记录；空记录和显式空出口视为同一份。 */
export function sameShip(a: Ship, b: Ship): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<ShipOutlet>
  for (const outlet of keys) {
    if (!sameShipEntry(a[outlet], b[outlet])) return false
  }
  return true
}

/** 由前后两份完整发布记录生成最小 PATCH，撤销、重做和普通编辑共用。 */
export function changedShip(before: Ship, after: Ship): ShipPatch | null {
  const patch: ShipPatch = {}
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<ShipOutlet>
  for (const outlet of keys) {
    const prev = before[outlet] ?? emptyShipEntry()
    const next = after[outlet]
    if (sameShipEntry(prev, next)) continue
    if (!next) {
      patch[outlet] = null
      continue
    }
    const entry: ShipEntryPatch = {}
    if (next.url !== prev.url) entry.url = next.url
    if (!sameStats(prev.stats, next.stats)) {
      if (!next.stats) {
        entry.stats = null
      } else {
        const stats: ShipStatsPatch = {}
        if (next.stats.capturedAt !== prev.stats?.capturedAt) stats.capturedAt = next.stats.capturedAt
        const metrics: Record<string, ShipMetricPatch> = {}
        const metricKeys = new Set([...Object.keys(prev.stats?.metrics ?? {}), ...Object.keys(next.stats.metrics)])
        for (const key of metricKeys) {
          const value = next.stats.metrics[key]
          if (value === undefined) metrics[key] = null
          else if (value !== prev.stats?.metrics[key]) metrics[key] = value
        }
        if (Object.keys(metrics).length > 0) stats.metrics = metrics
        entry.stats = stats
      }
    }
    patch[outlet] = entry
  }
  return Object.keys(patch).length > 0 ? patch : null
}

/** 客户端把发布面板的局部 PATCH 立即合入编辑快照；与服务端 mergeShip 保持同一语义。 */
export function applyShipPatch(current: Ship, patch: ShipPatch, today = nowDay(new Date())): Ship {
  const next = { ...current }
  for (const [key, edit] of Object.entries(patch) as [ShipOutlet, ShipEntryPatch | null | undefined][]) {
    if (edit == null) {
      delete next[key]
      continue
    }
    const base = next[key] ?? emptyShipEntry()
    let stats = base.stats
    if ('stats' in edit) {
      if (edit.stats == null) {
        stats = null
      } else {
        const metrics: Record<string, ShipMetricValue> = { ...(base.stats?.metrics ?? {}) }
        for (const [metric, value] of Object.entries(edit.stats.metrics ?? {})) {
          if (value == null) delete metrics[metric]
          else metrics[metric] = value
        }
        stats = Object.keys(metrics).length === 0
          ? null
          : { capturedAt: edit.stats.capturedAt ?? base.stats?.capturedAt ?? today, metrics }
      }
    }
    next[key] = {
      url: 'url' in edit ? (edit.url ?? base.url) : base.url,
      stats,
    }
  }
  return next
}

function readStatsPatch(patch: unknown, outlet: ShipOutlet, where: string): ShipStatsPatch | null {
  if (patch == null) return null
  if (typeof patch === 'string') {
    if (patch.trim() === '') return null
    throw new Error(`${where}.stats 须使用结构化指标`)
  }
  const row = asRecord(patch, `${where}.stats`)
  const next: ShipStatsPatch = {}
  if ('capturedAt' in row && row.capturedAt != null && String(row.capturedAt).trim() !== '') {
    next.capturedAt = readCapturedAt(row.capturedAt, `${where}.stats`)
  }
  if ('metrics' in row) {
    const specs = metricSpecsOf(outlet)
    const edits = row.metrics == null ? {} : asRecord(row.metrics, `${where}.stats.metrics`)
    const metrics: Record<string, ShipMetricPatch> = {}
    for (const key of Object.keys(edits)) {
      const spec = specs.get(key)
      if (!spec) throw new Error(`${where}.stats 不支持的指标 ${key}`)
      const value = edits[key]
      metrics[key] = value == null ? null : readMetricValue(spec, value, `${where}.stats.metrics`)
    }
    next.metrics = metrics
  }
  return next
}

function readShipPatch(patch: unknown, outlets: readonly ShipOutlet[], sourcePath: string): ShipPatch {
  const row = asRecord(patch, 'ship')
  const next: ShipPatch = {}
  for (const key of Object.keys(row)) {
    if (!(SHIP_OUTLETS as readonly string[]).includes(key)) throw new Error('ship 不合法')
    if (!(outlets as readonly string[]).includes(key)) throw new Error(`ship.${key} 不是本平台的记录`)
    const outlet = key as ShipOutlet
    if (row[key] == null) {
      next[outlet] = null
      continue
    }
    const where = `${sourcePath} ship.${key}`
    const edit = asRecord(row[key], `ship.${key}`)
    const entry: ShipEntryPatch = {}
    if ('url' in edit) entry.url = readUrl(edit.url, where)
    if ('stats' in edit) entry.stats = readStatsPatch(edit.stats, outlet, where)
    next[outlet] = entry
  }
  return next
}

/** 合并作者在发布面板里改的链接和数据。只接受本产线的主平台；校验后走与客户端同一套补丁合并。 */
export function mergeShip(current: Ship, patch: unknown, outlets: readonly ShipOutlet[], sourcePath: string): Ship {
  return applyShipPatch(current, readShipPatch(patch, outlets, sourcePath))
}

function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}

export type FileMetaPatch = { ship?: unknown }

/** 发布满一周仍没抄数据的平台。日期取自稿件进入发布阶段时记下的那一天。 */
export function statsDue(ship: Ship, publishedAt: string | null, today: string): ShipOutlet[] {
  if (!publishedAt || daysBetween(publishedAt, today) < STATS_DUE_DAYS) return []
  return (Object.entries(ship) as [ShipOutlet, ShipEntry | undefined][]).flatMap(([key, entry]) =>
    entry && SHIP_FIELDS[key].includes('stats') && entry.stats == null ? [key] : [],
  )
}

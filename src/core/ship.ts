import type { BlockLine } from './kindBase.ts'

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
export type ShipEntry = { url: string; stats: string }
export type Ship = Partial<Record<ShipOutlet, ShipEntry>>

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

const STATS_MAX = 200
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

function readStats(value: unknown, where: string): string {
  const text = String(value ?? '').trim()
  if ([...text].length > STATS_MAX) throw new Error(`${where} 一周数据最多 ${STATS_MAX} 字`)
  return text
}

function emptyShipEntry(): ShipEntry {
  return { url: '', stats: '' }
}

function parseEntry(raw: unknown, where: string): ShipEntry {
  if (raw == null) return emptyShipEntry()
  const row = asRecord(raw, where)
  return {
    url: readUrl(row.url, where),
    stats: readStats(row.stats, where),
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
    ship[key as ShipOutlet] = parseEntry(row[key], `${sourcePath} ship.${key}`)
  }
  return ship
}

/** 合并作者在发布面板里改的链接和数据。只接受本产线的主平台。 */
export function mergeShip(current: Ship, patch: unknown, outlets: readonly ShipOutlet[], sourcePath: string): Ship {
  const row = asRecord(patch, 'ship')
  const next = { ...current }
  for (const key of Object.keys(row)) {
    if (!(SHIP_OUTLETS as readonly string[]).includes(key)) throw new Error('ship 不合法')
    if (!(outlets as readonly string[]).includes(key)) throw new Error(`ship.${key} 不是本平台的记录`)
    const outlet = key as ShipOutlet
    if (row[key] == null) {
      delete next[outlet]
      continue
    }
    const edit = asRecord(row[key], `ship.${key}`)
    next[outlet] = parseEntry({ ...current[outlet], ...edit }, `${sourcePath} ship.${key}`)
  }
  return next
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
    entry && SHIP_FIELDS[key].includes('stats') && entry.stats === '' ? [key] : [],
  )
}

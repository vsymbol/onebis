import {
  MANUSCRIPT_KINDS,
  defaultPlatformRail,
  manuscriptKindOf,
  type ManuscriptKind,
  type PlatformRail,
} from '../../../src/core/manuscript.ts'
import { LINE_OUTLETS, type StudioLine } from '../../../src/core/ship.ts'
import {
  isQueueStage,
  isStage,
  QUEUE_STAGES,
  sortStudioList,
  type QueueStage,
  type Stage,
} from '../../../src/core/status.ts'
import type { QueueItem, QueuePayload } from './http.ts'
import type { StudioLocale } from '../../../src/locale.ts'
import { copyOf } from './copy/index.ts'
import { collectionChannel, type ChannelKey } from './labels.ts'
import { getLocale } from './locale.tsx'

export {  type QueueStage }

export type QueueCounts = Record<QueueStage, number>

export type RailItem = {
  line: StudioLine
  to: string
  label: string
  hint: string
  channel: ChannelKey
}

const LINE_HINT = {
  wechat: 'wechatHint',
  xiaohongshu: 'xiaohongshuHint',
  'wechat-pic': 'wechatPicHint',
  x: 'xHint',
  weibo: 'weiboHint',
  threads: 'threadsHint',
  bluesky: 'blueskyHint',
  mastodon: 'mastodonHint',
  zhihu: 'zhihuHint',
  sspai: 'sspaiHint',
  v2ex: 'v2exHint',
  juejin: 'juejinHint',
  appinn: 'appinnHint',
  jike: 'jikeHint',
  douyin: 'douyinHint',
  'wechat-channels': 'wechatChannelsHint',
} as const satisfies Record<StudioLine, keyof ReturnType<typeof copyOf>['rail']>

const LINE_ROUTES: readonly { line: StudioLine; to: string; channel: ChannelKey }[] = [
  { line: 'wechat', to: '/wechat', channel: 'wechat' },
  { line: 'xiaohongshu', to: '/xiaohongshu', channel: 'xiaohongshu' },
  { line: 'wechat-pic', to: '/wechat-pic', channel: 'wechat-pic' },
  { line: 'x', to: '/x', channel: 'x' },
  { line: 'weibo', to: '/weibo', channel: 'weibo' },
  { line: 'threads', to: '/threads', channel: 'threads' },
  { line: 'bluesky', to: '/bluesky', channel: 'bluesky' },
  { line: 'mastodon', to: '/mastodon', channel: 'mastodon' },
  { line: 'zhihu', to: '/zhihu', channel: 'zhihu' },
  { line: 'sspai', to: '/sspai', channel: 'sspai' },
  { line: 'v2ex', to: '/v2ex', channel: 'v2ex' },
  { line: 'juejin', to: '/juejin', channel: 'juejin' },
  { line: 'appinn', to: '/appinn', channel: 'appinn' },
  { line: 'jike', to: '/jike', channel: 'jike' },
  { line: 'douyin', to: '/douyin', channel: 'douyin' },
  { line: 'wechat-channels', to: '/wechat-channels', channel: 'wechat-channels' },
]

function lineItem(locale: StudioLocale, line: StudioLine): RailItem {
  const rail = copyOf(locale).rail
  const route = LINE_ROUTES.find((r) => r.line === line)
  return { line, to: route?.to ?? `/${line}`, label: rail[line], hint: rail[LINE_HINT[line]], channel: route?.channel ?? line }
}

export function railItems(
  locale: StudioLocale = getLocale(),
  order: readonly StudioLine[] = defaultPlatformRail().order,
): RailItem[] {
  return order.map((line) => lineItem(locale, line))
}

export function visibleRailItems(locale: StudioLocale, rail: PlatformRail): RailItem[] {
  const hidden = new Set(rail.hidden)
  return railItems(locale, rail.order.filter((line) => !hidden.has(line)))
}

export type RailGroup = { id: string; title: string | null; items: RailItem[] }

/**
 * 产线按稿件形态分组。
 * 模型、技能、MCP 是配置面，单独组成侧栏的 AI 能力分组。今日页由 onebis 图标进入。
 */
export function railNavGroups(
  items: RailItem[],
  titles: Record<ManuscriptKind, string>,
): RailGroup[] {
  const order = [...MANUSCRIPT_KINDS]
  const buckets = new Map<string, RailItem[]>(order.map((id) => [id, []]))
  for (const item of items) {
    const id = railGroupId(item.to)
    const bucket = buckets.get(id)
    if (!bucket) throw new Error(`Sidebar group "${id}" not found.`)
    bucket.push(item)
  }
  return order.flatMap((id) => {
    const rows = buckets.get(id) ?? []
    if (rows.length === 0) return []
    return [{ id, title: titles[id as ManuscriptKind], items: rows }]
  })
}

function railGroupId(to: string): string {
  const line = to.slice(1)
  if ((Object.keys(LINE_OUTLETS) as string[]).includes(line)) return manuscriptKindOf(line)
  throw new Error(`Sidebar path "${to}" has no matching group.`)
}

export const RAIL: RailItem[] = railItems('zh')

export function todayGroups(payload: Pick<QueuePayload, 'draft' | 'review' | 'published'>): {
  draft: QueueItem[]
  review: QueueItem[]
  published: QueuePayload['published']
} {
  return {
    draft: sortStudioList(payload.draft),
    review: sortStudioList(payload.review),
    published: payload.published,
  }
}

type StageCounts = { draft: number; review: number; published: number }

type PlatformSummary = StageCounts & {
  item: RailItem
  total: number
}

type TodaySummary = {
  total: number
  stages: StageCounts
  draftPlatforms: number
  reviewPlatforms: number
  platforms: PlatformSummary[]
  formats: { id: ManuscriptKind; count: number }[]
  updatedToday: number
  updatedWeek: number
  publishedWeek: number
  statsDue: number
}

function localDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** 今日页全局状态：平台、稿件、正在撰写与待发布数量，以及各平台的阶段分布和真实概览指标，不带稿件标题。 */
export function todaySummary(
  payload: Pick<QueuePayload, 'draft' | 'review' | 'published'>,
  items: readonly RailItem[] = RAIL,
  now: Date = new Date(),
): TodaySummary {
  const buckets = new Map<string, StageCounts>()
  const rows = items.map((item) => {
    const counts = { draft: 0, review: 0, published: 0 }
    buckets.set(item.channel, counts)
    return { item, counts }
  })
  const formatCounts = new Map<ManuscriptKind, number>()
  const bump = (stage: keyof StageCounts, collection: string) => {
    const channel = collectionChannel(collection)
    if (!channel) return
    const bucket = buckets.get(channel)
    if (bucket) bucket[stage] += 1
    const kind = manuscriptKindOf(channel)
    formatCounts.set(kind, (formatCounts.get(kind) ?? 0) + 1)
  }
  for (const row of payload.draft) bump('draft', row.collection)
  for (const row of payload.review) bump('review', row.collection)
  for (const row of payload.published) bump('published', row.collection)
  const platforms: PlatformSummary[] = rows.map(({ item, counts }) => ({
    item,
    ...counts,
    total: counts.draft + counts.review + counts.published,
  }))
  platforms.sort((a, b) => b.total - a.total)
  const stages: StageCounts = {
    draft: payload.draft.length,
    review: payload.review.length,
    published: payload.published.length,
  }
  const today = localDay(now)
  const weekStart = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6))
  let updatedToday = 0
  let updatedWeek = 0
  const countActive = (row: QueuePayload['draft'][number]) => {
    const day = localDay(new Date(row.updatedAt))
    if (day === today) updatedToday += 1
    if (day >= weekStart && day <= today) updatedWeek += 1
  }
  for (const row of payload.draft) countActive(row)
  for (const row of payload.review) countActive(row)
  return {
    total: stages.draft + stages.review + stages.published,
    stages,
    draftPlatforms: platforms.filter((row) => row.draft > 0).length,
    reviewPlatforms: platforms.filter((row) => row.review > 0).length,
    platforms,
    formats: MANUSCRIPT_KINDS.flatMap((id) => {
      const count = formatCounts.get(id) ?? 0
      return count > 0 ? [{ id, count }] : []
    }),
    updatedToday,
    updatedWeek,
    publishedWeek: payload.published.filter((row) => row.publishedAt && row.publishedAt >= weekStart && row.publishedAt <= today).length,
    statsDue: payload.published.filter((row) => row.statsDue.length > 0).length,
  }
}

function params(search: string): URLSearchParams {
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
}

function rowsOf(payload: QueuePayload, stage: Stage): QueueItem[] {
  if (stage === 'published') return payload.published
  return payload[stage]
}

export function queueCounts(payload: QueuePayload): QueueCounts {
  const counts: QueueCounts = { draft: 0, review: 0 }
  for (const stage of QUEUE_STAGES) counts[stage] = rowsOf(payload, stage).length
  return counts
}

export function queueSlice(payload: QueuePayload, attention: QueueStage | ''): QueueItem[] {
  if (attention) return sortStudioList(rowsOf(payload, attention))
  return sortStudioList(QUEUE_STAGES.flatMap((stage) => rowsOf(payload, stage)))
}

export function attentionEmpty(attention: QueueStage, locale: StudioLocale = getLocale()): string {
  const text = copyOf(locale).attention
  if (attention === 'draft') return text.draft
  return text.review
}

export function parseAttention(search: string): QueueStage | '' {
  const value = params(search).get('attention')
  return value && isQueueStage(value) ? value : ''
}

export function parseListStage(search: string): Stage | '' {
  const value = params(search).get('stage')
  return value && isStage(value) ? value : ''
}

export function attentionHref(key: QueueStage | ''): string {
  return key ? `/?attention=${key}` : '/'
}

export function listStageHref(pathname: string, stage: Stage | ''): string {
  return stage ? `${pathname}?stage=${stage}` : pathname
}

/** 产线内换稿、换状态时留下平台资料参数，深链不会被默认打开第一篇冲掉。 */
export function keepKit(href: string, search: string): string {
  const kit = new URLSearchParams(search).get('kit')
  if (!kit) return href
  const url = new URL(href, 'http://127.0.0.1')
  if (!url.searchParams.has('kit')) url.searchParams.set('kit', kit)
  const query = url.searchParams.toString()
  return `${url.pathname}${query ? `?${query}` : ''}${url.hash}`
}

export function wechatArticleHref(id: string, opts: { stage?: Stage | '' } = {}): string {
  return opts.stage ? `/wechat/articles/${id}?stage=${opts.stage}` : `/wechat/articles/${id}`
}

export function matchesListStage(stage: string, filter: Stage | ''): boolean {
  return !filter || stage === filter
}

export function firstWorkRow<T extends { id: string; stage: Stage }>(
  rows: readonly T[],
  filter: Stage | '',
): T | undefined {
  const visible = sortStudioList(rows.filter((row) => matchesListStage(row.stage, filter)))
  if (filter) return visible[0]
  return visible.find((row) => row.stage === 'draft') ?? visible.find((row) => row.stage === 'review') ?? visible[0]
}

/** 侧栏和设置页共用：路线对应的稿件集合。 */
const QUEUE_COLLECTIONS: Record<string, string> = {
  '/wechat': 'wechat.articles',
  '/xiaohongshu': 'xiaohongshu.notes',
  '/wechat-pic': 'wechat-pic.notes',
  '/x': 'x.posts',
  '/weibo': 'weibo.posts',
  '/threads': 'threads.posts',
  '/bluesky': 'bluesky.posts',
  '/mastodon': 'mastodon.posts',
  '/zhihu': 'zhihu.articles',
  '/sspai': 'sspai.articles',
  '/v2ex': 'v2ex.articles',
  '/juejin': 'juejin.articles',
  '/appinn': 'appinn.articles',
  '/jike': 'jike.posts',
  '/douyin': 'douyin.films',
  '/wechat-channels': 'wechat-channels.films',
}

/** 某条产线在稿单里的稿件数；设置页统计目录内容时把已发布也算上。 */
export function queueCountFor(queue: QueuePayload | null, to: string, includePublished = false): number {
  const collection = QUEUE_COLLECTIONS[to]
  if (!queue || !collection) return 0
  const rows = includePublished
    ? [...queue.draft, ...queue.review, ...queue.published]
    : [...queue.draft, ...queue.review]
  return rows.filter((item) => item.collection === collection).length
}

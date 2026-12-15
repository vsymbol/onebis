import type { Block } from '../../../src/core/blocks.ts'
import { BRICK_LABEL, fieldHits, LAYOUT_LABEL, ROLE_LABEL } from '../../../src/core/preview.ts'
import type { ShipOutlet } from '../../../src/core/ship.ts'
import type { OutboxLine } from '../../../src/core/outbox.ts'
import { isImageLine, type VideoLine } from '../../../src/core/kindBase.ts'
import type { StudioLocale } from '../../../src/locale.ts'
import { copyOf, type StudioCopy } from './copy/index.ts'
import { getLocale } from './locale.tsx'

export {
  bodyFieldMarks,
  openingLeadIndex,
  promptFieldName,
  fieldHits,
  neighborHits,
  writeFieldName,
  writeFieldPreferenceKey,
  BRICK_LABEL,
  LAYOUT_LABEL,
  ROLE_LABEL,
  type FieldMark,
} from '../../../src/core/preview.ts'

export function headLockReason(locale: StudioLocale = getLocale()) {
  return copyOf(locale).headLock
}

export const HEAD_LOCK_REASON = headLockReason('zh')

export function statusLabel(status: string, locale: StudioLocale = getLocale()): string {
  const labels = copyOf(locale).status
  if (status === 'draft' || status === 'review' || status === 'published') return labels[status]
  return status
}

export function contentTypeLabel(id: string, locale: StudioLocale = getLocale()): string {
  const table = copyOf(locale).contentType
  return id in table ? table[id as keyof typeof table] : id
}

export const pageLoading = copyOf('zh').pageLoading
export const pageUnavailable = copyOf('zh').pageUnavailable

export type ChannelKey =
  | 'desk'
  | 'wechat'
  | 'xiaohongshu'
  | 'wechat-pic'
  | 'x'
  | 'weibo'
  | 'threads'
  | 'bluesky'
  | 'mastodon'
  | 'zhihu'
  | 'sspai'
  | 'v2ex'
  | 'juejin'
  | 'appinn'
  | 'jike'
  | 'douyin'
  | 'wechat-channels'

const COLLECTIONS: Record<string, { channel: ChannelKey; label: keyof StudioCopy['channel'] }> = {
  'wechat.articles': { channel: 'wechat', label: 'wechat' },
  'xiaohongshu.notes': { channel: 'xiaohongshu', label: 'xiaohongshu' },
  'wechat-pic.notes': { channel: 'wechat-pic', label: 'wechat-pic' },
  'x.posts': { channel: 'x', label: 'x' },
  'weibo.posts': { channel: 'weibo', label: 'weibo' },
  'threads.posts': { channel: 'threads', label: 'threads' },
  'bluesky.posts': { channel: 'bluesky', label: 'bluesky' },
  'mastodon.posts': { channel: 'mastodon', label: 'mastodon' },
  'zhihu.articles': { channel: 'zhihu', label: 'zhihu' },
  'sspai.articles': { channel: 'sspai', label: 'sspai' },
  'v2ex.articles': { channel: 'v2ex', label: 'v2ex' },
  'juejin.articles': { channel: 'juejin', label: 'juejin' },
  'appinn.articles': { channel: 'appinn', label: 'appinn' },
  'jike.posts': { channel: 'jike', label: 'jike' },
  'douyin.films': { channel: 'douyin', label: 'douyin' },
  'wechat-channels.films': { channel: 'wechat-channels', label: 'channels' },
}

function statusTone(status: string): 'draft' | 'review' | 'published' {
  if (status === 'review') return 'review'
  if (status === 'published') return 'published'
  return 'draft'
}

export function statusBadgeClass(status: string): string {
  return `status-badge status-badge-${statusTone(status)}`
}

export function statusPickerClass(status: string): string {
  return `status-picker-${statusTone(status)}`
}

export function collectionChannel(collection: string): ChannelKey | null {
  return COLLECTIONS[collection]?.channel ?? null
}

/** 命令面板只在打开的稿件上挂复制、标为审校和开合预览。 */
export function isPiecePath(pathname: string): boolean {
  return [
    /^\/wechat\/articles\/[^/]+/,
    /^\/xiaohongshu\/notes\/[^/]+/,
    /^\/wechat-pic\/notes\/[^/]+/,
    /^\/x\/posts\/[^/]+/,
    /^\/weibo\/posts\/[^/]+/,
    /^\/threads\/posts\/[^/]+/,
    /^\/bluesky\/posts\/[^/]+/,
    /^\/mastodon\/posts\/[^/]+/,
    /^\/zhihu\/articles\/[^/]+/,
    /^\/sspai\/articles\/[^/]+/,
    /^\/v2ex\/articles\/[^/]+/,
    /^\/juejin\/articles\/[^/]+/,
    /^\/appinn\/articles\/[^/]+/,
    /^\/jike\/posts\/[^/]+/,
    /^\/douyin\/films\/[^/]+/,
    /^\/wechat-channels\/films\/[^/]+/,
  ].some((pattern) => pattern.test(pathname))
}

export function pathChannel(pathname: string): ChannelKey | null {
  if (pathname === '/') return 'desk'
  if (pathname.startsWith('/wechat-pic')) return 'wechat-pic'
  if (pathname.startsWith('/wechat-channels')) return 'wechat-channels'
  if (pathname.startsWith('/wechat')) return 'wechat'
  if (pathname.startsWith('/xiaohongshu')) return 'xiaohongshu'
  if (pathname === '/x' || pathname.startsWith('/x/')) return 'x'
  if (pathname.startsWith('/weibo')) return 'weibo'
  if (pathname.startsWith('/threads')) return 'threads'
  if (pathname.startsWith('/bluesky')) return 'bluesky'
  if (pathname.startsWith('/mastodon')) return 'mastodon'
  if (pathname.startsWith('/zhihu')) return 'zhihu'
  if (pathname.startsWith('/sspai')) return 'sspai'
  if (pathname.startsWith('/v2ex')) return 'v2ex'
  if (pathname.startsWith('/juejin')) return 'juejin'
  if (pathname.startsWith('/appinn')) return 'appinn'
  if (pathname.startsWith('/jike')) return 'jike'
  if (pathname.startsWith('/douyin')) return 'douyin'
  if (pathname === '/mcp') return 'desk'
  return null
}

/** 发出去主要在手机里看的渠道。其余有公开网址的渠道用浏览器窗口。 */
const PHONE_PREVIEW = new Set<ChannelKey>([
  'wechat',
  'xiaohongshu',
  'wechat-pic',
  'x',
  'weibo',
  'threads',
  'bluesky',
  'mastodon',
  'jike',
  'zhihu',
  'douyin',
  'wechat-channels',
])

const PREVIEW_HOST: Partial<Record<ChannelKey, string>> = {
  x: 'x.com',
  weibo: 'weibo.com',
  threads: 'threads.com',
  bluesky: 'bsky.app',
  zhihu: 'zhihu.com',
  sspai: 'sspai.com',
  v2ex: 'v2ex.com',
  juejin: 'juejin.cn',
  appinn: 'appinn.com',
}

export function previewChrome(channel: ChannelKey | null): 'phone' | 'browser' | null {
  if (!channel || channel === 'desk') return null
  if (PHONE_PREVIEW.has(channel)) return 'phone'
  return PREVIEW_HOST[channel] ? 'browser' : null
}

export function previewHost(channel: ChannelKey | null): string {
  if (!channel) return ''
  return PREVIEW_HOST[channel] ?? ''
}

export function outletLabel(outlet: ShipOutlet, locale: StudioLocale = getLocale()): string {
  if (outlet === 'wechat-channels') return copyOf(locale).channel.channels
  return copyOf(locale).channel[outlet]
}

export function displayQueueStage(stage: string, locale: StudioLocale = getLocale()): string {
  return statusLabel(stage, locale)
}

export function collectionLabel(collection: string, locale: StudioLocale = getLocale()): string {
  const key = COLLECTIONS[collection]?.label
  return key ? copyOf(locale).channel[key] : collection
}

const KIND_KEY = new Map<string, string>([
  ...Object.entries(LAYOUT_LABEL).map(([key, label]) => [label, `layout.${key}`] as const),
  ...Object.entries(ROLE_LABEL).map(([key, label]) => [label, `role.${key}`] as const),
])

const BRICK_COPY = {
  [BRICK_LABEL.black]: 'brickBlack',
  [BRICK_LABEL.yellow]: 'brickYellow',
  [BRICK_LABEL.gray]: 'brickGray',
} as const

export function displayKind(kind: string, locale: StudioLocale = getLocale()): string {
  const step = /^步骤 (\d+)$/.exec(kind)
  if (step?.[1]) return copyOf(locale).stepN(step[1])
  const brick = BRICK_COPY[kind as keyof typeof BRICK_COPY]
  if (brick) return copyOf(locale).blockUi[brick]
  const key = KIND_KEY.get(kind)
  if (!key) return kind
  const [group, name] = key.split('.')
  const copy = copyOf(locale)
  if (group === 'layout' && name && name in copy.layout) return copy.layout[name as keyof typeof copy.layout]
  if (group === 'role' && name && name in copy.role) return copy.role[name as keyof typeof copy.role]
  return kind
}

export function outboxFile(line: OutboxLine, id: string): string {
  if (isImageLine(line)) return `${line}/notes/${id}.json`
  if (line === 'zhihu') return `zhihu/articles/${id}.json`
  if (line === 'sspai') return `sspai/articles/${id}.json`
  if (line === 'v2ex') return `v2ex/articles/${id}.json`
  if (line === 'juejin') return `juejin/articles/${id}.json`
  if (line === 'appinn') return `appinn/articles/${id}.json`
  if (line === 'jike') return `jike/posts/${id}.json`
  return `${line}/posts/${id}.json`
}

export function filmFile(line: VideoLine, id: string): string {
  return `${line}/films/${id}.json`
}


/** 发布日和最近修改时间都写成日历日。只有日期时留下前十位；带时间时按本机时区取那一天。 */
export function calendarDay(day: string | null | undefined): string {
  const t = day?.trim() ?? ''
  if (!t.includes('T')) return t.slice(0, 10)
  const date = new Date(t)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const dayOfMonth = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${dayOfMonth}`
}

function clip(s: string, n = 16): string {
  const t = s.replace(/\s+/g, ' ').trim()
  const chars = [...t]
  return chars.length <= n ? t : `${chars.slice(0, n).join('')}…`
}

function savedDetail(blocks: Block[], anchor: string, locale: StudioLocale): string {
  const copy = copyOf(locale)
  if (!anchor || anchor.startsWith('head.')) return copy.body
  const hit = fieldHits(blocks).find((item) => item.anchor === anchor)
  if (!hit) return copy.body
  const snippet = clip(hit.text)
  const kind = displayKind(hit.kind, locale)
  return snippet ? copy.savedSnippet(kind, snippet) : kind
}

export function describeSaved(blocks: Block[], anchor: string, locale: StudioLocale = getLocale()): string {
  return savedDetail(blocks, anchor, locale)
}

export type SavePhase = 'saving' | 'saved'

export function savePhase(saving: boolean): SavePhase {
  return saving ? 'saving' : 'saved'
}

export function savePhaseClass(phase: SavePhase): string {
  return `ship-save-status is-${phase}`
}

export function savePhaseText(phase: SavePhase, locale: StudioLocale = getLocale()): string {
  const save = copyOf(locale).save
  return phase === 'saving' ? save.saving : save.saved
}

export function saveStatusTitle(phase: SavePhase, file: string, locale: StudioLocale = getLocale()): string {
  return `${savePhaseText(phase, locale)} · ${file}`
}

export function saveToastText(note: { text: string; error: boolean }, locale: StudioLocale = getLocale()): string {
  const save = copyOf(locale).save
  if (note.error) return note.text && note.text !== save.failed ? `${save.failed} · ${note.text}` : save.failed
  return note.text ? `${save.saved} · ${note.text}` : ''
}

import { isImageLine, isVideoLine } from '../../../src/core/kindBase.ts'
import { LINES_BY_MANUSCRIPT, MANUSCRIPT_KINDS } from '../../../src/core/manuscript.ts'
import type { StudioLine } from '../../../src/core/ship.ts'
import type { StudioCopy } from './copy/index.ts'
import { copyZh } from './copy/zh.ts'

export const CHANNEL_KIT_MODULE_ORDER = ['positioning', 'templates', 'standards'] as const
export type ChannelKitModuleKind = (typeof CHANNEL_KIT_MODULE_ORDER)[number]

export const KIT_QUERY = {
  positioning: 'account',
  templates: 'templates',
  standards: 'standards',
} as const satisfies Record<ChannelKitModuleKind, string>

type ChannelKitModule = {
  kind: ChannelKitModuleKind
  label: string
  purpose: string
  /** 已有全文页时指向该页。没有全文页的项仍留在目录里。 */
  href: string | null
}

export type ChannelKitSpec = {
  line: StudioLine
  workLabel: string
  workPath: string
  modules: readonly ChannelKitModule[]
}

const WORK_PATH = {
  wechat: '/wechat',
  x: '/x/posts',
  weibo: '/weibo/posts',
  threads: '/threads/posts',
  bluesky: '/bluesky/posts',
  mastodon: '/mastodon/posts',
  zhihu: '/zhihu/articles',
  sspai: '/sspai/articles',
  v2ex: '/v2ex/articles',
  juejin: '/juejin/articles',
  appinn: '/appinn/articles',
  jike: '/jike/posts',
  xiaohongshu: '/xiaohongshu/notes',
  'wechat-pic': '/wechat-pic/notes',
  douyin: '/douyin/films',
  'wechat-channels': '/wechat-channels/films',
} as const satisfies Record<StudioLine, string>

const MODULE_PATH = {
  positioning: 'account',
  standards: 'standards',
} as const

function studioLines(): StudioLine[] {
  return MANUSCRIPT_KINDS.flatMap((kind) => [...LINES_BY_MANUSCRIPT[kind]])
}

function hasAccountPage(line: StudioLine): boolean {
  return line === 'wechat' || line === 'x' || isImageLine(line) || isVideoLine(line)
}

/** 全文页沿用已经挂上的路由。目录项不靠这里决定显不显示。 */
export function channelKitHref(line: StudioLine, kind: ChannelKitModuleKind): string | null {
  if (kind === 'positioning' && hasAccountPage(line)) return `/${line}/${MODULE_PATH.positioning}`
  if (kind === 'standards') return `/${line}/${MODULE_PATH.standards}`
  return null
}

export function channelKitSpec(line: StudioLine, copy: StudioCopy): ChannelKitSpec {
  const kit = copy.channelKit
  return {
    line,
    workLabel: kit.work[line],
    workPath: WORK_PATH[line],
    modules: CHANNEL_KIT_MODULE_ORDER.map((kind) => ({
      kind,
      label: kit.module[kind],
      purpose: kit.purpose[kind],
      href: channelKitHref(line, kind),
    })),
  }
}

function channelKitCatalog(copy: StudioCopy): Record<StudioLine, ChannelKitSpec> {
  return Object.fromEntries(studioLines().map((line) => [line, channelKitSpec(line, copy)])) as Record<
    StudioLine,
    ChannelKitSpec
  >
}

/** 中文配置。界面按当前语言另取文案，模块与路由以这里为准。 */
export const CHANNEL_KIT = channelKitCatalog(copyZh)

function kitSurface(line: StudioLine): string {
  return line === 'wechat' ? '/wechat' : `/${line}`
}

export function parseKitQuery(raw: string | null): { open: boolean; kind: ChannelKitModuleKind | null } {
  if (!raw) return { open: false, kind: null }
  const entry = (Object.entries(KIT_QUERY) as [ChannelKitModuleKind, string][]).find(([, value]) => value === raw)
  return { open: true, kind: entry?.[0] ?? null }
}

export function withKitParam(current: URLSearchParams, kit: string | null): URLSearchParams {
  const next = new URLSearchParams(current)
  if (kit == null) next.delete('kit')
  else next.set('kit', kit)
  return next
}

export function channelKitPalette(copy: StudioCopy): { value: string; label: string; hint: string; to: string }[] {
  const items: { value: string; label: string; hint: string; to: string }[] = []
  for (const line of studioLines()) {
    const spec = channelKitSpec(line, copy)
    const hint = copy.rail[line]
    const surface = kitSurface(line)
    items.push({
      value: `${line}-channel-kit`,
      label: copy.channelKit.paletteKit(hint),
      hint,
      to: `${surface}?kit=1`,
    })
    for (const mod of spec.modules) {
      items.push({
        value: `${line}-channel-kit-${mod.kind}`,
        label: copy.channelKit.paletteModule(hint, mod.label),
        hint,
        to: `${surface}?kit=${KIT_QUERY[mod.kind]}`,
      })
    }
  }
  return items
}

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parseBlock, type Block } from './blocks.ts'
import { channelItemsDir } from '../paths.ts'

import { parseTopics } from './xhsTopics.ts'
import { readItemMetaFile, revisionOfContent } from './itemStore.ts'
import { sortStudioList, type Stage } from './status.ts'
import { isImageLine } from './kindBase.ts'
import { isBlockLine, LINE_OUTLETS, parseShip, type BlockLine, type Ship, type ShipOutlet } from './ship.ts'
import { hasPublishField } from './platformContent.ts'
import { alignImageNotes, parsePostSegments, postSegmentBody, postSegmentImages, postSegmentTopics, type PostSegment } from './postSegments.ts'

import { isImageAssetFileName } from './mediaAssets.ts'
import type { OutboxLine, PlainLine } from './outboxRoutes.ts'

export * from './outboxLimits.ts'
export * from './outboxRoutes.ts'

export const OUTBOX_CONTENT_TYPE = {
  xiaohongshu: 'note',
  'wechat-pic': 'note',
  x: 'post',
  weibo: 'post',
  threads: 'post',
  bluesky: 'post',
  mastodon: 'post',
  zhihu: 'answer',
  sspai: 'article',
  v2ex: 'article',
  juejin: 'article',
  appinn: 'article',
  jike: 'post',
} as const satisfies Record<OutboxLine, 'note' | 'post' | 'answer' | 'article'>

export function isBlockItem(item: OutboxItem): item is BlockOutboxItem {
  return isBlockLine(item.line)
}
export const NOTE_KINDS = ['use', 'make'] as const
export type NoteKind = (typeof NOTE_KINDS)[number]

/** 图文和动态使用平台原生文本。即刻同一条可再发朋友圈和技术群，发布记录只记即刻这一行。 */
export type PlainOutboxItem = {
  line: PlainLine
  id: string
  title: string
  stage: Stage
  contentType: string
  revision: string
  publishedRevision: string | null
  body: string
  segments: PostSegment[]
  ship: Ship
  publishedAt: string | null
  /** 采纳后还没改过的模型句子。 */
  generated: string[]
  kind: NoteKind | null
  work: string
  sourceArticle: string | null
  images: string[]
  /** 与 images 一一对应的生图说明；旧数据缺省时按空补齐。 */
  imageNotes: string[]
  topics: string[]
  node: string
  category: string
  tags: string[]
  summary: string
  coverFile: string
  coverNote: string
  declaration: string
  websiteUrl: string
  price: string
  sourcePath: string
}

/** 长文产线的正文与公众号同一套 Block[] 结构。粘贴用的 HTML 或 Markdown 只在复制时现算。 */
export type BlockOutboxItem = {
  line: BlockLine
  id: string
  title: string
  stage: Stage
  contentType: string
  revision: string
  publishedRevision: string | null
  blocks: Block[]
  ship: Ship
  publishedAt: string | null
  /** 采纳后还没改过的模型句子。 */
  generated: string[]
  node: string
  category: string
  tags: string[]
  summary: string
  coverFile: string
  coverNote: string
  declaration: string
  websiteUrl: string
  price: string
  sourcePath: string
}

export type OutboxItem = PlainOutboxItem | BlockOutboxItem

function asRecord(value: unknown, sourcePath: string): Record<string, unknown> {
  if (typeof value !== 'object' || value == null || Array.isArray(value)) {
    throw new Error(`${sourcePath} 须是对象`)
  }
  return value as Record<string, unknown>
}

function parseImages(value: unknown, sourcePath: string): string[] {
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error(`${sourcePath} images 须是数组`)
  return value.map((item, i) => {
    const name = String(item ?? '')
    if (typeof item !== 'string' || !isImageAssetFileName(item)) throw new Error(`${sourcePath} images[${i}] 不合法`)
    return name
  })
}

/** 把生图说明对齐到图片张数：缺的补空，多出的忽略。 */
function parseImageNotes(value: unknown, sourcePath: string, count: number): string[] {
  if (value == null) return alignImageNotes([], count)
  if (!Array.isArray(value) || value.some((note) => typeof note !== 'string')) {
    throw new Error(`${sourcePath} imageNotes 须是字符串数组`)
  }
  return alignImageNotes(value, count)
}

function parseTags(value: unknown, sourcePath: string): string[] {
  if (value == null) return []
  if (!Array.isArray(value) || value.some((tag) => typeof tag !== 'string')) {
    throw new Error(`${sourcePath} tags 须是字符串数组`)
  }
  return value.map((tag) => tag.trim()).filter(Boolean)
}

function publishMeta(d: Record<string, unknown>, sourcePath: string) {
  return {
    node: String(d.node ?? ''),
    category: String(d.category ?? ''),
    tags: parseTags(d.tags, sourcePath),
    summary: String(d.summary ?? ''),
    coverFile: String(d.coverFile ?? ''),
    coverNote: String(d.coverNote ?? ''),
    declaration: String(d.declaration ?? 'none'),
    websiteUrl: String(d.websiteUrl ?? ''),
    price: String(d.price ?? ''),
  }
}

export function parseOutbox(raw: string, sourcePath: string, line: BlockLine): BlockOutboxItem
export function parseOutbox(raw: string, sourcePath: string, line: PlainLine): PlainOutboxItem
export function parseOutbox(raw: string, sourcePath: string, line: OutboxLine): OutboxItem
export function parseOutbox(raw: string, sourcePath: string, line: OutboxLine): OutboxItem
export function parseOutbox(raw: string, sourcePath: string, line: OutboxLine, expectedId: string): OutboxItem
export function parseOutbox(raw: string, sourcePath: string, line: OutboxLine, expectedId?: string): OutboxItem {
  const d = asRecord(JSON.parse(raw) as unknown, sourcePath)
  const id = String(d.id ?? '')
  const title = String(d.title ?? '')
  if (!id || !title) throw new Error(`${sourcePath} 缺 id 或 title`)
  if (expectedId && id !== expectedId) throw new Error(`${sourcePath} 的目录名与 JSON id 不一致`)
  const stored = readItemMetaFile(path.join(path.dirname(sourcePath), 'item.json'))
  const meta = stored
    ? { ...stored, revision: revisionOfContent(raw) }
    : {
        stage: 'draft' as const,
        contentType: OUTBOX_CONTENT_TYPE[line],
        revision: '',
        publishedRevision: null,
        publishedAt: null,
      }
  const generated = stored?.generated ?? []
  const ship: Partial<Ship> = parseShip(d.ship, LINE_OUTLETS[line] as readonly ShipOutlet[], sourcePath)
  if (isBlockLine(line)) {
    if (!Array.isArray(d.blocks)) throw new Error(`${sourcePath} blocks 须是数组`)
    return {
      line,
      id,
      title,
      stage: meta.stage,
      contentType: meta.contentType,
      revision: meta.revision,
      publishedRevision: meta.publishedRevision,
      blocks: d.blocks.map((b, i) => parseBlock(b, `${sourcePath} blocks[${i}]`)),
      ship,
      publishedAt: meta.publishedAt,
      generated,
      ...publishMeta(d, sourcePath),
      sourcePath,
    }
  }
  let kind: NoteKind | null = null
  if (isImageLine(line)) {
    const rawKind = String(d.kind ?? '')
    if (rawKind !== 'use' && rawKind !== 'make') throw new Error(`${sourcePath} kind 不合法`)
    kind = rawKind
  }
  const segments = line === 'jike' ? parsePostSegments(d.segments, sourcePath) : []
  const images = line === 'jike' ? postSegmentImages(segments) : hasPublishField(line, 'images') ? parseImages(d.images, sourcePath) : []
  return {
    line,
    id,
    title,
    stage: meta.stage,
    contentType: meta.contentType,
    revision: meta.revision,
    publishedRevision: meta.publishedRevision,
    body: line === 'jike' ? postSegmentBody(segments) : String(d.body ?? ''),
    segments,
    ship,
    publishedAt: meta.publishedAt,
    generated,
    kind,
    work: String(d.work ?? ''),
    sourceArticle: d.sourceArticle == null || String(d.sourceArticle).trim() === '' ? null : String(d.sourceArticle),
    images,
    imageNotes: line === 'jike' || !hasPublishField(line, 'images') ? [] : parseImageNotes(d.imageNotes, sourcePath, images.length),
    topics: line === 'jike' ? postSegmentTopics(segments) : hasPublishField(line, 'topics') ? parseTopics(d.topics, sourcePath) : [],
    ...publishMeta(d, sourcePath),
    sourcePath,
  }
}

export function outboxDirectory(line: OutboxLine): string {
  return channelItemsDir(line)
}

/** 单稿操作只读取目标目录，不被同渠道其他坏稿阻断。 */
export function readOutboxItem(line: OutboxLine, id: string): OutboxItem | null {
  if (!/^[\w.-]+$/.test(id) || id === '.' || id === '..') return null
  const file = path.join(outboxDirectory(line), id, 'content.json')
  if (!existsSync(file)) return null
  return parseOutbox(readFileSync(file, 'utf8'), file, line, id)
}

export type OutboxLoadResult = { items: OutboxItem[]; readErrors: string[] }

export function readOutbox(dir: string, line: OutboxLine): OutboxLoadResult {
  if (!existsSync(dir)) return { items: [], readErrors: [] }
  const items: OutboxItem[] = []
  const readErrors: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true }).filter((row) => row.isDirectory())) {
    const file = path.join(dir, entry.name, 'content.json')
    if (!existsSync(file) || !existsSync(path.join(dir, entry.name, 'item.json'))) continue
    try {
      items.push(parseOutbox(readFileSync(file, 'utf8'), file, line, entry.name))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      const reason = error instanceof Error ? `：${error.message}` : ''
      readErrors.push(`${line}/${entry.name} 的稿件无法读取：${file}${reason}`)
    }
  }
  return { items: sortStudioList(items), readErrors }
}

export function loadOutbox(dir: string, line: BlockLine): BlockOutboxItem[]
export function loadOutbox(dir: string, line: PlainLine): PlainOutboxItem[]
export function loadOutbox(dir: string, line: OutboxLine): OutboxItem[]
export function loadOutbox(dir: string, line: OutboxLine): OutboxItem[] {
  const { items, readErrors } = readOutbox(dir, line)
  if (readErrors.length) throw new Error(readErrors.join('\n'))
  return items
}

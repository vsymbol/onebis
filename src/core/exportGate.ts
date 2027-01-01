import { blocksText, type Block } from './blocks.ts'
import type { StudioLocale } from '../locale.ts'
import { apiText } from '../locale/apiCopy.ts'
import { isCoverAssetFileName } from './assetNames.ts'
import { isExportableStage, type Stage } from './status.ts'
import { publishContent, type PublishChannel, type PublishContentItem } from './publishSpec.ts'
import { hasPublishField } from './platformContent.ts'

export type ReadinessChannel = PublishChannel
export type ReadinessItemId = PublishContentItem | 'figures'

/** 配图栏只在公众号正文里有配图时出现，不按文件数拆开。 */
function slotsFor(channel: string): readonly ReadinessItemId[] | undefined {
  const content = publishContent(channel)
  if (!content) return undefined
  return channel === 'wechat' ? [...content, 'figures'] : [...content]
}

export type ReadinessItem = {
  id: ReadinessItemId
  done: boolean
  /** 这一栏没齐时，缺的文件名或图题。空字符串表示有配图但没有文件名。 */
  missing?: string[]
}

export type ReadinessNotice = { code: 'invalid-json' }

export type Readiness = {
  ok: boolean
  exportReady: boolean
  items: ReadinessItem[]
  notice?: ReadinessNotice
}

function filled(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== ''
}

/** 正文不能只有空块或分割线；平台发布要求正文里真有文字。 */
function hasBlocks(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) return false
  try {
    return blocksText(value as Block[]).trim() !== ''
  } catch {
    return false
  }
}

function videoReady(value: unknown, fileExists: (name: string) => boolean): boolean {
  if (typeof value !== 'string' || !value.trim()) return false
  return fileExists(value.trim())
}

function coverItem(cover: unknown, fileExists: (name: string) => boolean): ReadinessItem {
  if (!cover || typeof cover !== 'object' || Array.isArray(cover)) return { id: 'cover', done: false }
  const art = (cover as { art?: unknown }).art
  if (typeof art !== 'string' || !isCoverAssetFileName(art)) return { id: 'cover', done: false }
  if (!fileExists(art)) return { id: 'cover', done: false, missing: [art] }
  return { id: 'cover', done: true }
}

function figureRows(blocks: unknown): { file: string }[] {
  if (!Array.isArray(blocks)) return []
  const rows: { file: string }[] = []
  for (const block of blocks) {
    if (!block || typeof block !== 'object' || Array.isArray(block)) continue
    const row = block as { type?: unknown; file?: unknown }
    if (row.type !== 'figure') continue
    rows.push({ file: typeof row.file === 'string' ? row.file.trim() : '' })
  }
  return rows
}

function imageNames(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => (typeof item === 'string' ? item.trim() : ''))
}

function slotItem(
  id: ReadinessItemId,
  content: Record<string, unknown>,
  fileExists: (name: string) => boolean,
): ReadinessItem | null {
  if (id === 'title') return { id, done: filled(content.title) }
  if (id === 'body') {
    if (content.segments !== undefined) {
      return { id, done: Array.isArray(content.segments) && content.segments.some((segment) => {
        return Boolean(segment && typeof segment === 'object' && (segment as { type?: unknown }).type === 'text' && filled((segment as { text?: unknown }).text))
      }) }
    }
    return { id, done: filled(content.body) }
  }
  if (id === 'blocks') return { id, done: hasBlocks(content.blocks) }
  if (id === 'video') return { id, done: videoReady(content.video, fileExists) }
  if (id === 'cover') return coverItem(content.cover, fileExists)
  if (id === 'figures') {
    const figures = figureRows(content.blocks)
    if (figures.length === 0) return null
    const missing = figures.flatMap((figure) => (figure.file && fileExists(figure.file) ? [] : [figure.file]))
    return missing.length === 0 ? { id, done: true } : { id, done: false, missing }
  }
  const names = imageNames(content.images)
  if (names.length === 0) return { id: 'images', done: false }
  const missing = names.filter((name) => !name || !fileExists(name))
  return missing.length === 0 ? { id: 'images', done: true } : { id: 'images', done: false, missing }
}

/** 只看这篇能不能正式导出：栏目是否齐、素材是否落盘、阶段是否允许。不看文风、禁用词或事实。 */
export function readinessFor(input: {
  channel: string
  stage: Stage
  parsed: boolean
  content: Record<string, unknown>
  fileExists?: (name: string) => boolean
}): Readiness {
  if (!input.parsed) return { ok: false, exportReady: false, items: [], notice: { code: 'invalid-json' } }
  const order = slotsFor(input.channel)
  if (!order) return { ok: false, exportReady: false, items: [] }
  const fileExists = input.fileExists ?? (() => false)
  const items = order.flatMap((id) => {
    const item = slotItem(id, input.content, fileExists)
    return item ? [item] : []
  })
  // 动态配图不是必填项，但已经列出的文件必须存在，不能随正文导出失效素材。
  if (!order.includes('images') && hasPublishField(input.channel, 'images') && imageNames(input.content.images).length > 0) {
    const images = slotItem('images', input.content, fileExists)
    if (images) items.push(images)
  }
  const exportReady = isExportableStage(input.stage) && items.every((item) => item.done)
  return { ok: exportReady, exportReady, items }
}

export type ExportHold = 'incomplete' | 'unreadable'

/** 缺项说明只看 readiness。不点名某一栏，也不按平台另写一句。 */
export function exportHold(readiness: Readiness | null | undefined): ExportHold | null {
  if (!readiness || readiness.exportReady) return null
  if (readiness.notice) return 'unreadable'
  if (readiness.items.some((item) => !item.done)) return 'incomplete'
  return null
}

/** 还不能导出时的说明。顶栏悬停用界面文案，接口和复制失败用这一句。 */
export function exportBlockMessage(readiness: Readiness, locale: StudioLocale): string {
  return apiText(locale, exportHold(readiness) === 'unreadable' ? 'contentUnreadable' : 'exportBlocked')
}

export function blockedExport(readiness: Readiness): string {
  return exportBlockMessage(readiness, 'zh')
}

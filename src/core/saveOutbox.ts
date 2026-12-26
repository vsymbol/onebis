/**
 * 出箱稿的创建和保存。页面和 MCP 都走这里。
 * 保存只改正文，不改阶段，也不做内容质量检查。
 */
import { existsSync, rmSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { imageLimits, isImageLine } from './kindBase.ts'
import { apiText, type ApiMessageKey } from '../locale/apiCopy.ts'
import type { StudioLocale } from '../locale.ts'
import { matchesRevision, readItemMeta, reserveNextItemDir, saveItemContent, writeItemMeta, writeItemStage } from './itemStore.ts'
import { writeAllowedJson } from './save.ts'
import { isBlockLine, type FileMetaPatch } from './ship.ts'
import { isStage } from './status.ts'
import { nowDay } from './topic.ts'
import { alignImageNotes } from './postSegments.ts'
import {
  OUTBOX_CONTENT_TYPE,
  parseOutbox,
  readOutboxItem,
  type OutboxItem,
  type OutboxLine,
} from './outbox.ts'
import { parseTopics } from './xhsTopics.ts'
import { DECLARATION_OPTIONS, hasPublishField, platformContent, type PublishField } from './platformContent.ts'
import { isCoverAssetFileName, isImageAssetFileName } from './mediaAssets.ts'
import { parsePostSegments } from './postSegments.ts'

export type OutboxPatch = {
  title?: unknown
  body?: unknown
  segments?: unknown
  blocks?: unknown
  blockEdit?: unknown
  kind?: unknown
  work?: unknown
  sourceArticle?: unknown
  topics?: unknown
  images?: unknown
  imageNotes?: unknown
  node?: unknown
  category?: unknown
  tags?: unknown
  summary?: unknown
  coverFile?: unknown
  coverNote?: unknown
  declaration?: unknown
  websiteUrl?: unknown
  price?: unknown
  generatedText?: unknown
} & FileMetaPatch

const META_FIELDS = ['node', 'category', 'tags', 'summary', 'coverFile', 'declaration', 'websiteUrl', 'price'] as const satisfies readonly PublishField[]
const STRING_META_FIELDS = ['node', 'category', 'summary', 'coverFile', 'declaration', 'websiteUrl', 'price'] as const
const META_LABEL: Record<string, string> = {
  node: '节点',
  category: '分类',
  summary: '摘要',
  declaration: '利益声明',
  websiteUrl: '官网或商店链接',
  price: '价格说明',
}

export type OutboxWriteResult =
  | { ok: true; item: OutboxItem }
  | { ok: false; status: number; error: string; revision?: string }

function fail(status: number, key: ApiMessageKey, locale: StudioLocale, revision?: string): OutboxWriteResult {
  return { ok: false, status, error: apiText(locale, key), ...(revision ? { revision } : {}) }
}

function findItem(line: OutboxLine, id: string): OutboxItem | null {
  return readOutboxItem(line, id)
}

export function saveOutboxItem(
  line: OutboxLine,
  id: string,
  patch: OutboxPatch,
  expectedRevision: string | undefined,
  locale: StudioLocale = 'zh',
): OutboxWriteResult {
  const item = findItem(line, id)
  if (!item) return { ok: false, status: 404, error: 'Not Found' }
  const blocks = isBlockLine(line)
  const saved = saveItemContent({
    channel: line,
    id,
    sourcePath: item.sourcePath,
    patch,
    expectedRevision,
    contentKind: isImageLine(line) ? 'image' : 'text',
    locale,
    mutate(file) {
      if (blocks) {
        if (patch.body != null) return apiText(locale, 'blocksNotBody')
        if (
          patch.kind != null ||
          patch.work != null ||
          patch.sourceArticle != null ||
          patch.topics != null ||
          patch.images != null ||
          patch.imageNotes != null
        ) {
          return apiText(locale, 'fieldNotOnBlockLine')
        }
      }
      for (const field of META_FIELDS) {
        if (patch[field] !== undefined && !hasPublishField(line, field)) {
          return `${field} 不是${line}的发布字段`
        }
      }
      for (const field of STRING_META_FIELDS) {
        if (patch[field] !== undefined && typeof patch[field] !== 'string') {
          return `${META_LABEL[field]}须是字符串`
        }
      }
      if (patch.declaration !== undefined && !DECLARATION_OPTIONS.some((option) => option.value === patch.declaration)) {
        return 'declaration 必须是 none、direct-interest、provided-product 或 marketing'
      }
      if (patch.tags !== undefined) {
        if (!Array.isArray(patch.tags) || patch.tags.some((tag) => typeof tag !== 'string')) {
          return 'tags 须是字符串数组'
        }
      }
      if (patch.coverFile !== undefined) {
        if (typeof patch.coverFile !== 'string' || (patch.coverFile !== '' && !isCoverAssetFileName(patch.coverFile))) {
          return 'coverFile 须是当前稿件 assets 中的图片文件名'
        }
      }
      if (patch.coverNote !== undefined) {
        if (!hasPublishField(line, 'coverFile')) return `${line} 不使用封面备注`
        if (typeof patch.coverNote !== 'string') return 'coverNote 须是字符串'
      }
      if (patch.imageNotes != null) {
        if (line === 'jike') return '即刻只使用 segments 保存文字、图片和话题的顺序'
        if (!hasPublishField(line, 'images')) return `${line} 不使用配图说明`
        if (!Array.isArray(patch.imageNotes) || patch.imageNotes.some((note) => typeof note !== 'string')) {
          return 'imageNotes 须是字符串数组'
        }
      }
      if (patch.title != null) {
        if (typeof patch.title !== 'string' || patch.title.trim() === '') return apiText(locale, 'titleInvalid')
        file.title = patch.title.trim()
      }
      if (blocks) {
        if (patch.blockEdit != null) {
          if (typeof patch.blockEdit !== 'object' || patch.blockEdit == null) return apiText(locale, 'blockEditInvalid')
          const edit = patch.blockEdit as { index?: unknown; block?: unknown }
          if (typeof edit.index !== 'number' || !Number.isInteger(edit.index) || edit.index < 0 || edit.block == null) {
            return apiText(locale, 'blockEditParams')
          }
          const currentBlocks = Array.isArray(file.blocks) ? file.blocks : []
          if (edit.index >= currentBlocks.length) {
            return `blockEdit.index 超出范围 (${edit.index} >= ${currentBlocks.length})`
          }
          currentBlocks[edit.index] = edit.block
          file.blocks = currentBlocks
        } else if (patch.blocks != null) {
          if (!Array.isArray(patch.blocks)) return apiText(locale, 'blocksInvalid')
          file.blocks = patch.blocks
        }
      } else {
        if (line === 'jike') {
          if (patch.body !== undefined || patch.topics !== undefined || patch.images !== undefined) {
            return '即刻只使用 segments 保存文字、图片和话题的顺序'
          }
          if (patch.segments !== undefined) file.segments = parsePostSegments(patch.segments, item.sourcePath)
        }
        if (patch.body != null && line !== 'jike') {
          if (typeof patch.body !== 'string') return apiText(locale, 'bodyInvalid')
          file.body = patch.body
        }
        if (patch.kind != null) file.kind = patch.kind
        if (patch.work != null) {
          if (typeof patch.work !== 'string') return apiText(locale, 'workInvalid')
          file.work = patch.work
        }
        if (patch.sourceArticle != null) {
          if (typeof patch.sourceArticle !== 'string') return apiText(locale, 'sourceArticleInvalid')
          file.sourceArticle = patch.sourceArticle
        }
        if (patch.topics != null && line !== 'jike') {
          if (!hasPublishField(line, 'topics') || (isImageLine(line) && imageLimits(line).topicsMax === 0)) return apiText(locale, 'topicsWrongLine')
          file.topics = parseTopics(patch.topics, item.sourcePath)
        }
        if (patch.images != null && line !== 'jike') {
          if (!hasPublishField(line, 'images')) return `${line} 不使用独立图片字段`
          if (!Array.isArray(patch.images) || patch.images.some((name) => typeof name !== 'string' || !isImageAssetFileName(name))) {
            return 'images 须是当前稿件 assets 中的图片文件名'
          }
          file.images = patch.images
        }
        if (patch.imageNotes != null && line !== 'jike') file.imageNotes = patch.imageNotes
        if (patch.images != null || patch.imageNotes != null) {
          file.imageNotes = alignImageNotes(file.imageNotes, Array.isArray(file.images) ? file.images.length : 0)
        }
      }
      for (const field of META_FIELDS) {
        const value = patch[field]
        if (value === undefined) continue
        file[field] = field === 'tags' && Array.isArray(value) ? value.map((tag) => String(tag).trim()).filter(Boolean) : value
      }
      if (patch.coverNote !== undefined) file.coverNote = patch.coverNote
      return null
    },
    validate(file) {
      parseOutbox(JSON.stringify({ ...file, id }), item.sourcePath, line)
    },
  })
  if (!saved.ok) return saved
  const next = findItem(line, id)
  if (!next) return { ok: false, status: 404, error: 'Not Found' }
  return { ok: true, item: next }
}

export function blankOutbox(line: OutboxLine, id: string, title: string): Record<string, unknown> {
  const base = { id, title, ship: {} }
  const meta = Object.fromEntries(
    META_FIELDS.filter((field) => hasPublishField(line, field)).map((field) => [
      field,
      field === 'tags' ? [] : field === 'declaration' ? 'none' : '',
    ]),
  )
  const coverNote = hasPublishField(line, 'coverFile') ? '' : undefined
  if (isBlockLine(line)) return { ...base, ...meta, ...(coverNote != null ? { coverNote } : {}), blocks: [] }
  if (line === 'jike') return { ...base, segments: [{ type: 'text', text: '' }] }
  return {
    ...base,
    ...meta,
    ...(coverNote != null ? { coverNote } : {}),
    body: '',
    ...(isImageLine(line) ? { kind: 'use', work: '', sourceArticle: null, images: [], imageNotes: [], topics: [] } : { images: [], imageNotes: [] }),
    ...(platformContent(line)?.shape === 'post' ? { sourceArticle: null } : {}),
  }
}

/** 服务端分配 id，写成最小 JSON。失败时删掉刚写下的文件。 */
export function createOutboxItem(line: OutboxLine, title: string, locale: StudioLocale = 'zh'): OutboxWriteResult {
  if (title.trim() === '') return fail(400, 'titleInvalid', locale)
  const { id, dir: itemDir } = reserveNextItemDir(line)
  const file = path.join(itemDir, 'content.json')
  try {
    writeAllowedJson(file, blankOutbox(line, id, title.trim()))
    writeItemMeta(
      line,
      id,
      {
        title: title.trim(),
        contentKind: isImageLine(line) ? 'image' : 'text',
        contentType: OUTBOX_CONTENT_TYPE[line],
        stage: 'draft',
        publishedRevision: null,
        publishedAt: null,
        ship: {},
      },
      file,
    )
    const item = findItem(line, id)
    if (!item) {
      unlinkSync(file)
      return { ok: false, status: 500, error: '没有建成稿件' }
    }
    return { ok: true, item }
  } catch (err) {
    if (existsSync(file)) unlinkSync(file)
    return { ok: false, status: 400, error: err instanceof Error ? err.message : '没有建成稿件' }
  }
}

export function setOutboxStage(
  line: OutboxLine,
  id: string,
  stage: string,
  expectedRevision: string | undefined,
  locale: StudioLocale = 'zh',
): OutboxWriteResult {
  const item = findItem(line, id)
  if (!item) return { ok: false, status: 404, error: 'Not Found' }
  if (!isStage(stage)) return fail(400, 'stageInvalid', locale)
  const meta = readItemMeta(line, id)
  if (!meta) return { ok: false, status: 404, error: 'Not Found' }
  const verdict = matchesRevision(meta, expectedRevision)
  if (verdict === 'missing') return fail(400, 'revisionMissing', locale)
  if (verdict === 'conflict') return fail(409, 'revisionConflict', locale, meta.revision)
  const written = writeItemStage(line, id, stage, nowDay(new Date()))
  if (written === 'invalid_transition') return fail(409, 'invalidTransition', locale)
  const next = findItem(line, id)
  if (!next) return { ok: false, status: 404, error: 'Not Found' }
  return { ok: true, item: next }
}

export function removeOutboxFile(item: OutboxItem): void {
  const dir = path.dirname(item.sourcePath)
  if (path.basename(item.sourcePath) === 'content.json' && existsSync(dir)) {
    rmSync(dir, { recursive: true, force: true })
    return
  }
  if (existsSync(item.sourcePath)) unlinkSync(item.sourcePath)
}

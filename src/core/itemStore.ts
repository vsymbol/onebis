/**
 * 各渠道稿件目录：<channel>/items/<id>/item.json、content.json、notes/、review/、assets/。
 * 阶段只写在 item.json。content.json 是当前正文，不写 stage。
 */
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { nextNumericId } from './itemId.ts'
import path from 'node:path'
import { sentencePieces } from './sentences.ts'
import { CONTENT_ROOT } from '../paths.ts'
import { apiText } from '../locale/apiCopy.ts'
import type { StudioLocale } from '../locale.ts'
import { applyStageRecord, isStage, type Stage } from './status.ts'
import { writeAllowedJson } from './save.ts'
import { applyMeta } from './shipMeta.ts'
import type { FileMetaPatch, StudioLine } from './ship.ts'

export type ItemContentKind = 'text' | 'image' | 'video'

export type ItemMeta = {
  channel: string
  id: string
  title: string
  contentKind: ItemContentKind
  contentType: string
  stage: Stage
  revision: string
  publishedRevision: string | null
  publishedAt: string | null
  ship: unknown
  /** 采纳后还没改过的模型句子。缺省是空数组。 */
  generated: string[]
  updatedAt: string
}

function assertItemId(id: string): string {
  if (!/^[\w.-]+$/.test(id) || id === '.' || id === '..') throw new Error('稿件编号无效')
  return id
}

function itemsDir(channel: string): string {
  return path.join(CONTENT_ROOT, assertItemId(channel), 'items')
}

/** 下一条稿的编号避开条目目录和占用同名编号的散文件。 */
function directoryItemIds(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => !entry.name.includes('.prev'))
    .map((entry) => entry.name)
}

export function itemDir(channel: string, id: string): string {
  return path.join(itemsDir(channel), assertItemId(id))
}

export function contentFile(channel: string, id: string): string {
  return path.join(itemDir(channel, id), 'content.json')
}

/** 在渠道锁内分配一个尚不存在的稿件目录。 */
export function reserveNextItemDir(channel: StudioLine): { id: string; dir: string } {
  const root = itemsDir(channel)
  mkdirSync(root, { recursive: true })
  for (;;) {
    const id = nextNumericId(directoryItemIds(root))
    const dir = itemDir(channel, id)
    try {
      mkdirSync(dir)
      return { id, dir }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
}

function metaFile(channel: string, id: string): string {
  return path.join(itemDir(channel, id), 'item.json')
}

/** 删掉整篇稿件目录，含正文、素材、笔记和审校。调用方先确认这篇稿存在。 */
export function removeItemDirectory(channel: string, id: string): void {
  const root = path.resolve(itemsDir(channel))
  const dir = path.resolve(itemDir(channel, id))
  const rel = path.relative(root, dir)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('稿件编号无效')
  let current = CONTENT_ROOT
  for (const segment of [channel, 'items', id]) {
    current = path.join(current, segment)
    try {
      if (lstatSync(current).isSymbolicLink()) throw new Error('稿件目录不能使用符号链接')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
}

/** 修订号只覆盖正文与平台内容字段。ship 是发布记录，单独更新时不应产生正文差异。 */
function revisionPayload(raw: string): unknown {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return parsed
    const { ship: _ship, ...content } = parsed as Record<string, unknown>
    return content
  } catch {
    // 损坏的 JSON 仍需有可比较的指纹，读取详情时由导出检查报告格式错误。
    return raw
  }
}

export function revisionOfContent(raw: string): string {
  return createHash('sha256').update(JSON.stringify(revisionPayload(raw))).digest('hex').slice(0, 16)
}

export function contentRevision(abs: string): string {
  return revisionOfContent(readFileSync(abs, 'utf8'))
}

function asMeta(raw: unknown, file: string): ItemMeta {
  if (typeof raw !== 'object' || raw == null) throw new Error(`${file} 无法读取`)
  const row = raw as Record<string, unknown>
  const stage = String(row.stage ?? '')
  if (!isStage(stage)) throw new Error(`${file} 中的阶段字段无效`)
  return {
    channel: String(row.channel ?? ''),
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    contentKind: row.contentKind === 'image' || row.contentKind === 'video' ? row.contentKind : 'text',
    contentType: String(row.contentType ?? ''),
    stage,
    revision: String(row.revision ?? ''),
    publishedRevision: row.publishedRevision == null || row.publishedRevision === '' ? null : String(row.publishedRevision),
    publishedAt: row.publishedAt == null || row.publishedAt === '' ? null : String(row.publishedAt),
    ship: row.ship ?? {},
    generated: readGenerated(row.generated),
    updatedAt: String(row.updatedAt ?? ''),
  }
}

function readGenerated(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const sentences: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const sentence = item.trim()
    if (!sentence || seen.has(sentence)) continue
    seen.add(sentence)
    sentences.push(sentence)
  }
  return sentences
}

/** 把正文里的字符串拼起来，用来判断某句是否还在稿件中。 */
function textBlob(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map((item) => textBlob(item)).join('\n')
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .filter(([key]) => key !== 'ship')
      .map(([, item]) => textBlob(item))
      .join('\n')
  }
  return ''
}

function contentBlob(abs: string): string {
  try {
    return textBlob(JSON.parse(readFileSync(abs, 'utf8')) as unknown)
  } catch {
    return ''
  }
}

function writeMeta(meta: ItemMeta) {
  writeAllowedJson(metaFile(meta.channel, meta.id), meta)
}

export function readItemMetaFile(file: string): ItemMeta | null {
  if (!existsSync(file)) return null
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(file, 'utf8')) as unknown
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw new Error(`${file} 不是有效的稿件元数据 JSON`, { cause: error })
  }
  return asMeta(raw, file)
}

export function readItemMeta(channel: string, id: string): ItemMeta | null {
  const meta = readItemMetaFile(metaFile(channel, id))
  const source = contentFile(channel, id)
  return meta && existsSync(source) ? { ...meta, revision: contentRevision(source) } : meta
}

export function writeItemMeta(
  channel: string,
  id: string,
  fields: {
    title: string
    contentKind: ItemContentKind
    contentType: string
    stage: Stage
    publishedRevision: string | null
    publishedAt: string | null
    ship: unknown
    generated?: string[]
  },
  contentAbs: string,
): ItemMeta {
  const dir = itemDir(channel, id)
  mkdirSync(path.join(dir, 'assets'), { recursive: true })
  const existing = readItemMeta(channel, id)
  const meta: ItemMeta = {
    channel,
    id,
    title: fields.title,
    contentKind: fields.contentKind,
    contentType: fields.contentType,
    stage: fields.stage,
    revision: contentRevision(contentAbs),
    publishedRevision: fields.publishedRevision,
    publishedAt: fields.publishedAt,
    ship: fields.ship ?? {},
    generated: fields.generated ?? existing?.generated ?? [],
    updatedAt: new Date().toISOString(),
  }
  writeMeta(meta)
  return meta
}

/** 正文保存后更新标题、出口记录和 revision，不改阶段。 */
function touchItemMeta(
  channel: string,
  id: string,
  fields: { title: string; contentKind: ItemContentKind; ship: unknown },
  contentAbs: string,
): ItemMeta {
  const current = readItemMeta(channel, id)
  if (!current) throw new Error(`${channel}/${id} 缺少 item.json`)
  const blob = contentBlob(contentAbs)
  return writeItemMeta(
    channel,
    id,
    {
      title: fields.title,
      contentKind: fields.contentKind,
      contentType: current.contentType,
      stage: current.stage,
      publishedRevision: current.publishedRevision,
      publishedAt: current.publishedAt,
      ship: fields.ship,
      generated: current.generated.filter((sentence) => blob.includes(sentence)),
    },
    contentAbs,
  )
}

/** 把这次写入里新出现的句子并入生成标记，并丢掉正文里已经没有的句子。 */
function rememberGenerated(channel: string, id: string, incoming: string, before: string) {
  const current = readItemMeta(channel, id)
  if (!current) return
  const after = contentBlob(contentFile(channel, id))
  const fresh = sentencePieces(incoming).filter((sentence) => !before.includes(sentence) && after.includes(sentence))
  const seen = new Set(current.generated)
  const generated = current.generated.filter((sentence) => after.includes(sentence))
  for (const sentence of fresh) {
    if (seen.has(sentence)) continue
    seen.add(sentence)
    generated.push(sentence)
  }
  if (generated.length === current.generated.length && generated.every((sentence, index) => sentence === current.generated[index])) return
  writeMeta({ ...current, generated, updatedAt: new Date().toISOString() })
}

/** MCP 整篇成稿不再标记「未改的模型句子」，同时清掉旧版本遗留的虚线标记。 */
export function clearGenerated(channel: string, id: string) {
  const current = readItemMeta(channel, id)
  if (!current || current.generated.length === 0) return
  writeMeta({ ...current, generated: [], updatedAt: new Date().toISOString() })
}

export function writeItemStage(channel: string, id: string, to: Stage, today: string): ItemMeta | 'invalid_transition' {
  const current = readItemMeta(channel, id)
  if (!current) throw new Error(`${channel}/${id} 缺少 item.json`)
  const next = applyStageRecord({
    from: current.stage,
    to,
    revision: current.revision,
    publishedAt: current.publishedAt,
    publishedRevision: current.publishedRevision,
    today,
  })
  if ('error' in next) return 'invalid_transition'
  const meta: ItemMeta = {
    ...current,
    stage: next.stage,
    publishedAt: next.publishedAt,
    publishedRevision: next.publishedRevision,
    updatedAt: new Date().toISOString(),
  }
  writeAllowedJson(metaFile(channel, id), meta)
  return meta
}

/** 正文文件不保存阶段。保存时去掉这些键。 */
function omitStageFields(file: Record<string, unknown>): void {
  delete file.status
  delete file.pipelineStage
}

export function matchesRevision(meta: ItemMeta, expected: string | undefined): 'ok' | 'missing' | 'conflict' {
  if (expected == null || expected === '') return 'missing'
  return expected === meta.revision ? 'ok' : 'conflict'
}

export type ItemContentSaveResult =
  | { ok: true }
  | { ok: false; status: number; error: string; revision?: string }

/**
 * 所有渠道共用的一次正文写入：并发校验、字段修改、结构校验、落盘和元数据更新。
 * mutate 只改当前渠道声明的字段；validate 负责该内容类型的完整结构校验，不做通用深合并。
 */
export function saveItemContent({
  channel,
  id,
  sourcePath,
  patch,
  expectedRevision,
  contentKind,
  locale = 'zh',
  mutate,
  validate,
}: {
  channel: StudioLine
  id: string
  sourcePath: string
  patch: FileMetaPatch & { generatedText?: unknown }
  expectedRevision: string | undefined
  contentKind: ItemContentKind
  locale?: StudioLocale
  mutate: (file: Record<string, unknown>) => string | null
  validate: (file: Record<string, unknown>) => void
}): ItemContentSaveResult {
  const meta = readItemMeta(channel, id)
  if (!meta) return { ok: false, status: 404, error: 'Not Found' }
  const verdict = matchesRevision(meta, expectedRevision)
  if (verdict === 'missing') return { ok: false, status: 400, error: apiText(locale, 'revisionMissing') }
  if (verdict === 'conflict') {
    return { ok: false, status: 409, error: apiText(locale, 'revisionConflict'), revision: meta.revision }
  }

  const file = JSON.parse(readFileSync(sourcePath, 'utf8')) as Record<string, unknown>
  const before = textBlob(file)
  const accepted = typeof patch.generatedText === 'string' ? patch.generatedText : ''
  try {
    const mutationError = mutate(file)
    if (mutationError) return { ok: false, status: 400, error: mutationError }
    const metaError = applyMeta(file, patch, channel, sourcePath, locale)
    if (metaError) return { ok: false, status: 400, error: metaError }
    omitStageFields(file)
    validate(file)
  } catch (err) {
    return {
      ok: false,
      status: 400,
      error: err instanceof Error ? err.message : apiText(locale, 'pieceInvalid'),
    }
  }

  writeAllowedJson(sourcePath, file)
  touchItemMeta(
    channel,
    id,
    { title: String(file.title ?? ''), contentKind, ship: file.ship ?? {} },
    sourcePath,
  )
  if (accepted) rememberGenerated(channel, id, accepted, before)
  return { ok: true }
}

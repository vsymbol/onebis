/**
 * 公众号稿的列出、读取和保存。
 * 阶段在 item.json，正文在 content.json。保存不改阶段，也不做内容质量检查。
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { apiText, type ApiMessageKey } from '../locale/apiCopy.ts'
import type { StudioLocale } from '../locale.ts'
import { ARTICLES_DIR, articleAssetsDir, WECHAT_WORK } from '../paths.ts'
import { listArtifacts, type ArtifactInfo } from './artifacts.ts'
import { articleDigest, clipChars, loadArticle, parseArticle, type Article } from './article.ts'
import { FIXTURE_ARTICLE_JSON } from './fixtureArticle.ts'
import { articleFigures, renderBlocks, renderBlocksForPaste } from './blocks.ts'
import { assetReady, updatedAtOf } from '../channels/view.ts'
import { readinessFor, type Readiness } from './exportGate.ts'
import { readImagePixelSize } from './imageFile.ts'
import { DIGEST_MAX } from './digestLimit.ts'
import { matchesRevision, readItemMeta, saveItemContent, writeItemStage } from './itemStore.ts'
import { type FileMetaPatch } from './ship.ts'
import { isPublishedBehind, isStage } from './status.ts'
import { nowDay } from './topic.ts'

export type ArticleWriteResult =
  | { ok: true; data: ReturnType<typeof docPayload> }
  | { ok: false; status: number; error: string; revision?: string }

export type ArticlePatch = {
  title?: unknown
  digest?: unknown
  sourceUrl?: unknown
  cover?: unknown
  coverNote?: unknown
  figureCaption?: unknown
  blocks?: unknown
  blockEdit?: unknown
  /** 这次采纳的文本。只用来记录生成句子，不写入正文。 */
  generatedText?: unknown
} & FileMetaPatch

function reject(status: number, error: string, revision?: string): ArticleWriteResult {
  return { ok: false, status, error, ...(revision ? { revision } : {}) }
}

function rejectKey(status: number, key: ApiMessageKey, locale: StudioLocale): ArticleWriteResult {
  return reject(status, apiText(locale, key))
}

export function loadWechatArticle(id: string): Article | null {
  if (id === 'fixture') return bindFixture()
  if (!/^[\w.-]+$/.test(id)) return null
  const articleDir = path.join(ARTICLES_DIR, id)
  if (!existsSync(articleDir)) return null
  return loadArticle(articleDir, id)
}

function bindFixture(): Article | null {
  const content = parseArticle(FIXTURE_ARTICLE_JSON, 'fixture')
  return {
    ...content,
    stage: 'draft',
    contentType: 'article',
    revision: 'fixture',
    publishedRevision: null,
    publishedAt: null,
    generated: [],
  }
}

export function articleListItem(article: Article) {
  return {
    id: article.id,
    title: article.title,
    stage: article.stage,
    contentType: article.contentType,
    publishedAt: article.publishedAt,
    publishedBehind: isPublishedBehind(article.stage, article.revision, article.publishedRevision),
    ship: article.ship,
    revision: article.revision,
    updatedAt: updatedAtOf(article.sourcePath),
  }
}

function imageBox(articleId: string, file: string) {
  return readImagePixelSize(path.join(articleAssetsDir(articleId), file), file)
}

export function wechatReadiness(article: Article): Readiness {
  const assets = articleAssetsDir(article.id)
  return readinessFor({
    channel: 'wechat',
    stage: article.stage,
    parsed: true,
    content: { title: article.title, blocks: article.blocks, cover: article.cover },
    fileExists: (name) => assetReady(assets, name),
  })
}

function articleArtifacts(id: string): ArtifactInfo[] {
  if (id === 'fixture') return []
  return listArtifacts('wechat', id)
}

export function docPayload(article: Article) {
  const readiness = wechatReadiness(article)
  const coverBox = article.cover ? imageBox(article.id, article.cover.art) : null
  return {
    kind: 'article' as const,
    ...articleListItem(article),
    publishedRevision: article.publishedRevision,
    file: path.relative(path.dirname(WECHAT_WORK), article.sourcePath),
    html: renderBlocks(article.blocks, article.id),
    pasteHtml: readiness.exportReady ? renderBlocksForPaste(article.blocks, article.id) : '',
    figures: articleFigures(article.blocks).flatMap((figure) => {
      if (!figure.file) return []
      const box = imageBox(article.id, figure.file)
      return [box ? { ...figure, ...box } : figure]
    }),
    cover: article.cover == null ? null : coverBox ? { ...article.cover, ...coverBox } : article.cover,
    coverNote: article.coverNote,
    digest: articleDigest(article),
    sourceUrl: article.sourceUrl,
    blocks: article.blocks,
    watermark: !article.reference,
    readiness,
    artifacts: articleArtifacts(article.id),
    generated: article.generated,
  }
}

function setFigureCaption(file: Record<string, unknown>, imageFile: string, caption: string): boolean {
  const blocks = file.blocks
  if (!Array.isArray(blocks)) return false
  for (const raw of blocks) {
    if (typeof raw !== 'object' || raw == null) continue
    const block = raw as Record<string, unknown>
    if (block.type === 'figure' && block.file === imageFile) {
      block.caption = caption
      return true
    }
  }
  return false
}

function guardRevision(id: string, expectedRevision: string | undefined, locale: StudioLocale): ArticleWriteResult | null {
  const meta = readItemMeta('wechat', id)
  if (!meta) return reject(404, 'Not Found')
  const verdict = matchesRevision(meta, expectedRevision)
  if (verdict === 'missing') return rejectKey(400, 'revisionMissing', locale)
  if (verdict === 'conflict') return reject(409, apiText(locale, 'revisionConflict'), meta.revision)
  return null
}

export function saveWechatArticle(
  id: string,
  patch: ArticlePatch,
  expectedRevision: string | undefined,
  locale: StudioLocale = 'zh',
): ArticleWriteResult {
  if (id === 'fixture') return rejectKey(403, 'fixtureWrite', locale)
  const article = loadWechatArticle(id)
  if (!article) return reject(404, 'Not Found')
  const saved = saveItemContent({
    channel: 'wechat',
    id,
    sourcePath: article.sourcePath,
    patch,
    expectedRevision,
    contentKind: 'text',
    locale,
    mutate(file) {
      if (patch.cover !== undefined) file.cover = patch.cover
      if (patch.coverNote !== undefined) {
        if (typeof patch.coverNote !== 'string') return 'coverNote 须是字符串'
        file.coverNote = patch.coverNote
      }
      if (patch.title != null) {
        if (typeof patch.title !== 'string' || patch.title.trim() === '') return apiText(locale, 'titleInvalid')
        file.title = patch.title.trim()
      }
      if (patch.digest != null) {
        if (typeof patch.digest !== 'string') return apiText(locale, 'digestInvalid')
        file.digest = clipChars(patch.digest, DIGEST_MAX)
      }
      if (patch.sourceUrl !== undefined) {
        if (typeof patch.sourceUrl !== 'string') return 'sourceUrl 须是字符串'
        file.sourceUrl = patch.sourceUrl.trim()
      }
      if (patch.figureCaption != null) {
        if (typeof patch.figureCaption !== 'object' || patch.figureCaption == null) {
          return apiText(locale, 'figureCaptionInvalid')
        }
        const cap = patch.figureCaption as { file?: unknown; caption?: unknown }
        if (typeof cap.file !== 'string' || typeof cap.caption !== 'string' || !setFigureCaption(file, cap.file, cap.caption)) {
          return apiText(locale, 'figureCaptionInvalid')
        }
      }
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
      return null
    },
    validate(file) {
      try {
        parseArticle(JSON.stringify(file), article.sourcePath)
      } catch (err) {
        throw new Error(err instanceof Error ? err.message : apiText(locale, 'blocksInvalid'))
      }
    },
  })
  if (!saved.ok) return saved
  const next = loadWechatArticle(id)
  if (!next) return reject(404, 'Not Found')
  return { ok: true, data: docPayload(next) }
}

export function setWechatStage(
  id: string,
  stage: string,
  expectedRevision: string | undefined,
  locale: StudioLocale = 'zh',
): ArticleWriteResult {
  if (id === 'fixture') return rejectKey(403, 'fixtureWrite', locale)
  if (!isStage(stage)) return rejectKey(400, 'stageInvalid', locale)
  const article = loadWechatArticle(id)
  if (!article) return reject(404, 'Not Found')
  const guarded = guardRevision(id, expectedRevision, locale)
  if (guarded) return guarded
  const written = writeItemStage('wechat', id, stage, nowDay(new Date()))
  if (written === 'invalid_transition') return rejectKey(409, 'invalidTransition', locale)
  const next = loadWechatArticle(id)
  if (!next) return reject(404, 'Not Found')
  return { ok: true, data: docPayload(next) }
}

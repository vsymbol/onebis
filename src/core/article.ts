import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Block } from './blocks.ts'
import { blocksText, parseBlock } from './blocks.ts'
import { readItemMetaFile, revisionOfContent, type ItemMeta } from './itemStore.ts'
import { sortStudioList, type Stage } from './status.ts'
import { DIGEST_MAX } from './digestLimit.ts'
import { isCoverAssetFileName } from './assetNames.ts'
import { LINE_OUTLETS, parseShip, type Ship } from './ship.ts'

/** 发稿封面就是该篇已经落盘的 PNG。 */
export type ArticleCover = { art: string } | null

export type ArticleContent = {
  id: string
  title: string
  ship: Ship
  reference: boolean
  digest: string | null
  sourceUrl: string
  cover: ArticleCover
  /** 封面的生图说明，只在稿件台保存，不进正文、预览和导出。 */
  coverNote: string
  blocks: Block[]
  sourcePath: string
}

export type Article = ArticleContent & {
  stage: Stage
  contentType: string
  revision: string
  publishedRevision: string | null
  publishedAt: string | null
  generated: string[]
}

function requireString(value: unknown, field: string, sourcePath: string): string {
  if (value == null || value === '') return ''
  if (typeof value !== 'string') {
    throw new Error(`${sourcePath} 文头 ${field} 须写成带引号的字符串`)
  }
  return value
}

function asRecord(value: unknown, sourcePath: string): Record<string, unknown> {
  if (typeof value !== 'object' || value == null || Array.isArray(value)) {
    throw new Error(`${sourcePath} 缺少文头`)
  }
  return value as Record<string, unknown>
}

function parseCover(raw: unknown, sourcePath: string): ArticleCover {
  if (raw === null) return null
  if (raw == null) throw new Error(`${sourcePath} 缺少 cover`)
  const o = asRecord(raw, `${sourcePath} cover`)
  const art = requireString(o.art, 'art', `${sourcePath} cover`)
  if (!art) throw new Error(`${sourcePath} cover.art 必填`)
  if (!isCoverAssetFileName(art)) throw new Error(`${sourcePath} cover.art 须是 png、jpg 或 webp 文件名`)
  return { art }
}

export function clipChars(text: string, n: number): string {
  const chars = [...text]
  return chars.length <= n ? text : chars.slice(0, n).join('')
}

export function articleDigest(article: ArticleContent): string {
  if (article.digest) return clipChars(article.digest, DIGEST_MAX)
  for (const block of article.blocks) {
    if (block.type === 'paragraph') return clipChars(block.text, DIGEST_MAX)
  }
  return clipChars(article.title, DIGEST_MAX)
}

export function parseArticle(raw: string, sourcePath: string): ArticleContent {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    throw new Error(`${sourcePath} 缺少文头`)
  }
  const d = asRecord(parsed, sourcePath)
  const id = requireString(d.id, 'id', sourcePath)
  const title = requireString(d.title, 'title', sourcePath)
  if (!id || !title) throw new Error(`${sourcePath} 文头缺 id 或 title`)
  if (!Array.isArray(d.blocks)) throw new Error(`${sourcePath} blocks 须是数组`)
  const ship = parseShip(d.ship, LINE_OUTLETS.wechat, sourcePath)
  return {
    id,
    title,
    ship,
    reference: d.reference !== false,
    digest: requireString(d.digest, 'digest', sourcePath) || null,
    sourceUrl: requireString(d.sourceUrl ?? '', 'sourceUrl', sourcePath),
    cover: parseCover(d.cover, sourcePath),
    coverNote: requireString(d.coverNote ?? '', 'coverNote', sourcePath),
    blocks: d.blocks.map((b, i) => parseBlock(b, `${sourcePath} blocks[${i}]`)),
    sourcePath,
  }
}

export function articleText(article: ArticleContent): string {
  return [article.title, article.digest, blocksText(article.blocks)].filter(Boolean).join('\n')
}

function articleContentPath(articleDir: string): string {
  return path.join(articleDir, 'content.json')
}

function bindArticle(content: ArticleContent, meta: ItemMeta): Article {
  return {
    ...content,
    stage: meta.stage,
    contentType: meta.contentType,
    revision: meta.revision,
    publishedRevision: meta.publishedRevision,
    publishedAt: meta.publishedAt,
    generated: meta.generated,
  }
}

export function loadArticle(articleDir: string, id: string): Article | null {
  const sourcePath = articleContentPath(articleDir)
  if (!existsSync(sourcePath)) return null
  const meta = readItemMetaFile(path.join(articleDir, 'item.json'))
  if (!meta) throw new Error(`${sourcePath} 缺少 item.json`)
  const raw = readFileSync(sourcePath, 'utf8')
  const article = parseArticle(raw, sourcePath)
  if (article.id !== id) throw new Error(`${sourcePath} 的目录名与 JSON id 不一致`)
  return bindArticle(article, { ...meta, revision: revisionOfContent(raw) })
}

export function readArticles(dir: string): { items: Article[]; readErrors: string[] } {
  if (!existsSync(dir)) return { items: [], readErrors: [] }
  const rows: Article[] = []
  const readErrors: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true }).filter((row) => row.isDirectory() && !row.name.includes('.prev'))) {
    try {
      const article = loadArticle(path.join(dir, entry.name), entry.name)
      if (article) rows.push(article)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' && !existsSync(path.join(dir, entry.name))) continue
      const reason = error instanceof Error ? `：${error.message}` : ''
      readErrors.push(`wechat/${entry.name} 的稿件无法读取：${path.join(dir, entry.name, 'content.json')}${reason}`)
    }
  }
  return { items: sortStudioList(rows), readErrors }
}

export function loadArticles(dir: string): Article[] {
  const { items, readErrors } = readArticles(dir)
  if (readErrors.length) throw new Error(readErrors.join('\n'))
  return items
}

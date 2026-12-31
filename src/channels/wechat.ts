import { mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { listArtifacts } from '../core/artifacts.ts'
import { articleFigures, blocksText, renderBlocksForPaste } from '../core/blocks.ts'
import { reserveNextItemDir, writeItemMeta } from '../core/itemStore.ts'
import { writeAllowedJson } from '../core/save.ts'
import { blockedExport } from '../core/exportGate.ts'
import { exportRequired } from '../core/publishSpec.ts'
import { loadWechatArticle, saveWechatArticle, setWechatStage, type ArticlePatch } from '../core/wechatArticle.ts'
import { readArticles } from '../core/article.ts'
import { ARTICLES_DIR, articleAssetsDir } from '../paths.ts'
import { ChannelFailure, raise } from './errors.ts'
import type { AssetRef, ChannelAdapter, FieldSpec } from './types.ts'
import {
  LIMITS,
  assetRef,
  contentTypeSpec,
  finishBundle,
  matchesQuery,
  projectItem,
  readJson,
  relPath,
  requirementsOf,
  summaryOf,
  updatedAtOf,
} from './view.ts'

const SPECS: FieldSpec[] = [
  { name: 'title', type: 'string', example: '标题', requiredFor: exportRequired('wechat', 'title') },
  { name: 'digest', type: 'string', example: '摘要', note: `最多 ${LIMITS.wechat.digest} 字` },
  { name: 'sourceUrl', type: 'string', example: 'https://example.com/original', note: '正文末尾的阅读原文链接' },
  {
    name: 'blocks',
    type: 'array',
    example: [{ type: 'paragraph', text: '一段正文。' }],
    requiredFor: exportRequired('wechat', 'blocks'),
  },
  {
    name: 'blockEdit',
    type: 'object',
    example: { index: 0, block: { type: 'paragraph', text: '改这一块。' } },
    note: '用 index 替换指定位置的一个正文块',
  },
  { name: 'figureCaption', type: 'object', example: { file: 'figure.png', caption: '图注' } },
  {
    name: 'cover',
    type: 'object',
    example: { art: 'cover.png' },
    note: '空封面写成 null',
    requiredFor: exportRequired('wechat', 'cover'),
  },
]

const REQUIREMENTS = requirementsOf(SPECS)
const CONTENT_TYPES = [contentTypeSpec('article', SPECS, ['html', 'text'], ['cover', 'inline'])]

function articleDir(id: string): string {
  return path.join(ARTICLES_DIR, id)
}

function detailOf(id: string) {
  const article = loadWechatArticle(id)
  if (!article || article.id === 'fixture') return null
  const assets: AssetRef[] = []
  if (article.cover) {
    const cover = assetRef(path.join(articleAssetsDir(id), article.cover.art), 'cover', article.cover.art)
    if (cover) assets.push(cover)
  }
  for (const figure of articleFigures(article.blocks)) {
    if (!figure.file) continue
    const ref = assetRef(path.join(articleAssetsDir(id), figure.file), 'inline', figure.file)
    if (ref) assets.push(ref)
  }
  const summary = {
    channel: 'wechat',
    id: article.id,
    itemPath: relPath(articleDir(id)),
    title: article.title,
    stage: article.stage,
    contentType: article.contentType || 'article',
    outlets: ['wechat'],
    publishedAt: article.publishedAt,
    updatedAt: updatedAtOf(article.sourcePath),
  }
  return projectItem({
    summary,
    content: readJson(article.sourcePath),
    fieldSpecs: SPECS,
    requirements: REQUIREMENTS,
    assets,
    ship: article.ship,
    revision: article.revision,
    publishedRevision: article.publishedRevision,
    artifacts: listArtifacts('wechat', id),
  })
}

function mustDetail(id: string) {
  const detail = detailOf(id)
  if (!detail) raise({ code: 'not_found', message: `未找到稿件 ${id}`, nextAction: '先调用 list_items 确认稿件 ID' })
  return detail
}

export function wechatAdapter(): ChannelAdapter {
  return {
    id: 'wechat',
    label: '公众号',
    contentKind: 'text',
    contentType: 'article',
    contentTypes: CONTENT_TYPES,
    outlets: ['wechat'],
    fieldSpecs: SPECS,
    requirements: REQUIREMENTS,
    exportFormats: ['html', 'text'],
    limits: { ...LIMITS.wechat },
    list(filter) {
      const { items, readErrors } = readArticles(ARTICLES_DIR)
      const rows = items.flatMap((article) => {
        if (filter.stage && article.stage !== filter.stage) return []
        if (!matchesQuery(article.id, article.title, filter.query)) return []
        const detail = detailOf(article.id)
        return detail ? [summaryOf(detail)] : []
      })
      return { rows, readErrors }
    },
    get: detailOf,
    create(title, fields, contentType) {
      if (contentType && contentType !== 'article') {
        raise({ code: 'invalid_patch', message: '公众号只支持 contentType=article，请使用 article 或省略该参数', field: 'contentType' })
      }
      if (title.trim() === '') raise({ code: 'invalid_patch', message: '未填写标题，请填写后重试', field: 'title' })
      const { id, dir } = reserveNextItemDir('wechat')
      const file = path.join(dir, 'content.json')
      mkdirSync(path.join(dir, 'assets'), { recursive: true })
      try {
        const blank = {
          id,
          title: title.trim(),
          cover: null,
          coverNote: '',
          digest: '',
          sourceUrl: '',
          blocks: [],
          ship: { wechat: { url: '', stats: null } },
        }
        writeAllowedJson(file, blank)
        writeItemMeta(
          'wechat',
          id,
          {
            title: blank.title,
            contentKind: 'text',
            contentType: 'article',
            stage: 'draft',
            publishedRevision: null,
            publishedAt: null,
            ship: blank.ship,
          },
          file,
        )
        if (fields && Object.keys(fields).length > 0) {
          const created = mustDetail(id)
          const saved = saveWechatArticle(id, fields as ArticlePatch, created.revision)
          if (!saved.ok) {
            rmSync(dir, { recursive: true, force: true })
            raise({ code: 'invalid_patch', message: saved.error })
          }
        }
      } catch (err) {
        if (err instanceof ChannelFailure) throw err
        rmSync(dir, { recursive: true, force: true })
        raise({ code: 'write_denied', message: err instanceof Error ? err.message : '稿件创建失败，请检查内容目录权限和磁盘空间后重试' })
      }
      return mustDetail(id)
    },
    save(id, patch, expectedRevision) {
      const saved = saveWechatArticle(id, patch as ArticlePatch, expectedRevision)
      if (!saved.ok) {
        raise(
          saved.status === 404
            ? { code: 'not_found', message: saved.error, nextAction: '先调用 list_items 确认稿件 ID' }
            : saved.status === 409
              ? { code: 'conflict', message: saved.error, field: 'expectedRevision', nextAction: `请重新调用 get_item 核对最新内容和 revision 后重试；当前 revision 为 ${saved.revision ?? ''}` }
              : { code: 'invalid_patch', message: saved.error },
        )
      }
      return mustDetail(id)
    },
    check(id) {
      return mustDetail(id).readiness
    },
    setStage(id, stage) {
      const current = mustDetail(id)
      const saved = setWechatStage(id, stage, current.revision)
      if (!saved.ok) {
        raise(
          saved.status === 409
            ? { code: 'invalid_transition', message: saved.error, field: 'stage' }
            : { code: 'not_found', message: saved.error },
        )
      }
      return mustDetail(id)
    },
    export(id, outlet, format) {
      const detail = mustDetail(id)
      if (!detail.readiness.exportReady) {
        raise({
          code: 'export_blocked',
          message: blockedExport(detail.readiness),
        })
      }
      const article = loadWechatArticle(id)
      if (!article) raise({ code: 'not_found', message: `未找到稿件 ${id}，请先调用 list_items 确认稿件 ID` })
      const text = [article.title, article.digest ?? '', blocksText(article.blocks)].filter(Boolean).join('\n\n')
      const assets = detail.assets.filter((asset) => asset.exists && (asset.role === 'cover' || asset.role === 'inline'))
      return finishBundle({
        channel: 'wechat',
        contentKind: 'text',
        outlet,
        format: format === 'text' ? 'text' : 'html',
        title: article.title,
        text,
        ...(format === 'text' ? {} : { html: renderBlocksForPaste(article.blocks, article.id) }),
        assets,
      })
    },
  }
}

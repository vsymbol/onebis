import { listArtifacts } from '../core/artifacts.ts'
import { blocksText, esc, renderBlocks, renderMarkdownBlocks, renderZhihuBlocks } from '../core/blocks.ts'
import { isBlockItem, OUTBOX_CONTENT_TYPE, outboxDirectory, readOutbox, readOutboxItem, type OutboxItem, type OutboxLine } from '../core/outbox.ts'
import { createOutboxItem, removeOutboxFile, saveOutboxItem, setOutboxStage, type OutboxPatch } from '../core/saveOutbox.ts'
import { blockedExport } from '../core/exportGate.ts'
import { exportRequired } from '../core/publishSpec.ts'
import { imageLimits, isImageLine, type ImageLine } from '../core/kindBase.ts'
import { composePublishText, hasPublishField, platformContent } from '../core/platformContent.ts'
import { blockCopiesMarkdown, isBlockLine, LINE_OUTLETS } from '../core/ship.ts'
import { formatXhsTopics } from '../core/xhsTopics.ts'
import { postSegmentText } from '../core/postSegments.ts'
import path from 'node:path'
import { ChannelFailure, raise } from './errors.ts'
import type { AssetRef, ChannelAdapter, ContentKind, FieldSpec } from './types.ts'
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

const LABEL: Record<OutboxLine, string> = {
  xiaohongshu: '小红书',
  'wechat-pic': '公众号贴图',
  x: 'X',
  weibo: '微博',
  threads: 'Threads',
  bluesky: 'Bluesky',
  mastodon: 'Mastodon',
  zhihu: '知乎',
  sspai: '少数派',
  v2ex: 'V2EX',
  juejin: '掘金',
  appinn: '小众软件',
  jike: '即刻',
}

const CONTENT_TYPE = OUTBOX_CONTENT_TYPE

function imageSpecs(line: ImageLine): FieldSpec[] {
  const limits = imageLimits(line)
  const fields: FieldSpec[] = [
    { name: 'title', type: 'string', requiredFor: exportRequired(line, 'title') },
    { name: 'body', type: 'string', requiredFor: exportRequired(line, 'body') },
    { name: 'images', type: 'array', example: ['01.png'], requiredFor: exportRequired(line, 'images'), note: '按发布顺序填写当前稿件 assets 中的图片文件名，第一张是封面' },
  ]
  if (limits.topicsMax > 0) fields.push({ name: 'topics', type: 'array', example: ['话题'] })
  fields.push(
    { name: 'kind', type: 'string', example: 'use' },
    { name: 'work', type: 'string' },
    { name: 'sourceArticle', type: 'string', note: '来源稿件 ID，不会作为正文导出' },
  )
  return fields
}

const META_SPEC: Record<string, FieldSpec> = {
  node: { name: 'node', type: 'string', note: 'V2EX 节点' },
  category: { name: 'category', type: 'string', note: '平台分类' },
  tags: { name: 'tags', type: 'array', example: ['标签'] },
  summary: { name: 'summary', type: 'string', note: '摘要或一句简介，只在支持该字段的平台入口展示' },
  digest: { name: 'digest', type: 'string', note: '公众号分享和消息入口使用的摘要，不是正文导语' },
  coverFile: { name: 'coverFile', type: 'string', note: '当前稿件 assets 中的封面图片文件名' },
  declaration: { name: 'declaration', type: 'string', example: 'none', note: '利益声明：none、direct-interest、provided-product、marketing' },
  websiteUrl: { name: 'websiteUrl', type: 'string', note: '官网或商店链接' },
  price: { name: 'price', type: 'string', note: '价格说明' },
}

function specsFor(line: OutboxLine): FieldSpec[] {
  const profile = platformContent(line)
  const meta = profile?.fields.flatMap((field) => META_SPEC[field] ? [META_SPEC[field]] : []) ?? []
  if (isImageLine(line)) return [...imageSpecs(line), ...meta]
  if (profile?.shape === 'post') {
    const fields: FieldSpec[] = [
      { name: 'title', type: 'string', requiredFor: exportRequired(line, 'title'), note: profile.titleRole === 'internal' ? '只用于稿件管理，不进入发布正文' : undefined },
      line === 'jike'
        ? { name: 'segments', type: 'array', requiredFor: exportRequired(line, 'body'), example: [{ type: 'text', text: '正文' }, { type: 'image', file: '01.png' }, { type: 'topic', topic: '独立开发' }], note: '按发布顺序排列文字、图片和话题，至少包含一段非空文字；不能同时用 body、topics 或 images 保存这些内容' }
        : { name: 'body', type: 'string', requiredFor: exportRequired(line, 'body') },
    ]
    if (hasPublishField(line, 'images')) fields.push({ name: 'images', type: 'array', example: ['01.png'], note: '按发布顺序排列的配图文件名' })
    if (hasPublishField(line, 'topics')) fields.push({ name: 'topics', type: 'array', example: ['话题'] })
    return [
      ...fields,
      ...meta,
      { name: 'sourceArticle', type: 'string', note: '来源稿件 ID，不会作为正文导出' },
    ]
  }
  if (isBlockLine(line)) {
    return [
      { name: 'title', type: 'string', requiredFor: exportRequired(line, 'title'), note: line === 'zhihu' ? '知乎问题' : undefined },
      {
        name: 'blocks',
        type: 'array',
        example: [{ type: 'paragraph', text: '一段正文。' }],
        requiredFor: exportRequired(line, 'blocks'),
      },
      { name: 'blockEdit', type: 'object', note: '只改一个正文块' },
      ...meta,
    ]
  }
  return [
    { name: 'title', type: 'string', requiredFor: exportRequired(line, 'title'), note: profile?.titleRole === 'internal' ? '只用于稿件管理，不进入发布正文' : undefined },
    { name: 'body', type: 'string', requiredFor: exportRequired(line, 'body') },
    ...meta,
    { name: 'sourceArticle', type: 'string', note: '来源稿件 ID，不会作为正文导出' },
  ]
}

function kindOf(line: OutboxLine): ContentKind {
  return isImageLine(line) ? 'image' : 'text'
}

function formatsOf(line: OutboxLine): string[] {
  if (platformContent(line)?.shape === 'post') return ['text']
  if (isImageLine(line)) return ['text', 'html']
  if (line === 'zhihu') return ['html', 'text']
  return ['text', 'html']
}

function assetsOf(item: OutboxItem): AssetRef[] {
  const dir = path.join(path.dirname(item.sourcePath), 'assets')
  const images = !isBlockItem(item) && (hasPublishField(item.line, 'images') || item.line === 'jike') ? item.images : []
  const refs = images.flatMap((file, index) => {
    const ref = assetRef(path.join(dir, file), index === 0 ? 'cover' : 'image', file)
    return ref ? [ref] : []
  })
  if (hasPublishField(item.line, 'coverFile') && item.coverFile && !refs.some((ref) => ref.file === item.coverFile)) {
    const cover = assetRef(path.join(dir, item.coverFile), 'cover', item.coverFile)
    if (cover) refs.push(cover)
  }
  return refs
}

function detailOf(line: OutboxLine, id: string) {
  const item = readOutboxItem(line, id)
  if (!item) return null
  const specs = specsFor(line)
  const summary = {
    channel: line,
    id: item.id,
    itemPath: relPath(path.dirname(item.sourcePath)),
    title: item.title,
    stage: item.stage,
    contentType: item.contentType || CONTENT_TYPE[line],
    outlets: [...LINE_OUTLETS[line]],
    publishedAt: item.publishedAt,
    updatedAt: updatedAtOf(item.sourcePath),
  }
  return projectItem({
    summary,
    content: {
      ...readJson(item.sourcePath),
      node: item.node,
      category: item.category,
      tags: item.tags,
      summary: item.summary,
      coverFile: item.coverFile,
      declaration: item.declaration,
      websiteUrl: item.websiteUrl,
      price: item.price,
    },
    fieldSpecs: specs,
    requirements: requirementsOf(specs),
    assets: assetsOf(item),
    ship: item.ship,
    revision: item.revision,
    publishedRevision: item.publishedRevision,
    artifacts: listArtifacts(line, id),
  })
}

function mustDetail(line: OutboxLine, id: string) {
  const detail = detailOf(line, id)
  if (!detail) raise({ code: 'not_found', message: `未找到稿件 ${id}`, nextAction: '先调用 list_items 确认稿件 ID' })
  return detail
}

function fromSave(status: number, error: string, revision?: string): never {
  if (status === 404) raise({ code: 'not_found', message: error, nextAction: '先调用 list_items 确认稿件 ID' })
  if (status === 409) {
    raise({
      code: error.includes('阶段') ? 'invalid_transition' : 'conflict',
      message: error,
      field: 'expectedRevision',
      nextAction: revision ? `请重新调用 get_item 核对最新内容和 revision 后重试；当前 revision 为 ${revision}` : '请重新调用 get_item 核对当前阶段和 revision 后重试',
    })
  }
  raise({ code: 'invalid_patch', message: error, nextAction: '请按 get_pipeline 返回的 fieldSpecs 检查字段名、类型和取值' })
}

function plainText(item: OutboxItem): string {
  const markdown = isBlockItem(item) && blockCopiesMarkdown(item.line)
  const body = isBlockItem(item)
    ? markdown ? renderMarkdownBlocks(item.blocks) : blocksText(item.blocks)
    : item.line === 'jike'
      ? postSegmentText(item.segments, formatXhsTopics)
      : item.body
  return composePublishText({
    channel: item.line,
    title: item.title,
    body,
    topics: !isBlockItem(item) && item.line !== 'jike' ? item.topics : [],
    meta: item,
    formatTopics: formatXhsTopics,
  })
}

function htmlOf(item: OutboxItem): string {
  if (!isBlockItem(item)) {
    return plainText(item)
      .split('\n\n')
      .map((part) => `<p>${part.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</p>`)
      .join('')
  }
  if (item.line === 'zhihu') return `<h2>${esc(item.title)}</h2>\n${renderZhihuBlocks(item.blocks)}`
  return renderBlocks(item.blocks)
}

export function outboxAdapter(line: OutboxLine): ChannelAdapter {
  const specs = specsFor(line)
  const requirements = requirementsOf(specs)
  return {
    id: line,
    label: LABEL[line],
    contentKind: kindOf(line),
    contentType: CONTENT_TYPE[line],
    contentTypes: [contentTypeSpec(CONTENT_TYPE[line], specs, formatsOf(line), hasPublishField(line, 'images') || line === 'jike' || hasPublishField(line, 'coverFile') ? ['cover', 'image'] : [])],
    outlets: LINE_OUTLETS[line],
    fieldSpecs: specs,
    requirements,
    exportFormats: formatsOf(line),
    limits: { ...LIMITS[line] },
    list(filter) {
      const { items, readErrors } = readOutbox(outboxDirectory(line), line)
      const rows = items.flatMap((item) => {
        if (filter.stage && item.stage !== filter.stage) return []
        if (!matchesQuery(item.id, item.title, filter.query)) return []
        const detail = detailOf(line, item.id)
        return detail ? [summaryOf(detail)] : []
      })
      return { rows, readErrors }
    },
    get(id) {
      return detailOf(line, id)
    },
    create(title, fields, contentType) {
      if (contentType && contentType !== CONTENT_TYPE[line]) {
        raise({ code: 'invalid_patch', message: `当前平台只支持 contentType=${CONTENT_TYPE[line]}，请使用该值或省略 contentType`, field: 'contentType' })
      }
      const created = createOutboxItem(line, title)
      if (!created.ok) fromSave(created.status, created.error)
      try {
        if (fields && Object.keys(fields).length > 0) {
          const saved = saveOutboxItem(line, created.item.id, fields as OutboxPatch, created.item.revision)
          if (!saved.ok) {
            removeOutboxFile(created.item)
            fromSave(saved.status, saved.error, saved.revision)
          }
        }
      } catch (err) {
        if (err instanceof ChannelFailure) throw err
        removeOutboxFile(created.item)
        throw err
      }
      return mustDetail(line, created.item.id)
    },
    save(id, patch, expectedRevision) {
      const saved = saveOutboxItem(line, id, patch as OutboxPatch, expectedRevision)
      if (!saved.ok) fromSave(saved.status, saved.error, saved.revision)
      return mustDetail(line, id)
    },
    check(id) {
      return mustDetail(line, id).readiness
    },
    setStage(id, stage) {
      const current = mustDetail(line, id)
      const saved = setOutboxStage(line, id, stage, current.revision)
      if (!saved.ok) fromSave(saved.status, saved.error, saved.revision)
      return mustDetail(line, id)
    },
    export(id, outlet, format) {
      const detail = mustDetail(line, id)
      if (!detail.readiness.exportReady) {
        raise({
          code: 'export_blocked',
          message: blockedExport(detail.readiness),
        })
      }
      const item = readOutboxItem(line, id)
      if (!item) raise({ code: 'not_found', message: `未找到稿件 ${id}，请先调用 list_items 确认稿件 ID` })
      const text = plainText(item)
      const assets = detail.assets.filter((asset) => asset.exists)
      return finishBundle({
        channel: line,
        contentKind: kindOf(line),
        outlet,
        format: format === 'html' ? 'html' : 'text',
        title: item.title,
        text,
        ...(format === 'html' ? { html: htmlOf(item) } : {}),
        assets,
      })
    },
  }
}

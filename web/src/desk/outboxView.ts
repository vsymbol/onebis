import { outboxRoute, type OutboxLine } from '../../../src/core/outboxRoutes.ts'
import type { Block } from '../../../src/core/blocks.ts'
import { imageLimits, isImageLine } from '../../../src/core/kindBase.ts'
import { isBlockLine } from '../../../src/core/ship.ts'
import { platformContent } from '../../../src/core/platformContent.ts'
import type { StudioCopy } from '../lib/copy/index.ts'
import { groupedPlatformMetaFields } from '../lib/platformFields.ts'
import { blockOutline, postOutline, xiaohongshuOutline, type OutlineSection } from './outline.ts'

/**
 * 出箱稿件台的平台差异只写在这里：接口、路径、稿单叫法、目录和入口。
 * 三栏渲染、保存、版本和发布记录由共用基建提供，平台不再各写一份。
 */
export type OutboxView = {
  line: OutboxLine
  api: string
  routePath: 'notes' | 'posts' | 'articles'
  listTo: string
  listLabel: string
  /** 块稿的目录随正文变化，由编辑区现算；其余平台在这一份声明里定。 */
  outline: OutlineSection[] | null
}

export function outboxView(line: OutboxLine, copy: StudioCopy): OutboxView {
  const routePath = outboxRoute(line)
  return {
    line,
    api: `/api/${line}`,
    routePath,
    listTo: `/${line}/${routePath}`,
    listLabel: isImageLine(line) ? copy.outbox.notes : platformContent(line)?.shape === 'post' ? copy.outbox.posts : copy.outbox.articles,
    outline: isBlockLine(line)
      ? null
      : isImageLine(line)
        ? xiaohongshuOutline(copy, { topics: imageLimits(line).topicsMax > 0 })
        : postOutline(copy),
  }
}

/** 块稿的目录随平台字段和正文块现算，和编辑区可见的字段、分节保持一致。 */
export function outboxOutline(view: OutboxView, blocks: Block[], copy: StudioCopy): OutlineSection[] {
  if (view.outline) return view.outline
  const { cover, summary, settings } = groupedPlatformMetaFields(view.line, copy)
  return blockOutline(blocks, copy, {
    cover: cover.length > 0,
    summary: summary.length > 0,
    info: settings.length > 0,
    ship: true,
  })
}

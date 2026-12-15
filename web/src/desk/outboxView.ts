import { outboxRoute, type OutboxLine } from '../../../src/core/outboxRoutes.ts'
import type { Block } from '../../../src/core/blocks.ts'
import { imageLimits, isImageLine } from '../../../src/core/kindBase.ts'
import { isBlockLine } from '../../../src/core/ship.ts'
import { platformContent } from '../../../src/core/platformContent.ts'
import { channelKitHref } from '../lib/channelKit.ts'
import type { StudioCopy } from '../lib/copy/index.ts'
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
  empty: string
  hasAccount: boolean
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
    empty: copy.outbox.empty,
    hasAccount: channelKitHref(line, 'positioning') != null,
    outline: isBlockLine(line)
      ? null
      : isImageLine(line)
        ? xiaohongshuOutline(copy, { topics: imageLimits(line).topicsMax > 0 })
        : postOutline(copy),
  }
}

/** 块稿的目录直接从正文块生成，和知乎共用同一套分节规则。 */
export function outboxOutline(view: OutboxView, blocks: Block[], copy: StudioCopy): OutlineSection[] {
  return view.outline ?? blockOutline(blocks, copy, { ship: true })
}

/** 出箱产线名单和页面路径。放在浏览器也能读的模块里，服务端和网页共用一份。 */
import { isBlockLine, isImageLine, type BlockLine } from './kindBase.ts'

export const OUTBOX_LINES = ['xiaohongshu', 'wechat-pic', 'x', 'weibo', 'threads', 'bluesky', 'mastodon', 'zhihu', 'sspai', 'v2ex', 'juejin', 'appinn', 'jike'] as const
export type OutboxLine = (typeof OUTBOX_LINES)[number]
export type PlainLine = Exclude<OutboxLine, BlockLine>

/** 稿件页面路径的第二段。图片稿是 notes，短帖是 posts，长文是 articles。 */
export function outboxRoute(line: OutboxLine): 'notes' | 'posts' | 'articles' {
  if (isImageLine(line)) return 'notes'
  if (!isBlockLine(line)) return 'posts'
  return 'articles'
}

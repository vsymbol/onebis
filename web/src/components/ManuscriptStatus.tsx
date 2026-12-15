import type { StudioCopy } from '../lib/copy/index.ts'
import { readingMinutes } from '../lib/manuscriptStatus.ts'
import { cn } from '../ui/cn.ts'

export type StatusSegment = {
  key: string
  text: string
  over?: boolean
}

function grouped(count: number): string {
  return count.toLocaleString('en-US')
}

/** 文本稿：总字数，以及有正文时的阅读时长。 */
export function textStatus(copy: StudioCopy, chars: number): StatusSegment[] {
  const segments: StatusSegment[] = [{ key: 'chars', text: copy.stats.chars(grouped(chars)) }]
  const minutes = readingMinutes(chars)
  if (minutes != null) segments.push({ key: 'reading', text: copy.stats.reading(minutes) })
  return segments
}

/** 动态不估算阅读时长，也不套用未经各平台账号与服务器确认的统一上限。 */
export function postStatus(copy: StudioCopy, chars: number, images = 0): StatusSegment[] {
  const segments: StatusSegment[] = [{ key: 'chars', text: copy.stats.chars(grouped(chars)) }]
  if (images > 0) segments.push({ key: 'images', text: copy.stats.imagesShort(images) })
  return segments
}

/** 图片稿：张数、正文字数，以及这条产线有话题时的话题个数。超限的那一项单独标出。 */
export function imageStatus(
  copy: StudioCopy,
  input: {
    images: number
    imagesMax: number
    body: number
    bodyMax: number
    topics?: number
    topicsMax?: number
  },
): StatusSegment[] {
  const segments: StatusSegment[] = [
    {
      key: 'images',
      text: copy.stats.images(input.images, input.imagesMax),
      over: input.images > input.imagesMax,
    },
    {
      key: 'body',
      text: copy.stats.body(grouped(input.body), grouped(input.bodyMax)),
      over: input.body > input.bodyMax,
    },
  ]
  if (input.topicsMax != null && input.topicsMax > 0) {
    const topics = input.topics ?? 0
    segments.push({
      key: 'topics',
      text: copy.stats.topics(topics, input.topicsMax),
      over: topics > input.topicsMax,
    })
  }
  return segments
}

/** 视频稿只统计发布说明；视频时长由播放器读取文件，不使用口播估算。 */
export function videoStatus(
  copy: StudioCopy,
  input: {
    caption: number
    captionMax: number
  },
): StatusSegment[] {
  const segments: StatusSegment[] = []
  segments.push({
    key: 'caption',
    text: copy.stats.caption(grouped(input.caption), grouped(input.captionMax)),
    over: input.caption > input.captionMax,
  })
  return segments
}

/** 顶栏右列的实时状态，放在预览按钮左侧。 */
export function ManuscriptStatus({ segments }: { segments: readonly StatusSegment[] }) {
  if (segments.length === 0) return null
  return (
    <p className="manuscript-status" data-body-stats>
      {segments.map((segment, index) => (
        <span key={segment.key}>
          {index > 0 ? <span className="manuscript-status-sep"> · </span> : null}
          <span className={cn(segment.over && 'ship-count-over')}>{segment.text}</span>
        </span>
      ))}
    </p>
  )
}

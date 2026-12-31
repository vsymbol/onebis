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

/** 正文栏底部状态栏：字数、阅读时长和图片张数，不混入顶栏的保存状态。 */
export function ManuscriptStatus({ segments }: { segments: readonly StatusSegment[] }) {
  if (segments.length === 0) return null
  return (
    <p className="manuscript-status" data-body-stats>
      {segments.map((segment, index) => (
        <span key={segment.key}>
          {index > 0 ? <span className="manuscript-status-sep" aria-hidden="true">·</span> : null}
          <span className={cn(segment.over && 'ship-count-over')}>{segment.text}</span>
        </span>
      ))}
    </p>
  )
}

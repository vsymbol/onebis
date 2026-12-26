import { DESK_MARK } from '../components/deskMarks.tsx'
import { TOOL_MARK } from '../components/toolMarks.tsx'
import { useCopy } from '../lib/locale.tsx'
import { Button } from '../ui/Button'

/**
 * 中栏没有可打开的稿件时的空态：直接给出「新建稿件」入口，
 * 不让中栏停在加载骨架或只留一句提示。
 * 只有一个阶段为空时不写标题，避免和左栏、顶栏重复说「这个阶段还没有稿件」。
 */
export function DeskEmptyCreate({
  title,
  onCreate,
  creating = false,
  createError = '',
}: {
  title?: string
  onCreate: () => void
  creating?: boolean
  createError?: string
}) {
  const copy = useCopy()
  return (
    <div className="desk-empty">
      <div className="desk-empty-card">
        <DESK_MARK.fileText className="desk-empty-icon" aria-hidden />
        {title ? <p className="desk-empty-title">{title}</p> : null}
        <Button variant="primary" size="md" disabled={creating} aria-busy={creating || undefined} onClick={onCreate}>
          <TOOL_MARK.insert className="size-3.5" aria-hidden />
          {copy.newManuscript}
        </Button>
        {createError ? (
          <p className="desk-empty-error" role="alert">
            {createError}
          </p>
        ) : null}
      </div>
    </div>
  )
}

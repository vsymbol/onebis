import { cn } from '../ui/cn'
import type { OutlineSection } from './outline.ts'

/**
 * 目录。稿单里插在当前稿下面，和稿单同一条滚动；资料页放在左侧导航里。
 * 长稿滚动时高亮当前节。
 */
export function DocOutline({
  label,
  sections,
  current,
  onPick,
}: {
  /** 目录列表的读屏名称。 */
  label: string
  sections: readonly OutlineSection[]
  current: string
  onPick: (anchor: string) => void
}) {
  if (sections.length === 0) return null
  return (
    <ol className="pick-outline-list" aria-label={label}>
      {sections.map((section) => {
        const active = current === section.anchor
        return (
          <li key={section.anchor}>
            <button
              type="button"
              className={cn('pick-outline-item', active && 'is-current')}
              aria-current={active ? 'true' : undefined}
              onClick={() => onPick(section.anchor)}
            >
              {section.no ? <span className="pick-outline-no">{section.no}</span> : null}
              <span className="pick-outline-title">{section.title}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

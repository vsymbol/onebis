import { Popover } from '@base-ui/react/popover'
import { Check, ChevronDown, ChevronRight, Circle } from 'lucide-react'
import { useRef } from 'react'
import type { Block } from '../../../src/core/blocks.ts'
import type { Readiness, ReadinessItem } from '../../../src/core/exportGate.ts'
import { HEAD_COVER, HEAD_TITLE } from '../../../src/core/preview.ts'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { useCopy } from '../lib/locale.tsx'

function readinessAnchor(item: ReadinessItem, blocks?: readonly Block[]): string | undefined {
  if (item.id === 'title') return HEAD_TITLE
  if (item.id === 'body') return FIELD_ANCHOR.body
  if (item.id === 'cover') return HEAD_COVER
  if (item.id === 'images') return FIELD_ANCHOR.images
  if (item.id === 'video') return FIELD_ANCHOR.cut
  if (item.id === 'blocks') return blocks && blocks.length > 0 ? '0' : undefined
  if (!blocks) return undefined
  const missing = new Set(item.missing ?? [])
  const index = blocks.findIndex((block) => {
    if (block.type !== 'figure') return false
    return !block.file || missing.has(block.file)
  })
  return index >= 0 ? String(index) : undefined
}

function gapText(item: ReadinessItem, missing: (names: string) => string, unnamed: string, sep: string): string {
  const names = (item.missing ?? []).filter(Boolean)
  const blank = (item.missing ?? []).some((name) => !name)
  if (names.length === 0) return blank ? unnamed : ''
  const listed = missing(names.join(sep))
  return blank ? `${listed}${sep}${unnamed}` : listed
}

function CheckMark({ done, met }: { done: boolean; met: string }) {
  if (done) {
    return (
      <>
        <Check className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <span className="sr-only">{met}</span>
      </>
    )
  }
  return <Circle className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
}

/**
 * 顶栏只写还没齐的栏目数。齐了就收起。
 * 没完成、并且能跳到字段的项排在上面；已经完成的收在下面。
 */
export function ReadinessPanel({
  readiness,
  lineLabel,
  unsaved = false,
  blocks,
  onJump,
}: {
  readiness: Readiness
  lineLabel: string
  unsaved?: boolean
  blocks?: readonly Block[]
  onJump?: (anchor: string) => void
}) {
  const copy = useCopy()
  const items = readiness.items ?? []
  const gaps = items.filter((item) => !item.done).length
  const jumpRef = useRef('')
  if (gaps === 0 && !readiness.notice) return null
  const done = items.length - gaps
  const pending = items.filter((item) => !item.done)
  const finished = items.filter((item) => item.done)
  return (
    <Popover.Root>
      <Popover.Trigger data-channel-check="" className="check-trigger">
        <Circle className="status-icon check-trigger-mark" aria-hidden />
        <span>{gaps > 0 ? copy.check.count(gaps) : copy.check.unparsed}</span>
        <ChevronDown className="status-picker-caret" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} align="end">
          <Popover.Popup
            className="glass-panel pop-panel check-panel rounded-lg p-3 shadow-pop"
            finalFocus={() => {
              const anchor = jumpRef.current
              jumpRef.current = ''
              if (!anchor) return true
              onJump?.(anchor)
              return false
            }}
          >
            <Popover.Title className="m-0 text-sm font-medium">{copy.check.title}</Popover.Title>
            {readiness.notice ? <p className="m-0 mt-2 text-sm">{copy.check.unparsed}</p> : null}
            {unsaved ? <p className="m-0 mt-2 text-sm">{copy.check.unsaved}</p> : null}
            {items.length > 0 ? (
              <>
                <p className="m-0 mt-2 text-sm text-muted">{copy.check.progress(lineLabel, done, items.length)}</p>
                <ul className="check-list">
                  {pending.map((item) => {
                    const label = copy.check.slot[item.id]
                    const detail = gapText(item, copy.check.missing, copy.check.unnamed, copy.listSep)
                    const anchor = readinessAnchor(item, blocks)
                    const body = (
                      <>
                        <CheckMark done={false} met={copy.check.met} />
                        <span className="min-w-0">
                          <span className="block">{label}</span>
                          {detail ? <span className="block text-muted">{detail}</span> : null}
                        </span>
                      </>
                    )
                    return (
                      <li key={item.id}>
                        {anchor && onJump ? (
                          <Popover.Close
                            className="check-jump"
                            onClick={() => {
                              jumpRef.current = anchor
                            }}
                          >
                            {body}
                            <span className="check-jump-go">
                              {copy.check.locate}
                              <ChevronRight className="size-3.5" aria-hidden />
                            </span>
                          </Popover.Close>
                        ) : (
                          <div className="check-static">{body}</div>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {finished.length > 0 ? (
                  <div className="check-done">
                    <ul className="check-done-list">
                      {finished.map((item) => (
                        <li key={item.id} className="check-static">
                          <CheckMark done met={copy.check.met} />
                          <span>{copy.check.slot[item.id]}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

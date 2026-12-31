import { Popover } from '@base-ui/react/popover'
import { DESK_MARK } from '../components/deskMarks.tsx'
import { useEffect, useRef, useState } from 'react'
import type { Block } from '../../../src/core/blocks.ts'
import type { Readiness, ReadinessItem } from '../../../src/core/exportGate.ts'
import { HEAD_COVER, HEAD_TITLE } from '../../../src/core/preview.ts'
import { Celebration, type CelebrationOrigin } from '../components/Celebration.tsx'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { useCopy } from '../lib/locale.tsx'
import { cssTimeMs, prefersReducedMotion } from '../lib/motion.ts'
import { playSound, vibrateMilestone } from '../lib/sound.ts'
import { cn } from '../ui/cn'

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
        <DESK_MARK.check className="mt-0.5 size-4 shrink-0 text-published" aria-hidden />
        <span className="sr-only">{met}</span>
      </>
    )
  }
  return <DESK_MARK.circle className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
}

/**
 * 顶栏的导出完备性入口。
 * 有缺项（或稿件无法解析）时是一行可点的状态文字：琥珀色圆点 + 「缺少 N 项」，没有按钮底、边与下拉箭头，
 * 悬停 / 打开只浮出淡底色，点击展开清单。
 * 缺口清零后先变成「已齐 · 可导出」绿色徽章（带描边、底色与箭头），2.4s 收束后再用 150ms 淡出收束并卸载，
 * 不在顶栏留常驻入口（清单还开着时不淡出，等关掉后再走同一段退场）。
 * 首帧就已齐全（打开一篇可导出的稿）不渲染，也不播庆祝。
 * 清零那一刻播放一次里程碑庆祝（勾号 + 光环 + ≤12 片纸屑 + 约 1.7s 彩带雨，
 * 减弱动态下不创建粒子也不加弹入类，只切静态 ✓ 与文案）。
 */
export function ReadinessPanel({
  readiness,
  lineLabel,
  unsaved = false,
  blocks,
  onJump,
  openSignal = 0,
}: {
  readiness: Readiness
  lineLabel: string
  unsaved?: boolean
  blocks?: readonly Block[]
  onJump?: (anchor: string) => void
  /** 缺项时点击被拦下的主操作会让这个计数 +1，用来展开清单。 */
  openSignal?: number
}) {
  const copy = useCopy()
  const items = readiness.items ?? []
  const gaps = items.filter((item) => !item.done).length
  const done = items.length - gaps
  const allClear = gaps === 0 && !readiness.notice && items.length > 0
  const jumpRef = useRef('')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  // 缺口数变化时重播一次计数跳动；首帧静止。
  const [bump, setBump] = useState(0)
  const prevGaps = useRef(gaps)
  const [burst, setBurst] = useState<{ key: number; origin: CelebrationOrigin | null } | null>(null)
  const [celebrating, setCelebrating] = useState(false)
  // 清零 2.4s 后开始 150ms 淡出（leaving），淡出结束置 dismissed 卸载；首帧就已齐全时不渲染。
  const [leaving, setLeaving] = useState(false)
  // 首帧就已齐全（打开一篇可导出的稿）不渲染；清零 2.4s 后开始淡出，淡出结束卸载。
  const [dismissed, setDismissed] = useState(allClear)
  const timers = useRef<number[]>([])

  useEffect(() => {
    return () => {
      timers.current.forEach((id) => window.clearTimeout(id))
      timers.current = []
    }
  }, [])

  // 2.4s 收束后先淡出 150ms 再卸载；清单开着时不淡出，等关掉后再走同一段退场。减弱动态直接卸载。
  useEffect(() => {
    if (!leaving || open || dismissed) return
    if (prefersReducedMotion()) {
      setDismissed(true)
      return
    }
    const id = window.setTimeout(() => setDismissed(true), cssTimeMs('--duration-eff-fast', 150))
    return () => window.clearTimeout(id)
  }, [leaving, open, dismissed])

  useEffect(() => {
    if (openSignal > 0) setOpen(true)
  }, [openSignal])

  useEffect(() => {
    const prev = prevGaps.current
    if (prev === gaps) {
      // 首帧即齐全，或缺口数不变、只是在解析失败与齐全之间切换：不播庆祝，直接退场。
      if (allClear) {
        setDismissed(true)
        return
      }
      // 庆祝 / 退场途中文件变得无法解析：停掉粒子与计时，不把庆祝留在错误态上。
      timers.current.forEach((id) => window.clearTimeout(id))
      timers.current = []
      setCelebrating(false)
      setLeaving(false)
      setBurst(null)
      return
    }
    prevGaps.current = gaps
    setBump((n) => n + 1)
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
    if (!allClear) {
      setCelebrating(false)
      setLeaving(false)
      setDismissed(false)
      setBurst(null)
      return
    }
    const reduce = prefersReducedMotion()
    const rect = triggerRef.current?.getBoundingClientRect()
    const origin = rect && rect.width > 0
      ? { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
      : null
    if (reduce) {
      setBurst(null)
      setCelebrating(false)
    } else {
      setBurst({ key: Date.now(), origin })
      setCelebrating(true)
    }
    setLeaving(false)
    setDismissed(false)
    playSound('allclear')
    vibrateMilestone(24)
    timers.current = [
      window.setTimeout(() => setCelebrating(false), cssTimeMs('--duration-confetti-rain', 1700) + 100),
      window.setTimeout(() => setLeaving(true), cssTimeMs('--duration-collapse', 2400)),
    ]
  }, [gaps, allClear])

  if (gaps === 0 && !readiness.notice && items.length === 0) return null
  // 收束后整体卸载；清单若正开着就先留着，等用户关掉再退场。
  if (allClear && dismissed && !open) return null

  const pending = items.filter((item) => !item.done)
  const finished = items.filter((item) => item.done)
  return (
    <>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger
          ref={triggerRef}
          data-channel-check=""
          className={cn(
            'check-trigger',
            allClear && 'is-allclear',
            allClear && celebrating && 'is-popping',
            allClear && leaving && !open && 'is-leaving',
          )}
        >
          {allClear ? (
            <span key={`allclear-${burst?.key ?? 'static'}`} className="check-trigger-face">
              <DESK_MARK.check className="status-icon check-trigger-mark check-trigger-check" aria-hidden />
              <span className="check-trigger-label">{copy.check.allClear}</span>
            </span>
          ) : (
            <>
              <DESK_MARK.circle className="status-icon check-trigger-mark" aria-hidden />
              <span key={`${gaps}-${bump}`} className={bump > 0 ? 'check-count is-bumped' : 'check-count'}>
                {gaps > 0 ? copy.check.count(gaps) : copy.check.unparsed}
              </span>
            </>
          )}
          {allClear ? <DESK_MARK.chevronDown className="status-picker-caret" aria-hidden /> : null}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner sideOffset={8} align="end" className="overlay-positioner">
            <Popover.Popup
              className="glass-panel pop-panel check-panel rounded-card p-3 shadow-pop"
              finalFocus={() => {
                const anchor = jumpRef.current
                jumpRef.current = ''
                if (!anchor) return true
                onJump?.(anchor)
                return false
              }}
            >
              <Popover.Title className="m-0 text-sm font-medium">
                {allClear ? copy.check.allClearHint : copy.check.title}
              </Popover.Title>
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
                                <DESK_MARK.chevronRight className="size-3.5" aria-hidden />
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
      <span className="sr-only" role="status" aria-live="polite">
        {allClear ? copy.check.allClearAnnounce(items.length) : ''}
      </span>
      {celebrating && burst ? <Celebration key={burst.key} origin={burst.origin} /> : null}
    </>
  )
}
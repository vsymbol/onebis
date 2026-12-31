import { Select } from '@base-ui/react/select'
import { DESK_MARK } from './deskMarks.tsx'
import { startTransition, useEffect, useId, useOptimistic, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { isModifiedClick } from './LeaveDirty.tsx'
import { STAGES, type Stage } from '../../../src/core/status.ts'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { allowsStage } from '../../../src/core/status.ts'
import { keepKit, listStageHref } from '../lib/queueAttention.ts'
import { statusBadgeClass, statusLabel, statusPickerClass } from '../lib/labels.ts'
import { useCopy } from '../lib/locale.tsx'
import { nudgeElement } from '../lib/motion.ts'
import { controlMotion } from '../ui/Button'
import { cn } from '../ui/cn'
import { Tip } from '../ui/Tooltip.tsx'
import { AllMark, DraftMark, PublishMark, ReviewMark } from './stageMarks.tsx'
import { useSegIndicator } from '../desk/useSegIndicator.ts'

function StatusIcon({ status }: { status: string }) {
  if (status === 'review') return <ReviewMark />
  if (status === 'published') return <PublishMark />
  return <DraftMark />
}

/**
 * 状态签：默认只显示阶段图标，目录栏等紧凑位置用图标表达状态；
 * `showLabel` 打开时在图标后保留可见阶段名。形状与颜色同时区分阶段，悬停气泡和读屏名称给出阶段名。
 */
export function StatusBadge({ status, showLabel = false }: { status: string; showLabel?: boolean }) {
  const text = statusLabel(status)
  const face = (
    <span
      className={statusBadgeClass(status)}
      role={showLabel ? undefined : 'img'}
      aria-label={showLabel ? undefined : text}
    >
      <StatusIcon status={status} />
      {showLabel ? <span>{text}</span> : null}
    </span>
  )
  return showLabel ? face : <Tip trigger={face}>{text}</Tip>
}

export function StatusPicker({
  value,
  onChange,
  disabled,
  statuses = STAGES,
}: {
  value: Stage
  onChange: (status: Stage) => void
  disabled?: boolean
  statuses?: readonly Stage[]
}) {
  const copy = useCopy()
  const blockedId = useId()
  // 阶段切换后让标记与文字重播一次入场（图标旋入 + 文字交叉淡入）；首次挂载不播，免得页面一打开就跳。
  const [stamp, setStamp] = useState(0)
  const prevValue = useRef(value)
  useEffect(() => {
    if (prevValue.current === value) return
    prevValue.current = value
    setStamp((n) => n + 1)
  }, [value])

  return (
    <div className="status-picker" data-edit={FIELD_ANCHOR.stage} tabIndex={-1}>
      {disabled ? (
        <StatusBadge status={value} showLabel />
      ) : (
        <Select.Root
          value={value}
          onValueChange={(next) => {
            if (!next || next === value || !allowsStage(value, next as Stage)) return
            onChange(next as Stage)
          }}
        >
          <Select.Trigger
            className={cn('status-picker-trigger transition-[background-color,color,border-color,scale]', statusPickerClass(value), controlMotion)}
            aria-label={`${copy.status.label} ${statusLabel(value)}`}
          >
            <span key={`${value}-${stamp}`} className={stamp > 0 ? 'status-picker-face is-stamping' : 'status-picker-face'}>
              <StatusIcon status={value} />
              <span>{statusLabel(value)}</span>
            </span>
            <DESK_MARK.chevronDown className="status-picker-caret" aria-hidden />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner sideOffset={6} align="start" alignItemWithTrigger={false} className="overlay-positioner">
              <Select.Popup className="menu-popup status-picker-menu">
                <Select.List
                  aria-label={copy.status.label}
                  onPointerDown={(event) => {
                    // 置灰项不派发 click；在列表容器上接住 pointerdown，给被拦下的那一项一次 160ms 轻推。
                    const target = event.target
                    if (!(target instanceof Element)) return
                    nudgeElement(target.closest('[data-disabled], [aria-disabled="true"]'), 'is-blocked')
                  }}
                >
                  {statuses.map((status) => {
                    const allowed = allowsStage(value, status)
                    return (
                      <Select.Item
                        key={status}
                        value={status}
                        disabled={!allowed}
                        title={allowed ? undefined : copy.stage.blocked}
                        aria-describedby={allowed ? undefined : blockedId}
                        className="status-picker-item menu-hit"
                      >
                        <StatusIcon status={status} />
                        <Select.ItemText>{statusLabel(status)}</Select.ItemText>
                      </Select.Item>
                    )
                  })}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      )}
      <span id={blockedId} className="sr-only">
        {copy.stage.blocked}
      </span>
    </div>
  )
}

export function StatusFilter({
  pathname,
  current,
  statuses = [...STAGES],
  hrefForStage,
  prefetchStage,
}: {
  pathname: string
  current: Stage | ''
  statuses?: readonly Stage[]
  /** 由列表层决定：换到某个筛选时应该落到哪一篇，能保留当前稿就保留。 */
  hrefForStage?: (stage: Stage | '') => string
  /** 导航提交前先把目标稿正文取进缓存，过渡结束时直接是编辑态。 */
  prefetchStage?: (stage: Stage | '') => void | Promise<unknown>
}) {
  const copy = useCopy()
  const { search } = useLocation()
  const navigate = useNavigate()
  const scrollerRef = useRef<HTMLDivElement>(null)
  // 选中态是乐观值：滑块和焦点先跟上，列表与稿件切换留在过渡里。
  const [optimistic, setOptimistic] = useOptimistic<Stage | ''>(current)
  useSegIndicator(scrollerRef, `list:${pathname}`)

  function select(event: MouseEvent<HTMLAnchorElement>, to: string, stage: Stage | '') {
    if (isModifiedClick(event)) return
    event.preventDefault()
    // 预取不等：正文取数已经开始，导航照常提交，不把反馈挡在 await 后面。
    void prefetchStage?.(stage)
    startTransition(() => {
      setOptimistic(stage)
      navigate(to)
    })
  }

  const allTo = hrefForStage?.('') ?? keepKit(pathname, search)

  return (
    <nav className="seg seg--dense seg--slider status-filter" aria-label={copy.status.label}>
      <div className="seg__scroll" ref={scrollerRef}>
        <Link
          className="seg__item"
          to={allTo}
          aria-current={!optimistic ? 'page' : undefined}
          onClick={(event) => select(event, allTo, '')}
          onPointerEnter={() => void prefetchStage?.('')}
          onFocus={() => void prefetchStage?.('')}
        >
          <AllMark />
          {copy.status.all}
        </Link>
        {statuses.map((status) => {
          const to = hrefForStage?.(status) ?? keepKit(listStageHref(pathname, status), search)
          return (
            <Link
              key={status}
              to={to}
              className="seg__item"
              aria-current={optimistic === status ? 'page' : undefined}
              onClick={(event) => select(event, to, status)}
              onPointerEnter={() => void prefetchStage?.(status)}
              onFocus={() => void prefetchStage?.(status)}
            >
              <StatusIcon status={status} />
              {statusLabel(status)}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

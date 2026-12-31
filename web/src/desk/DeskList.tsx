import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { PageError, PageLoading } from '../components/PageState.tsx'
import { setNavPrepare } from '../components/LeaveDirty.tsx'
import { StatusBadge, StatusFilter } from '../components/StatusBadge.tsx'
import { useCopy } from '../lib/locale.tsx'
import { useStudioScrollRestoration, studioScrollKey } from '../lib/scrollRestoration.ts'
import { calendarDay } from '../lib/labels.ts'
import { firstWorkRow, keepKit, matchesListStage } from '../lib/queueAttention.ts'
import { pathOnly } from '../lib/deskRouteTarget.ts'
import { STAGES, type Stage } from '../../../src/core/status.ts'
import type { DeskRow } from './useDeskListNav.ts'
import { takeJustCreated } from './justCreated.ts'
import { useRunningAiDraftKeys } from '../lib/aiDraft.ts'

/** 只替换 stage，保留 kit 和地址里的其它参数。 */
function withStage(href: string, stage: Stage | ''): string {
  const url = new URL(href, 'http://127.0.0.1')
  if (stage) url.searchParams.set('stage', stage)
  else url.searchParams.delete('stage')
  const query = url.searchParams.toString()
  return `${url.pathname}${query ? `?${query}` : ''}${url.hash}`
}

export type DeskListProps<T extends DeskRow> = {
  /** null 表示列表还没取到；空数组显示空文案。 */
  rows: readonly T[] | null
  id?: string
  stageFilter?: Stage | ''
  filterPath: string
  label: string
  href: (row: T) => string
  error?: boolean
  readErrors?: string[]
  onRetry?: () => void
  onPrefetch?: (id: string) => void | Promise<unknown>
  /** 当前稿的目录。传入时插在聚焦项下面，和列表一起滚动。 */
  outline?: ReactNode
}

/**
 * 左栏稿件列表。筛选、排序、当前项、滚动位置和频道内快捷键都在这一层。
 * 取数完成后（rows 不为 null）始终保留筛选条：无论整份列表空还是筛选结果空。
 * 当前稿的目录插在聚焦项下面。
 */
export function DeskList<T extends DeskRow>({
  rows,
  id,
  stageFilter = '',
  filterPath,
  label,
  href,
  error = false,
  readErrors = [],
  onRetry,
  onPrefetch,
  outline,
}: DeskListProps<T>) {
  const copy = useCopy()
  const { search } = useLocation()
  const scrollRef = useStudioScrollRestoration(studioScrollKey('desk-list', filterPath, stageFilter))
  const visible = useMemo(
    () => rows?.filter((row) => matchesListStage(row.stage, stageFilter)) ?? [],
    [rows, stageFilter],
  )
  const activeId = id ?? ''
  const activeRow = id ? rows?.find((row) => row.id === id) : undefined
  const runningKeys = useRunningAiDraftKeys()
  const listChannel = filterPath.split('/').filter(Boolean)[0] ?? ''
  // 新建稿件后第一份取回的列表里，把刚创建的那一行展开一次（350ms standard spatial）。
  const [justCreated, setJustCreated] = useState<string | null>(null)
  const justTimer = useRef<number | null>(null)
  useEffect(() => {
    const created = takeJustCreated()
    if (!created) return
    setJustCreated(created)
    if (justTimer.current) window.clearTimeout(justTimer.current)
    justTimer.current = window.setTimeout(() => setJustCreated(null), 1200)
  }, [rows])
  useEffect(() => () => {
    if (justTimer.current) window.clearTimeout(justTimer.current)
  }, [])
  // 换筛选时维持当前稿件不变：只换 query 里的 stage，不换 pathname 里的 id。
  // 当前稿件即便不属于新筛选，中栏和右栏仍留在原地；左栏变成只显示新筛选的稿件。
  // 没有选中稿时用列表路径，由 useOpenFirstRow 负责后续自动打开第一篇。
  const hrefForStage = (stage: Stage | '') => {
    const base = activeRow ? href(activeRow) : filterPath
    return keepKit(withStage(base, stage), search)
  }
  const prefetchStage = (_stage: Stage | '') => {
    if (!onPrefetch || !id) return
    return onPrefetch(id)
  }
  // 列表一渲染就把各筛选项的首篇正文取进缓存，切筛选时直接有内容可保活。
  const prefetched = useRef(new Set<string>())
  const prefetchStageFirsts = useEffectEvent(() => {
    if (!onPrefetch || !rows?.length) return
    for (const stage of ['', ...STAGES] as const) {
      const row = firstWorkRow(rows, stage)
      if (!row || prefetched.current.has(row.id)) continue
      prefetched.current.add(row.id)
      void onPrefetch(row.id)
    }
  })
  useEffect(() => {
    prefetchStageFirsts()
  }, [rows])
  // 同频道换稿在视图过渡启动前先取正文，新快照直接是编辑态。
  useEffect(() => {
    if (!onPrefetch) return
    const targets = new Map<string, string>()
    for (const row of visible) targets.set(pathOnly(keepKit(href(row), search)), row.id)
    setNavPrepare((to) => {
      const rowId = targets.get(pathOnly(to))
      return rowId ? onPrefetch(rowId) : undefined
    })
    return () => setNavPrepare(null)
  }, [visible, onPrefetch, href, search])
  const lastOutline = useRef<{ id: string; element: ReactNode } | null>(null)
  const [closing, setClosing] = useState<{ id: string; element: ReactNode } | null>(null)

  // 换稿时目录按网格行高展开和收起，下方稿件跟着变高，不再先挂载再硬推。
  useLayoutEffect(() => {
    const last = lastOutline.current
    if (last && last.id !== activeId) {
      setClosing(last)
      lastOutline.current = null
    }
    if (activeId && outline) lastOutline.current = { id: activeId, element: outline }
  }, [activeId, outline])

  useEffect(() => {
    if (!closing) return
    const timer = window.setTimeout(() => setClosing(null), 280)
    return () => window.clearTimeout(timer)
  }, [closing])

  // 从链接或今日页直接打开某篇时，让左栏把当前项带到可见范围。
  useEffect(() => {
    const root = scrollRef.current
    if (!root) return
    const active = root.querySelector<HTMLElement>('a[data-doc-link][aria-current="page"]')
    if (!active) return
    const box = active.getBoundingClientRect()
    const view = root.getBoundingClientRect()
    if (box.top < view.top || box.bottom > view.bottom) active.scrollIntoView({ block: 'nearest' })
  }, [id, scrollRef])

  // rows !== null 说明取数已完成（不管是空数组还是有稿件）；此时才渲染筛选条。
  const loaded = rows !== null
  const listEmpty = loaded && visible.length === 0

  return (
    <div className="pane-list-scroll scroll-fade-y" ref={scrollRef} role="region" aria-label={label}>
      {loaded ? (
        <StatusFilter
          pathname={filterPath}
          current={stageFilter}
          hrefForStage={hrefForStage}
          prefetchStage={prefetchStage}
        />
      ) : null}
      {error ? <PageError onRetry={onRetry} /> : null}
      {readErrors.length > 0 ? (
        <div className="m-3 rounded-md border border-danger/30 bg-danger/5 p-3 text-xs text-danger" role="alert">
          {readErrors.map((message) => <p key={message} className="m-0 whitespace-pre-wrap break-words">{message}</p>)}
        </div>
      ) : null}
      {!loaded && !error ? <PageLoading /> : null}
      {visible.length > 0 ? (
        <ul className="pick-list" aria-label={label}>
          {visible.map((row) => (
            <li
              key={row.id}
              data-list-row={row.id}
              className={justCreated === row.id ? 'is-just-created' : undefined}
              onAnimationEnd={(event) => {
                if (event.target === event.currentTarget && justCreated === row.id) setJustCreated(null)
              }}
            >
              <Link
                to={keepKit(href(row), search)}
                data-doc-link=""
                aria-current={id === row.id ? 'page' : undefined}
                className={runningKeys.includes(`${listChannel}/${row.id}`) ? 'is-ai-drafting' : undefined}
                onMouseEnter={() => onPrefetch?.(row.id)}
                onFocus={() => onPrefetch?.(row.id)}
              >
                <span className="pick-name">{row.title}</span>
                <span className="pick-meta">
                  <span className="pick-meta-main">
                    <time dateTime={row.updatedAt}>{calendarDay(row.updatedAt)}</time>
                  </span>
                  <StatusBadge status={row.stage} />
                </span>
              </Link>
              <div className={id === row.id ? 'pick-outline-drawer is-open' : 'pick-outline-drawer'}>
                <div className="pick-outline-inner">
                  {id === row.id ? outline : closing?.id === row.id ? closing.element : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {listEmpty ? <p className="list-empty">{copy.home.empty}</p> : null}
    </div>
  )
}

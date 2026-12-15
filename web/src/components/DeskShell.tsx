import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
import { CommandPalette } from './CommandPalette.tsx'
import { SearchOverlay } from './SearchOverlay.tsx'
import { DeskLeaveGate } from './LeaveDirty.tsx'
import { isTypingTarget } from '../lib/listKeys.ts'
import { restoreListWidth, restorePreviewWidth } from '../lib/listWidth.ts'
import { StudioEvents, useProgress } from '../lib/events.tsx'
import { queueQuery } from '../lib/query.ts'
import { ShortcutsDialog } from './ShortcutsDialog.tsx'
import { Sidebar } from './Sidebar.tsx'
import { emitFindOpen } from '../lib/findBar.ts'
import { useCopy } from '../lib/locale.tsx'
import { isStudioModalOpen } from '../lib/modalOpen.ts'
import { cn } from '../ui/cn'

const SIDEBAR_KEY = 'studio-sidebar'

/** 侧栏收起看的是正文栏宽度。页头铺到预览上时，稿纸外框比正文栏宽。 */
function writingColumn(root: ParentNode): HTMLElement | null {
  const column = root.querySelector('.ship-column')
  if (column instanceof HTMLElement) return column
  const doc = root.querySelector('.pane-doc')
  return doc instanceof HTMLElement ? doc : null
}

function readSidebar(): 'open' | 'collapsed' {
  return localStorage.getItem(SIDEBAR_KEY) === 'collapsed' ? 'collapsed' : 'open'
}

function narrowMedia(): MediaQueryList {
  const width = getComputedStyle(document.documentElement).getPropertyValue('--breakpoint-lg').trim()
  return window.matchMedia(`(max-width: ${width})`)
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => narrowMedia().matches)
  useEffect(() => {
    const query = narrowMedia()
    const onChange = () => setNarrow(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return narrow
}

export function DeskShell({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const queue = useQuery(queueQuery)
  const progress = useProgress()
  const copy = useCopy()
  const narrow = useNarrow()
  const [stored, setStored] = useState(readSidebar)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [dimOther, setDimOther] = useState(true)
  const [typewriter, setTypewriter] = useState(false)
  const lastEsc = useRef(0)
  const [paperNarrow, setPaperNarrow] = useState(false)
  const [forcedOpen, setForcedOpen] = useState(false)
  /** 首屏第一次判断稿纸宽度时直接落位，不重放开合动画。 */
  const [insetSnap, setInsetSnap] = useState(true)
  const snapDone = useRef(false)
  const paperNarrowRef = useRef(false)
  const deskRef = useRef<HTMLDivElement>(null)
  const collapsed = narrow || (paperNarrow ? !forcedOpen : stored === 'collapsed')
  const skipQueueRefresh = useRef(true)
  const channel = location.pathname.split('/')[1] || 'today'

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`studio-focus-${channel}`)
      const parsed = raw ? (JSON.parse(raw) as { dim?: boolean; typewriter?: boolean }) : null
      setDimOther(parsed?.dim !== false)
      setTypewriter(parsed?.typewriter === true)
    } catch {
      setDimOther(true)
      setTypewriter(false)
    }
  }, [channel])

  useEffect(() => {
    if (!focusMode) return
    try {
      localStorage.setItem(`studio-focus-${channel}`, JSON.stringify({ dim: dimOther, typewriter }))
    } catch {
      // 记不住开关不影响写作。
    }
  }, [channel, dimOther, focusMode, typewriter])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.isComposing) return
      const mod = event.metaKey || event.ctrlKey
      if (mod && event.key === ',') {
        event.preventDefault()
        navigate('/settings')
        return
      }
      if (mod && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        if (event.shiftKey) setSearchOpen(true)
        else if (event.altKey) emitFindOpen({ replace: true })
        else emitFindOpen()
        return
      }
      if (event.key !== 'Escape' || !focusMode) return
      if (document.querySelector('.find-bar') || isStudioModalOpen()) return
      const now = Date.now()
      if (now - lastEsc.current < 700) {
        event.preventDefault()
        lastEsc.current = 0
        setFocusMode(false)
      } else {
        lastEsc.current = now
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focusMode, navigate])

  useEffect(() => {
    function onDesk(event: Event) {
      const action = (event as CustomEvent<string>).detail
      if (action === 'focus') setFocusMode((value) => !value)
      else if (action === 'find') emitFindOpen()
      else if (action === 'search') setSearchOpen(true)
    }
    window.addEventListener('studio-desk', onDesk)
    return () => window.removeEventListener('studio-desk', onDesk)
  }, [])

  useEffect(() => {
    if (!focusMode || !typewriter) return
    const desk = deskRef.current
    if (!desk) return
    let frame = 0
    const keep = () => {
      frame = 0
      const active = document.activeElement
      if (!(active instanceof HTMLElement) || !active.closest('.ship-scroll')) return
      const rect = active.getBoundingClientRect()
      const height = window.innerHeight
      if (rect.bottom > height * 0.72 || rect.top < height * 0.28) {
        active.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(keep)
    }
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('.ship-scroll')) schedule()
    }
    desk.addEventListener('focusin', onFocus)
    document.addEventListener('selectionchange', schedule)
    return () => {
      desk.removeEventListener('focusin', onFocus)
      document.removeEventListener('selectionchange', schedule)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [focusMode, typewriter])

  useEffect(() => {
    restoreListWidth()
    restorePreviewWidth()
  }, [])

  useLayoutEffect(() => {
    const desk = deskRef.current
    if (!desk) return
    const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize)
    const length = (name: string) => {
      const raw = getComputedStyle(desk).getPropertyValue(name).trim()
      if (raw.endsWith('rem')) return parseFloat(raw) * rootSize
      return parseFloat(raw)
    }
    const rawDelta = length('--spacing-sidebar') - length('--spacing-sidebar-collapsed')
    const delta = Number.isFinite(rawDelta) && rawDelta > 0 ? rawDelta : 144
    let widths: ResizeObserver | null = null
    // 布局阶段直接调用时不能 flushSync：那会在 React 提交过程中再次同步渲染。
    // 只有 ResizeObserver 回调（在渲染步骤里、React 已退出）才强制同帧落位。
    const measure = (paper: HTMLElement, immediate: boolean) => {
      // 预览轨道还在弹簧过渡时，中栏宽度读到的是中间值。
      // 按目标轨道宽度补回终值，侧栏收放在点按那一刻就定下来，和预览走同一条时间线。
      const panes = desk.querySelector('.panes')
      let previewAdjust = 0
      if (panes instanceof HTMLElement) {
        const raw = getComputedStyle(panes).getPropertyValue('--active-preview-width').trim()
        const previewNow = raw.endsWith('rem') ? parseFloat(raw) * rootSize : parseFloat(raw)
        const previewOpenWidth = length('--spacing-preview')
        const previewTarget = panes.classList.contains('is-preview-closed') ? 0 : previewOpenWidth
        if (Number.isFinite(previewNow) && Number.isFinite(previewTarget)) previewAdjust = previewNow - previewTarget
      }
      const measured = paper.getBoundingClientRect().width + previewAdjust
      if (measured <= 0) return
      // 侧栏自身还在过渡时同理，按目标档补回落定后的稿纸宽度，避免过渡中途把侧栏又收起。
      const used = length('--desk-inset')
      const open = length('--spacing-sidebar')
      const target = desk.classList.contains('is-collapsed') ? open - delta : open
      const settled = Number.isFinite(used) && Number.isFinite(target) ? measured + used - target : measured
      const collapsedWidth = desk.classList.contains('is-collapsed') ? settled : settled + delta
      const apply = () => {
        const next = paperNarrowRef.current ? collapsedWidth < 744 : settled < 600
        if (!snapDone.current && next !== paperNarrowRef.current) {
          snapDone.current = true
          requestAnimationFrame(() => setInsetSnap(false))
        }
        paperNarrowRef.current = next
        setPaperNarrow(next)
      }
      // 自动收放与预览开合同帧起步，中栏不会先画一帧旧状态再跳。
      if (immediate) flushSync(apply)
      else apply()
    }
    const watch = (paper: HTMLElement) => {
      widths?.disconnect()
      widths = new ResizeObserver(() => {
        if (!paper.isConnected) {
          const next = writingColumn(desk)
          if (next instanceof HTMLElement && next.isConnected) {
            watch(next)
            measure(next, false)
          }
          return
        }
        measure(paper, true)
      })
      widths.observe(paper)
      measure(paper, false)
    }
    // 预览开关只改 .panes 的类名。类名变化在微任务里就能读到，
    // 比下一帧的 ResizeObserver 更早，侧栏能和中栏在同一个过渡起点收放。
    let previewWasClosed: boolean | null = null
    const previews = new MutationObserver(() => {
      const panes = desk.querySelector('.panes')
      if (!(panes instanceof HTMLElement)) return
      const closed = panes.classList.contains('is-preview-closed')
      if (closed === previewWasClosed) return
      previewWasClosed = closed
      const paper = writingColumn(desk)
      if (paper instanceof HTMLElement) measure(paper, true)
    })
    const paper = writingColumn(desk)
    if (paper instanceof HTMLElement) watch(paper)
    else setPaperNarrow(false)
    const panes = desk.querySelector('.panes')
    previewWasClosed = panes instanceof HTMLElement ? panes.classList.contains('is-preview-closed') : null
    previews.observe(desk, { attributes: true, subtree: true, attributeFilter: ['class'] })
    return () => {
      widths?.disconnect()
      previews.disconnect()
    }
  }, [location.pathname])

  useEffect(() => {
    if (!paperNarrow) setForcedOpen(false)
  }, [paperNarrow])

  // 首屏迟迟没有稿纸可量时也要放开直接落位，避免用户手动开合丢失动画。
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (snapDone.current) return
      snapDone.current = true
      setInsetSnap(false)
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (skipQueueRefresh.current) {
      skipQueueRefresh.current = false
      return
    }
    void queryClient.invalidateQueries({ queryKey: queueQuery.queryKey })
  }, [location.pathname, queryClient])

  const toggleSidebar = useCallback(() => {
    if (narrow) return
    if (paperNarrow) {
      setForcedOpen((current) => !current)
      return
    }
    setStored((current) => {
      const next = current === 'open' ? 'collapsed' : 'open'
      localStorage.setItem(SIDEBAR_KEY, next)
      return next
    })
  }, [narrow, paperNarrow])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== '\\' || !(event.metaKey || event.ctrlKey) || event.altKey) return
      if (isTypingTarget(event.target)) return
      event.preventDefault()
      toggleSidebar()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleSidebar])

  return (
    <DeskLeaveGate>
      <div
        className={cn(
          'desk',
          collapsed && 'is-collapsed',
          insetSnap && 'is-inset-snap',
          focusMode && 'is-focus',
          focusMode && dimOther && 'is-dim',
          focusMode && typewriter && 'is-typewriter',
        )}
        ref={deskRef}
      >
        <Sidebar
          collapsed={collapsed}
          canToggle={!narrow}
          queue={queue.data ?? null}
          onToggle={toggleSidebar}
          onShortcuts={() => setShortcutsOpen(true)}
        />
        <div className="desk-main">
          {progress ? <p role="status">{progress}</p> : null}
          {children}
        </div>
        <StudioEvents />
        <CommandPalette queue={queue.data ?? null} />
        <SearchOverlay open={searchOpen} onOpenChange={setSearchOpen} />
        <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
        {focusMode ? (
          <div className="focus-bar" role="toolbar" aria-label={copy.focus.title}>
            <span className="focus-bar-label">{copy.focus.title}</span>
            <button
              type="button"
              className="focus-bar-toggle"
              aria-pressed={dimOther}
              onClick={() => setDimOther((value) => !value)}
            >
              {copy.focus.dim}
            </button>
            <button
              type="button"
              className="focus-bar-toggle"
              aria-pressed={typewriter}
              onClick={() => setTypewriter((value) => !value)}
            >
              {copy.focus.typewriter}
            </button>
            <button type="button" className="focus-bar-exit" onClick={() => setFocusMode(false)}>
              {copy.focus.exit}
              <span className="focus-bar-hint">{copy.focus.exitHint}</span>
            </button>
          </div>
        ) : null}
      </div>
    </DeskLeaveGate>
  )
}

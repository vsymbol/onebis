import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
import { CommandPalette } from './CommandPalette.tsx'
import { SearchOverlay } from './SearchOverlay.tsx'
import { DeskLeaveGate } from './LeaveDirty.tsx'
import { LaunchWelcome, launchWelcomeEnabled } from './LaunchWelcome.tsx'
import { isTypingTarget } from '../lib/listKeys.ts'
import { restoreListWidth, restorePreviewWidth } from '../lib/listWidth.ts'
import { StudioEvents, useProgress } from '../lib/events.tsx'
import { queueQuery } from '../lib/query.ts'
import { ShortcutsDialog } from './ShortcutsDialog.tsx'
import { Sidebar } from './Sidebar.tsx'
import { emitFindOpen } from '../lib/findBar.ts'
import { setFocusMode, toggleFocusMode, useFocusMode } from '../lib/focusMode.ts'
import { isStudioModalOpen } from '../lib/modalOpen.ts'
import { cn } from '../ui/cn'

const SIDEBAR_KEY = 'studio-sidebar'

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
  const queue = useQuery(queueQuery)
  const progress = useProgress()
  const narrow = useNarrow()
  const [stored, setStored] = useState(readSidebar)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  /** 文档完整加载后的启动欢迎层：只在本次挂载里播一次，站内切换不重播。 */
  const [launching, setLaunching] = useState(launchWelcomeEnabled)
  const focusMode = useFocusMode()
  const [autoCollapsed, setAutoCollapsed] = useState(false)
  const [forcedOpen, setForcedOpen] = useState(false)
  /** 首屏第一次判断正文栏宽度时直接落位，不重放开合动画。 */
  const [insetSnap, setInsetSnap] = useState(true)
  const snapDone = useRef(false)
  const autoCollapsedRef = useRef(false)
  const deskRef = useRef<HTMLDivElement>(null)
  const collapsed = narrow || (autoCollapsed ? !forcedOpen : stored === 'collapsed')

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
      // 查找条、对话弹层自己处理 Esc；其余情况按一次 Esc 直接退出专注。
      if (document.querySelector('.find-bar') || isStudioModalOpen()) return
      event.preventDefault()
      setFocusMode(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focusMode, navigate])

  useEffect(() => {
    function onDesk(event: Event) {
      const action = (event as CustomEvent<string>).detail
      if (action === 'focus') toggleFocusMode()
      else if (action === 'find') emitFindOpen()
      else if (action === 'search') setSearchOpen(true)
    }
    window.addEventListener('studio-desk', onDesk)
    return () => window.removeEventListener('studio-desk', onDesk)
  }, [])

  useEffect(() => {
    restoreListWidth()
    restorePreviewWidth()
  }, [])

  useEffect(() => () => setFocusMode(false), [])

  // 自动收起条件只看容器和预览：预览打开且四栏并排不下（展开侧栏等价宽度窄于 --container-panes），
  // 先让平台栏退成图标轨；再窄由样式把预览变浮层、目录变抽屉。容器宽度用 border-box 观察，
  // 侧栏过渡和开合都不改变它，所以不用再补过渡中间值，也不改写用户存下来的侧栏偏好。
  useLayoutEffect(() => {
    const desk = deskRef.current
    const main = desk?.querySelector<HTMLElement>('.desk-main')
    if (!desk || !main) return
    const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize)
    const length = (name: string) => {
      const raw = getComputedStyle(desk).getPropertyValue(name).trim()
      return raw.endsWith('rem') ? parseFloat(raw) * rootSize : parseFloat(raw)
    }
    const open = length('--spacing-sidebar')
    const panesFloor = length('--container-panes')
    const previewState = (): boolean | null => {
      const panes = desk.querySelector('.panes')
      if (!(panes instanceof HTMLElement)) return null
      return !panes.classList.contains('panes-stage') && !panes.classList.contains('is-preview-closed')
    }
    const measure = (immediate: boolean) => {
      const next = previewState() === true && Number.isFinite(open) && main.clientWidth - open < panesFloor
      if (!snapDone.current && next !== autoCollapsedRef.current) {
        snapDone.current = true
        requestAnimationFrame(() => setInsetSnap(false))
      }
      autoCollapsedRef.current = next
      // 自动收放与预览开合同帧起步，中栏不会先画一帧旧状态再跳。
      if (immediate) flushSync(() => setAutoCollapsed(next))
      else setAutoCollapsed(next)
    }
    // 预览开关只改 .panes 的类名；把量尺寸挂在类名结果变化上，无关类名变化不触发重排。
    let previewWasOpen = previewState()
    const previews = new MutationObserver(() => {
      const openNow = previewState()
      if (openNow === previewWasOpen) return
      previewWasOpen = openNow
      measure(true)
    })
    previews.observe(desk, { attributes: true, childList: true, subtree: true, attributeFilter: ['class'] })
    const sizes = new ResizeObserver(() => measure(true))
    sizes.observe(main, { box: 'border-box' })
    measure(false)
    return () => {
      previews.disconnect()
      sizes.disconnect()
    }
  }, [location.pathname])

  useEffect(() => {
    if (!autoCollapsed) setForcedOpen(false)
  }, [autoCollapsed])

  // 首屏迟迟没有正文栏可量时也要放开直接落位，避免用户手动开合丢失动画。
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (snapDone.current) return
      snapDone.current = true
      setInsetSnap(false)
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [])

  const toggleSidebar = useCallback(() => {
    if (narrow) return
    if (autoCollapsed) {
      setForcedOpen((current) => !current)
      return
    }
    setStored((current) => {
      const next = current === 'open' ? 'collapsed' : 'open'
      localStorage.setItem(SIDEBAR_KEY, next)
      return next
    })
  }, [narrow, autoCollapsed])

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
          launching && 'is-launching',
          collapsed && 'is-collapsed',
          insetSnap && 'is-inset-snap',
          focusMode && 'is-focus',
        )}
        ref={deskRef}
      >
        <div className="desk-titlebar-drag" aria-hidden />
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
      </div>
      {launching ? <LaunchWelcome onDone={() => setLaunching(false)} /> : null}
    </DeskLeaveGate>
  )
}

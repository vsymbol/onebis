import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { NavLink, useLocation } from 'react-router'
import { ArrowUpRight, Keyboard, Settings } from 'lucide-react'
import { ChannelMark } from './channelMark.tsx'
import { Wordmark } from './Wordmark.tsx'
import { DESK_MARK } from './deskMarks.tsx'
import type { QueuePayload } from '../lib/http.ts'
import { AiChip } from './AiChip.tsx'
import { LocaleChip } from './LocaleChip.tsx'
import { SchemeChip } from './SchemeChip.tsx'
import { defaultPlatformRail, MANUSCRIPT_KINDS } from '../../../src/core/manuscript.ts'
import { queueCountFor, railNavGroups, visibleRailItems, type RailGroup } from '../lib/queueAttention.ts'
import { useCopy, useLocale } from '../lib/locale.tsx'
import { cssEasing, cssTimeMs, prefersReducedMotion } from '../lib/motion.ts'
import { settingsQuery } from '../lib/query.ts'
import {
  getPendingDeskNav,
  pathOnly,
  resolveDeskTarget,
  setPendingDeskNav,
  subscribePendingDeskNav,
} from '../lib/deskRouteTarget.ts'
import { useRunningAiDraftChannels } from '../lib/aiDraft.ts'
import { cn } from '../ui/cn'

const fallbackRail = defaultPlatformRail()

function NavGroups({
  groups,
  queue,
}: {
  groups: RailGroup[]
  queue: QueuePayload | null
}) {
  const runningChannels = useRunningAiDraftChannels()
  const prefetchTimer = useRef<number | undefined>(undefined)
  const cancelPrefetch = () => window.clearTimeout(prefetchTimer.current)
  // 鼠标停靠或键盘聚焦平台入口时先取好列表和首篇，点击后直接进过渡，不再等网络。
  const schedulePrefetch = (to: string) => {
    cancelPrefetch()
    prefetchTimer.current = window.setTimeout(() => {
      void resolveDeskTarget(to)
    }, 60)
  }
  useEffect(() => () => window.clearTimeout(prefetchTimer.current), [])
  return groups.map((group) => {
    const kind = (MANUSCRIPT_KINDS as readonly string[]).includes(group.id)
    return (
      <div key={group.id} className={cn('flex flex-col gap-0.5', kind && 'desk-nav-kind')}>
        {group.title ? (
          <p className="desk-nav-kind__title">{group.title}</p>
        ) : null}
        {group.items.map((item) => {
          const count = queueCountFor(queue, item.to)
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={cn('desk-sidebar-link', runningChannels.includes(item.channel) && 'is-ai-drafting')}
              onPointerEnter={(event) => {
                if (event.pointerType !== 'touch') schedulePrefetch(item.to)
              }}
              onPointerLeave={cancelPrefetch}
              onFocus={() => schedulePrefetch(item.to)}
              onBlur={cancelPrefetch}
            >
              <span className="desk-rail-slot">
                <ChannelMark channel={item.channel} size="rail" />
              </span>
              <span className="desk-sidebar-link__label" data-label={item.label}>
                <span className="truncate">{item.label}</span>
              </span>
              <span className="desk-sidebar-link__tail">
                {count > 0 ? (
                  <span className="desk-sidebar-link__count" data-count={count}>
                    <span>{count}</span>
                  </span>
                ) : null}
                <ArrowUpRight className="desk-sidebar-link__go" aria-hidden />
              </span>
            </NavLink>
          )
        })}
      </div>
    )
  })
}

export function Sidebar({
  collapsed,
  canToggle,
  queue,
  onToggle,
  onShortcuts,
}: {
  collapsed: boolean
  canToggle: boolean
  queue: QueuePayload | null
  onToggle: () => void
  onShortcuts: () => void
}) {
  const copy = useCopy()
  const { locale } = useLocale()
  const settings = useQuery(settingsQuery)
  const platformRail = settings.data?.platformRail ?? fallbackRail
  const nav = railNavGroups(visibleRailItems(locale, platformRail), copy.manuscript)
  const sidebarLabel = collapsed ? copy.expandSidebar : copy.collapseSidebar
  const { pathname } = useLocation()
  const pendingNav = useSyncExternalStore(subscribePendingDeskNav, getPendingDeskNav)
  const navRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const pillTarget = useRef<HTMLElement | null>(null)
  const pillSeen = useRef(false)
  const spot = useRef<{ x: number; y: number; hit: HTMLElement | null; raf: number }>({ x: 0, y: 0, hit: null, raf: 0 })
  const flip = useRef<{ rail: boolean; dock: number; boxes: Map<Element, DOMRect> } | null>(null)
  const flipAnims = useRef<Animation[]>([])
  const [hoverPreview, setHoverPreview] = useState(false)
  const [focusPreview, setFocusPreview] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const suppressHover = useRef(false)
  const previewOpen = collapsed && canToggle && (hoverPreview || focusPreview || menuOpen)
  const railCollapsed = collapsed && !previewOpen

  useEffect(() => {
    setHoverPreview(false)
    setFocusPreview(false)
    if (!collapsed) suppressHover.current = false
  }, [collapsed])

  useEffect(() => () => {
    cancelAnimationFrame(spot.current.raf)
    flipAnims.current.forEach((animation) => animation.cancel())
  }, [])

  // 悬停高光跟随光标：每帧最多写一次行内的 --mx / --my，::before 里的径向高光按这两个坐标就位。
  function paintSpot() {
    spot.current.raf = 0
    const hit = spot.current.hit
    if (!hit || !navRef.current?.contains(hit)) return
    const rect = hit.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    hit.style.setProperty('--mx', `${(((spot.current.x - rect.left) / rect.width) * 100).toFixed(1)}%`)
    hit.style.setProperty('--my', `${(((spot.current.y - rect.top) / rect.height) * 100).toFixed(1)}%`)
  }

  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    if (!collapsed) {
      // 鼠标还停在栏内时，刚收起不要立刻被 hover 重新展开；移出后恢复。
      // 键盘激活时指针可能本就在栏外，不能让下一次进入也被挡掉。
      suppressHover.current = event.detail > 0
    } else {
      suppressHover.current = false
    }
    setHoverPreview(false)
    setFocusPreview(false)
    onToggle()
  }

  // 固定高度的模糊带只在对应一侧还有隐藏内容时出现；列表未溢出时两侧都不显示。
  useLayoutEffect(() => {
    const list = listRef.current
    const scroll = scrollRef.current
    if (!list || !scroll) return
    const sync = () => {
      const remaining = scroll.scrollHeight - scroll.clientHeight
      list.toggleAttribute('data-edge-top', remaining > 1 && scroll.scrollTop > 1)
      list.toggleAttribute('data-edge-bottom', remaining > 1 && scroll.scrollTop < remaining - 1)
    }
    sync()
    scroll.addEventListener('scroll', sync, { passive: true })
    const observer = new ResizeObserver(sync)
    observer.observe(scroll)
    return () => {
      scroll.removeEventListener('scroll', sync)
      observer.disconnect()
    }
  }, [locale, platformRail])

  // 展开/收起（含悬停预览）时底栏在横排与竖排间切换：提交后让底栏高度平滑变化，列表底边随之一同滑动；
  // 底栏内容贴底，新位置在提交瞬间就能量到，工具按旧位置做 FLIP 滑过去而不是瞬移。
  useLayoutEffect(() => {
    const root = navRef.current
    const dock = root?.querySelector<HTMLElement>('.desk-side-dock')
    if (!root || !dock) return
    const prev = flip.current
    const changed = prev !== null && prev.rail !== railCollapsed
    const running = changed && flipAnims.current.length > 0
    const measure = () => new Map(
      [...root.querySelectorAll<Element>('.desk-side-dock .desk-sidebar-link, .desk-side-dock .desk-side-chip, .desk-side-dock .desk-side-tools__divider')]
        .map((el) => [el, el.getBoundingClientRect()]),
    )
    // 过渡中反向时，从当前视觉位置接着走，不跳回上一段的目标端点。
    const fromDock = running ? dock.getBoundingClientRect().height : prev?.dock
    const fromBoxes = running ? measure() : prev?.boxes
    if (changed) flipAnims.current.forEach((animation) => animation.cancel())
    flipAnims.current = []
    const boxes = measure()
    const height = dock.getBoundingClientRect().height
    flip.current = { rail: railCollapsed, dock: height, boxes }
    if (!changed || !prev || prefersReducedMotion() || fromDock === undefined) return
    const duration = cssTimeMs('--duration-panel', 240)
    const easing = cssEasing('--ease-eff-default', 'cubic-bezier(0.34, 0.8, 0.34, 1)')
    flipAnims.current.push(dock.animate([{ height: `${fromDock}px` }, { height: `${height}px` }], { duration, easing }))
    for (const [el, rect] of boxes) {
      const before = fromBoxes?.get(el)
      if (!before) continue
      const x = before.left - rect.left
      const y = before.top - rect.top
      if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) continue
      flipAnims.current.push(el.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], { duration, easing }))
    }
  }, [railCollapsed, locale, platformRail])

  // 新页面落地后收起提前点亮的选中态；导航没发生时 2 秒后自动收回，不把胶囊留在错误的一行。
  useEffect(() => {
    if (!pendingNav) return
    const target = pathOnly(pendingNav)
    if (pathname === target || pathname.startsWith(`${target}/`)) {
      setPendingDeskNav(null)
      return
    }
    const timer = window.setTimeout(() => setPendingDeskNav(null), 2000)
    return () => window.clearTimeout(timer)
  }, [pathname, pendingNav])

  // 当前项的选中底是一块独立填充，只上下移动，导航行本身不动；换到新的一项时让它的图标轻弹一下。
  useLayoutEffect(() => {
    const scroll = scrollRef.current
    const pill = pillRef.current
    if (!scroll || !pill) return
    const pendingChannel = pendingNav.split('/').filter(Boolean)[0]
    const pendingLink = pendingChannel
      ? scroll.querySelector<HTMLElement>(`.desk-sidebar-link[href="/${pendingChannel}"]`)
      : null
    const current = pendingLink ?? scroll.querySelector<HTMLElement>('.desk-sidebar-link[aria-current="page"]')
    if (!current) {
      pill.dataset.visible = 'false'
      pillTarget.current = null
      pillSeen.current = true
      return
    }
    if (pill.dataset.ready !== 'true') pill.style.transition = 'none'
    pill.style.transform = `translateY(${current.offsetTop}px)`
    pill.style.height = `${current.offsetHeight}px`
    pill.dataset.visible = 'true'
    if (pill.dataset.ready !== 'true') {
      requestAnimationFrame(() => {
        pill.style.transition = ''
        pill.dataset.ready = 'true'
      })
    }
    if (pillSeen.current && pillTarget.current !== current && !prefersReducedMotion()) {
      current.querySelector('.desk-rail-slot')?.animate(
        [{ transform: 'scale(1.04)' }, { transform: 'scale(1.13)', offset: 0.4 }, { transform: 'scale(1)' }],
        { duration: cssTimeMs('--duration-exp-fast', 350), easing: cssEasing('--ease-effect', 'cubic-bezier(0.22, 1, 0.36, 1)') },
      )
    }
    pillSeen.current = true
    pillTarget.current = current
  }, [pathname, pendingNav, railCollapsed, locale, platformRail])

  return (
    <nav
      ref={navRef}
      aria-label={copy.nav}
      className="desk-sidebar min-h-0"
      data-rail-collapsed={railCollapsed ? '' : undefined}
      data-preview-open={previewOpen ? '' : undefined}
      onPointerMove={(event) => {
        if (event.pointerType !== 'mouse') return
        const hit = event.target instanceof Element
          ? event.target.closest<HTMLElement>('.desk-sidebar-link, .desk-side-chip, .desk-sidebar-toggle')
          : null
        if (!hit || !navRef.current?.contains(hit)) {
          spot.current.hit = null
          return
        }
        spot.current.x = event.clientX
        spot.current.y = event.clientY
        spot.current.hit = hit
        if (!spot.current.raf) spot.current.raf = requestAnimationFrame(paintSpot)
      }}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'mouse' || !collapsed || !canToggle || suppressHover.current) return
        setHoverPreview(true)
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== 'mouse') return
        if (spot.current.raf) {
          cancelAnimationFrame(spot.current.raf)
          spot.current.raf = 0
        }
        spot.current.hit = null
        suppressHover.current = false
        setHoverPreview(false)
      }}
      onFocusCapture={(event) => {
        if (collapsed && event.target instanceof HTMLElement && event.target.matches(':focus-visible')) {
          setFocusPreview(true)
        }
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusPreview(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && previewOpen && !menuOpen) {
          setHoverPreview(false)
          setFocusPreview(false)
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        }
      }}
    >
      <div className="desk-sidebar-brand">
        <NavLink to="/" end className="desk-sidebar-link desk-sidebar-brand-link" aria-label={copy.appTitle}>
          <img className="desk-sidebar-logo" src="/app-icon.png" width={24} height={24} alt="" />
          <Wordmark className="desk-sidebar-wordmark" />
        </NavLink>
        {canToggle ? (
          <button
            type="button"
            className="desk-sidebar-toggle"
            aria-label={sidebarLabel}
            aria-expanded={!collapsed}
            title={sidebarLabel}
            onClick={toggle}
          >
            <DESK_MARK.panelPlatform className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
      <div ref={listRef} className="desk-sidebar-list">
        <div ref={scrollRef} className="desk-sidebar-scroll scrollbar-none">
          <span ref={pillRef} className="desk-rail-pill" data-visible="false" aria-hidden />
          <NavGroups groups={nav} queue={queue} />
        </div>
        <span className="desk-sidebar-edge desk-sidebar-edge--top" aria-hidden />
        <span className="desk-sidebar-edge desk-sidebar-edge--bottom" aria-hidden />
      </div>
      <div className="desk-side-dock">
        <AiChip collapsed={railCollapsed} />
        <div className="desk-side-footer">
          <div className="desk-side-tools">
            <LocaleChip onOpenChange={setMenuOpen} />
            <SchemeChip />
            <button
              type="button"
              className="desk-side-chip shortcuts-chip"
              title={copy.shortcuts}
              aria-label={copy.shortcuts}
              onClick={onShortcuts}
            >
              <span className="desk-rail-slot">
                <Keyboard className="size-4" aria-hidden />
              </span>
            </button>
            <span className="desk-side-tools__divider" aria-hidden />
            <NavLink
              to="/settings"
              className="desk-side-chip settings-chip"
              title={copy.settings.title}
              aria-label={copy.settings.title}
            >
              <span className="desk-rail-slot">
                <Settings className="size-4" aria-hidden />
              </span>
            </NavLink>
          </div>
        </div>
      </div>
    </nav>
  )
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router'
import { useCopy } from '../lib/locale.tsx'
import { isStudioModalOpen } from '../lib/modalOpen.ts'
import { prefersReducedMotion } from '../lib/motion.ts'
import { pathOnly, resolveDeskTarget, setPendingDeskNav } from '../lib/deskRouteTarget.ts'
import { beginShiftHold, releaseShiftHold } from '../lib/settleShift.ts'
import { Button } from '../ui/Button'
import { DialogPopup, DialogRoot } from '../ui/Dialog'

const MANUSCRIPT = [
  /^\/wechat\/articles\/[^/]+$/,
  /^\/[^/]+\/(?:notes|posts|articles|films)\/[^/]+$/,
]

export type DeskNav = 'article' | 'section'

function channelOf(path: string): string {
  return path.split('/').filter(Boolean)[0] ?? ''
}

/** 同一栏目里换一篇稿走正文栏轻移；跨栏目让目录、正文、预览三栏一起过渡。 */
export function deskNavKind(from: string, to: string): DeskNav {
  const left = pathOnly(from)
  const right = pathOnly(to)
  if (left === right) return 'section'
  const sameChannel = channelOf(left) === channelOf(right)
  const bothManuscripts = MANUSCRIPT.some((pattern) => pattern.test(left)) && MANUSCRIPT.some((pattern) => pattern.test(right))
  return sameChannel && bothManuscripts ? 'article' : 'section'
}

export function interceptStudioNav(dirty: boolean, href: string | null, current: string): 'go' | 'block' | 'confirm' {
  if (!href) return 'go'
  if (href === current) return 'block'
  if (!dirty) return 'go'
  return 'confirm'
}

export function isModifiedClick(e: { button?: number; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): boolean {
  return (e.button != null && e.button !== 0) || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey
}

function studioNavHref(a: HTMLAnchorElement, origin: string): string | null {
  if (a.hasAttribute('download')) return null
  if (a.target === '_blank') return null
  if (a.protocol !== 'http:' && a.protocol !== 'https:') return null
  if (a.origin !== origin) return null
  return a.pathname + a.search + a.hash
}

let leaveHeld = false

export function isOverlayBlur(e?: { relatedTarget: EventTarget | null }): boolean {
  if (leaveHeld || isStudioModalOpen()) return true
  const next = e?.relatedTarget
  return (
    typeof Element !== 'undefined' &&
    next instanceof Element &&
    Boolean(next.closest('dialog, [popover], .ship-history, .ship-save-wrap, .ship-save-detail'))
  )
}

function currentHref(): string {
  return window.location.pathname + window.location.search + window.location.hash
}

let navTransitionSeq = 0

export function withDocumentTransition(update: () => void | Promise<void>, nav?: DeskNav) {
  if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function' || prefersReducedMotion()) {
    update()
    return
  }
  const root = document.documentElement
  const seq = ++navTransitionSeq
  if (root && nav) root.dataset.nav = nav
  const clear = () => {
    if (root && seq === navTransitionSeq) delete root.dataset.nav
  }
  beginShiftHold()
  let ran = false
  let transition: ViewTransition
  try {
    transition = document.startViewTransition(() => {
      ran = true
      // 同步更新先强制提交，异步更新交给浏览器等取数完成再拍新快照。
      let pending: void | Promise<void> = undefined
      flushSync(() => {
        pending = update()
      })
      return pending
    })
  } catch {
    releaseShiftHold()
    clear()
    if (!ran) update()
    return
  }
  const finish = () => {
    releaseShiftHold()
    clear()
  }
  transition.finished.then(finish, finish)
}

type NavPrepare = (href: string) => void | Promise<unknown>

let navPrepare: NavPrepare | null = null

/**
 * 稿件页登记换稿前的取数。取到正文再让视图过渡拍新快照，新快照直接是编辑态，
 * 避免过渡开始后加载骨架被正文替换、具名正文栏节点消失导致整次过渡被跳过。
 */
export function setNavPrepare(prepare: NavPrepare | null): void {
  navPrepare = prepare
}

/** 同频道换稿先取正文，其他导航保持即时提交。 */
let navTicket = 0

/** 跨栏目目标页取数最多等这么久；超时也照常导航，由页面自己兜底。 */
const TARGET_WAIT_MS = 400

function withTargetTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), ms)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      () => {
        window.clearTimeout(timer)
        resolve(null)
      },
    )
  })
}

function navigateAnimated(href: string, run: (target?: string) => void): void {
  const nav = deskNavKind(currentHref(), href)
  setPendingDeskNav(href)
  if (nav === 'section') {
    const ticket = ++navTicket
    void (async () => {
      // 先把目标页的列表和第一篇取好，过渡拍到的新快照已经是编辑态。
      const target = (await withTargetTimeout(resolveDeskTarget(href), TARGET_WAIT_MS)) ?? href
      if (ticket !== navTicket) return
      // 已经站在这篇稿上时，点回当前平台不再重拍一次同样的快照。
      if (pathOnly(target) === pathOnly(currentHref())) {
        setPendingDeskNav(null)
        return
      }
      withDocumentTransition(() => run(target), deskNavKind(currentHref(), target))
    })()
    return
  }
  const prepare = navPrepare
  if (!prepare) {
    withDocumentTransition(() => run(href), nav)
    return
  }
  const ticket = ++navTicket
  withDocumentTransition(async () => {
    try {
      await prepare(href)
    } catch {
      // 正文取不到也照常换页，由页面显示缺稿或错误态。
    } finally {
      // 等待期间又点了别的稿，后一次导航优先。
      if (ticket === navTicket) flushSync(() => run(href))
    }
  }, nav)
}

function hrefFromEvent(e: Event, origin: string): string | null {
  const t = e.target
  if (!(t instanceof Element)) return null
  if (t.closest('.leave-dialog')) return null
  const a = t.closest('a[href]')
  if (!(a instanceof HTMLAnchorElement)) return null
  return studioNavHref(a, origin)
}

type DeskLeave = {
  setDirty: (dirty: boolean) => void
  goOrConfirm: (href: string) => void
  confirmOrRun: (run: (discarded: boolean) => void | Promise<void>) => Promise<void>
}

const DeskLeaveContext = createContext<DeskLeave | null>(null)

export function useDeskLeave(): DeskLeave {
  const ctx = useContext(DeskLeaveContext)
  if (!ctx) throw new Error('DeskLeaveGate missing')
  return ctx
}

export function useDeskDirty(dirty: boolean) {
  const { setDirty } = useDeskLeave()
  setDirty(dirty)
  useEffect(() => () => setDirty(false), [setDirty])
}

function LeaveDirtyDialog({
  open,
  onStay,
  onLeave,
}: {
  open: boolean
  onStay: () => void
  onLeave: () => void
}) {
  const copy = useCopy()
  return (
    <DialogRoot
      open={open}
      onOpenChange={(next) => {
        if (!next) onStay()
      }}
    >
      <DialogPopup
        title={copy.leave.title}
        className="leave-dialog"
        size="sm"
        footer={
          <>
            <Button variant="primary" size="sm" onClick={onStay}>
              {copy.leave.stay}
            </Button>
            <Button size="sm" onClick={onLeave}>
              {copy.leave.leave}
            </Button>
          </>
        }
      >
        <p className="m-0 text-sm text-ink">{copy.leave.body}</p>
      </DialogPopup>
    </DialogRoot>
  )
}

export function DeskLeaveGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [leaveTo, setLeaveTo] = useState<string | null>(null)
  const dirtyRef = useRef(false)

  const setDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty
  }, [])
  const pendingRun = useRef<((discarded: boolean) => void | Promise<void>) | null>(null)
  const cancelRun = useRef<(() => void) | null>(null)

  const confirmOrRun = useCallback((run: (discarded: boolean) => void | Promise<void>) => {
    if (!dirtyRef.current) return Promise.resolve(run(false))
    return new Promise<void>((resolve, reject) => {
      pendingRun.current = async (discarded) => {
        try {
          await run(discarded)
          resolve()
        } catch (err) {
          reject(err)
        }
      }
      cancelRun.current = () => resolve()
      leaveHeld = true
      setLeaveTo('')
    })
  }, [])

  const goOrConfirm = useCallback(
    (href: string) => {
      const action = interceptStudioNav(dirtyRef.current, href, currentHref())
      if (action === 'go') navigateAnimated(href, (target) => navigate(target ?? href))
      else if (action === 'confirm') {
        leaveHeld = true
        setLeaveTo(href)
      }
    },
    [navigate],
  )

  useEffect(() => {
    const origin = window.location.origin
    function onPointerDown(e: PointerEvent) {
      if (isModifiedClick(e)) return
      const action = interceptStudioNav(dirtyRef.current, hrefFromEvent(e, origin), currentHref())
      if (action === 'go') return
      e.preventDefault()
    }
    function onClick(e: MouseEvent) {
      if (isModifiedClick(e)) return
      const href = hrefFromEvent(e, origin)
      const action = interceptStudioNav(dirtyRef.current, href, currentHref())
      if (action === 'go') {
        // 分段轨道有自己的滑块过渡，换路由时节点会重建，不叠一层整页视图过渡。
        const link = e.target instanceof Element ? e.target.closest('a[href]') : null
        if (link instanceof HTMLElement && link.closest('.seg') != null) return
        if (!href || pathOnly(href) === pathOnly(currentHref())) return
        e.preventDefault()
        navigateAnimated(href, (target) => navigate(target ?? href))
        return
      }
      e.preventDefault()
      if (action === 'confirm' && href) {
        leaveHeld = true
        setLeaveTo(href)
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('click', onClick, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('click', onClick, true)
    }
  }, [navigate])

  useEffect(() => {
    function onLeave(e: BeforeUnloadEvent) {
      if (!dirtyRef.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [])

  const value: DeskLeave = { setDirty, goOrConfirm, confirmOrRun }

  return (
    <DeskLeaveContext.Provider value={value}>
      {children}
      <LeaveDirtyDialog
        open={leaveTo !== null}
        onStay={() => {
          const cancel = cancelRun.current
          cancelRun.current = null
          pendingRun.current = null
          leaveHeld = false
          setLeaveTo(null)
          cancel?.()
        }}
        onLeave={() => {
          const to = leaveTo
          const run = pendingRun.current
          pendingRun.current = null
          cancelRun.current = null
          leaveHeld = true
          dirtyRef.current = false
          setLeaveTo(null)
          if (run) {
            void Promise.resolve(run(true)).finally(() => {
              window.requestAnimationFrame(() => {
                leaveHeld = false
              })
            })
            return
          }
          if (to) navigateAnimated(to, (target) => navigate(target ?? to))
          window.requestAnimationFrame(() => {
            leaveHeld = false
          })
        }}
      />
    </DeskLeaveContext.Provider>
  )
}

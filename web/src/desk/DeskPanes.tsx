import { Activity, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { DESK_MARK } from '../components/deskMarks.tsx'
import { useLocation, useNavigate } from 'react-router'
import { HEAD_TITLE } from '../../../src/core/preview.ts'
import { ListGrip } from '../components/ListGrip.tsx'
import { useCopy } from '../lib/locale.tsx'
import { isStudioModalOpen } from '../lib/modalOpen.ts'
import { cn } from '../ui/cn'

function fieldControl(root: HTMLElement | null, anchor: string): HTMLTextAreaElement | HTMLInputElement | null {
  const node = root?.querySelector(`[data-edit="${anchor}"]`)
  if (node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement) return node
  const nested = node?.querySelector('textarea, input')
  return nested instanceof HTMLTextAreaElement || nested instanceof HTMLInputElement ? nested : null
}

/**
 * 中栏没有可打开的稿件时的外壳：顶部沿用正文栏页头的槽位、高度和底色。
 * 三栏时这条顶横跨中栏和右栏，所以选中与否右栏都从同一高度开始，不会整体上提。
 */
export function DeskPaneShell({
  actions,
  children,
}: {
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="pane-doc pane-doc-ship">
      <div className="ship-head desk-pane-head">
        <div className="ship-head-lead" />
        {actions ? <div className="ship-head-actions">{actions}</div> : null}
      </div>
      <div className="pane-doc-body">{children}</div>
    </div>
  )
}

/**
 * 所有渠道共用的三栏骨架：左稿单、中编辑、右预览。
 * 预览收起时预览树不卸载，滚动位置和场景选择保留，隐藏期间的更新也会延后；
 * 重新打开时直接拿到最新稿面。只读页不传 preview，保持两栏。
 */
export function DeskPanes({
  list,
  spine,
  preview,
  previewOpen = false,
  onTogglePreview,
  stage = null,
  pending = false,
  children,
}: {
  list: ReactNode
  spine?: ReactNode
  preview?: ReactNode
  previewOpen?: boolean
  onTogglePreview?: () => void
  /** 平台资料打开时，中栏和右栏改成当前项的正文和预览。稿件编辑仍挂着，只是先不显示。 */
  stage?: { doc: ReactNode; preview: ReactNode } | null
  /** 路由已切到新稿件但当前显示的仍是保活旧稿时置真，聚焦请求等新稿挂载后再消费。 */
  pending?: boolean
  children: ReactNode
}) {
  const copy = useCopy()
  const location = useLocation()
  const navigate = useNavigate()
  const focusField = (location.state as { focus?: 'title' | 'body' } | null)?.focus
  const showStage = stage != null
  /** 收起时预览树先不卸载，等轨道宽度收完再切隐藏态。 */
  const [previewHeld, setPreviewHeld] = useState(false)
  const previewMounted = Boolean(preview) && !showStage && (previewOpen || previewHeld)
  const previewClosed = !showStage && !(Boolean(preview) && previewOpen)
  const showArticlePreview = Boolean(preview) && previewOpen && !showStage
  const showPreview = showStage || previewMounted
  const rootRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const [listOpen, setListOpen] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [previewOverlay, setPreviewOverlay] = useState(false)
  const wasOpen = useRef(false)

  useEffect(() => {
    const root = rootRef.current
    const desk = root?.closest('.desk-main')
    if (!root || !(desk instanceof HTMLElement)) return
    const sync = () => {
      const button = root.querySelector<HTMLElement>('.pane-list-toggle')
      const collapsed = button != null && getComputedStyle(button).display !== 'none'
      setDrawer(collapsed)
      if (!collapsed) setListOpen(false)
      setPreviewOverlay(getComputedStyle(root).getPropertyValue('--preview-overlay').trim() === '1')
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(desk)
    return () => observer.disconnect()
  }, [])

  // 窄到预览变成浮层时，列表抽屉与预览同一时刻只开一个：预览打开就收起抽屉。
  useEffect(() => {
    if (previewOverlay && previewOpen && listOpen) setListOpen(false)
  }, [previewOverlay, previewOpen, listOpen])

  useEffect(() => {
    if (!drawer || !listOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing) return
      if (isStudioModalOpen()) return
      if (new URLSearchParams(window.location.search).has('kit')) return
      event.preventDefault()
      setListOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawer, listOpen])

  useEffect(() => {
    if (!preview || showStage) {
      setPreviewHeld(false)
      return
    }
    if (previewOpen) {
      setPreviewHeld(true)
      return
    }
    const root = rootRef.current
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPreviewHeld(false)
      return
    }
    let settled = false
    const settle = () => {
      if (settled) return
      settled = true
      setPreviewHeld(false)
    }
    const onEnd = (event: TransitionEvent) => {
      if (event.target === root && event.propertyName === '--active-preview-width') settle()
    }
    root.addEventListener('transitionend', onEnd)
    // 过渡被跳过或属性值没有变化时，留一个兜底，避免预览一直挂在收起态。
    const timer = window.setTimeout(settle, 320)
    return () => {
      root.removeEventListener('transitionend', onEnd)
      window.clearTimeout(timer)
    }
  }, [preview, previewOpen, showStage])

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    if (listOpen) root.querySelector<HTMLElement>('.pane-list')?.focus()
    else if (wasOpen.current && drawer) toggleRef.current?.focus()
    wasOpen.current = listOpen
  }, [drawer, listOpen])

  useEffect(() => {
    if (!focusField || pending) return
    const field = fieldControl(rootRef.current, focusField === 'body' ? 'field.body' : HEAD_TITLE)
    const ready = field ?? rootRef.current?.querySelector('.pane-doc h2, .pane-doc .ship-title')
    if (!ready) return
    const scroller = ready.closest('.ship-scroll')
    if (scroller instanceof HTMLElement) scroller.scrollTop = 0
    if (field && !field.disabled) {
      field.focus({ preventScroll: true })
      if (focusField === 'title') field.select()
    }
    navigate(`${location.pathname}${location.search}${location.hash}`, { replace: true, state: null })
  }, [focusField, pending, children, location.pathname, location.search, location.hash, navigate])

  function onListClick(event: MouseEvent<HTMLDivElement>) {
    if (!drawer) return
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (!(anchor instanceof HTMLAnchorElement) || anchor.closest('.seg')) return
    setListOpen(false)
  }

  return (
    <div
      ref={rootRef}
      className={cn(
        'panes',
        !showPreview && 'panes-two',
        previewClosed && 'is-preview-closed',
        showStage && 'panes-stage',
        listOpen && 'is-list-open',
      )}
    >
      <button
        ref={toggleRef}
        type="button"
        className="pane-list-toggle icon-btn"
        aria-expanded={listOpen}
        aria-controls="desk-list"
        aria-label={copy.preview.list}
        title={listOpen ? copy.preview.listCollapse : copy.preview.listOpen}
        onClick={() => {
          const next = !listOpen
          if (next && previewOverlay && previewOpen) onTogglePreview?.()
          setListOpen(next)
        }}
      >
        <DESK_MARK.panelList aria-hidden />
      </button>
      {listOpen ? (
        <button type="button" className="pane-list-scrim" aria-label={copy.preview.listCollapse} onClick={() => setListOpen(false)} />
      ) : null}
      <div id="desk-list" className="pane-list" tabIndex={-1} inert={drawer && !listOpen ? true : undefined} onClick={onListClick}>
        {spine}
        {list}
      </div>
      <ListGrip />
      <Activity mode={showStage ? 'hidden' : 'visible'}>{children}</Activity>
      {showStage ? stage.doc : null}
      {showPreview ? <ListGrip edge="preview" /> : null}
      {showArticlePreview && onTogglePreview ? (
        <button
          type="button"
          className="pane-preview-close icon-btn"
          aria-label={copy.preview.collapse}
          title={copy.preview.collapse}
          onClick={onTogglePreview}
        >
          <DESK_MARK.close aria-hidden />
        </button>
      ) : null}
      {showStage ? stage.preview : null}
      {preview ? <Activity mode={previewMounted ? 'visible' : 'hidden'}>{preview}</Activity> : null}
    </div>
  )
}

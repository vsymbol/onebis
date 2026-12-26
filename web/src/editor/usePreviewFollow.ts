import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { clearPreviewSelection, followPreview, seekPreview } from './previewSync.ts'

/** 焦点所在的正文卡片；页头控件、侧栏与页面空白不属于任何卡片。 */
function cardOf(node: EventTarget | null): HTMLElement | null {
  return node instanceof Element ? node.closest<HTMLElement>('.body-card') : null
}

/**
 * 同步中栏与右栏：聚焦字段时把对应内容对齐并描出聚焦外框。
 * 滚动时聚焦字段还在编辑区里就继续对齐它，滚出编辑区后才按视口上沿的字段跟随，外框始终留在聚焦字段上。
 * 外框只属于中栏当前聚焦的字段：焦点离开字段所在卡片就撤框，右栏不再描；仍在同一张卡里的控件之间移动则保留。
 * 正文窗口化时聚焦字段所在的卡片保持挂载（`ArticleBodyFields` 的 `focusAnchor`），滚出视口也不会把焦点带走。
 * 传入 focusRef 时与调用方共享当前锚点；否则在编辑区内聚焦到带 data-edit 的字段后记下。
 * 传入 onFocus 时在字段聚焦、离开后同步调用方的界面状态；回调需保持引用稳定。
 * 返回的函数在预览里新出现可对齐的内容时再对齐一次，例如分镜列表替换成成片画面。
 */
export function usePreviewFollow(
  editRef: RefObject<HTMLElement | null>,
  previewRef: RefObject<HTMLElement | null>,
  focusRef?: RefObject<string>,
  onFocus?: (anchor: string) => void,
): () => void {
  const ownFocus = useRef('')
  const runRef = useRef(() => {})

  useEffect(() => {
    const edit = editRef.current
    const preview = previewRef.current
    if (!edit || !preview) return
    const scroller = edit.querySelector('.ship-scroll')
    if (!(scroller instanceof HTMLElement)) return
    const focus = focusRef ?? ownFocus
    let frame = 0
    let settle = 0
    let ignoreFocusScroll = false
    const run = () => followPreview(preview, edit, focus.current)
    runRef.current = run
    const focusField = (anchor: string) => {
      focus.current = anchor
      ignoreFocusScroll = true
      onFocus?.(anchor)
      seekPreview(preview, anchor, edit, true)
    }
    const leaveFocus = () => {
      if (!focus.current) return
      focus.current = ''
      ignoreFocusScroll = false
      onFocus?.('')
      clearPreviewSelection(preview, edit)
    }
    /** 焦点是否还停在当前锚点的卡片里；不在、且卡片还挂着就撤框。 */
    const reconcile = () => {
      const anchor = focus.current
      if (!anchor) return
      const field = edit.querySelector(`[data-edit="${CSS.escape(anchor)}"]`)
      // 字段暂时不在 DOM 里时不在这里撤框。
      if (!(field instanceof HTMLElement)) return
      const active = document.activeElement
      if (cardOf(field)?.contains(active)) return
      // 焦点在编辑区里的其他字段或卡片上，由 focusin 接管，这里不动。
      if (active instanceof Element && edit.contains(active) && active.closest('[data-edit], .body-card')) return
      leaveFocus()
    }
    // 焦点移动与点击的默认行为都在本帧内完成，等这一手落定再核对，避免把瞬时的焦点落空误当成离开。
    const scheduleReconcile = () => {
      if (settle) return
      settle = window.setTimeout(() => {
        settle = 0
        reconcile()
      }, 0)
    }
    const onScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        // 聚焦时浏览器会把光标滚进视口；等到用户主动滚动后再接管右栏，避免刚对齐的当前字段又被带偏。
        if (ignoreFocusScroll) return
        run()
      })
    }
    const resumeFollow = () => {
      ignoreFocusScroll = false
    }
    const onKeyDown = () => {
      resumeFollow()
      scheduleReconcile()
    }
    const onPointerDown = () => {
      resumeFollow()
      scheduleReconcile()
    }
    const onFocusIn = (event: FocusEvent) => {
      const node = event.target instanceof Element ? event.target.closest('[data-edit]') : null
      if (node instanceof HTMLElement) {
        const anchor = node.getAttribute('data-edit') ?? ''
        if (!anchor) return
        focusField(anchor)
        return
      }
      // 焦点落在卡片内不带 data-edit 的控件上（改写按钮、拖拽柄等）：中栏卡片外框还在，右栏沿用这张卡的字段锚点。
      const card = cardOf(event.target)
      if (!card) return
      const current = focus.current ? edit.querySelector(`[data-edit="${CSS.escape(focus.current)}"]`) : null
      const anchor = current && card.contains(current) ? focus.current : (card.querySelector('[data-edit]')?.getAttribute('data-edit') ?? '')
      if (anchor && anchor !== focus.current) focusField(anchor)
      else if (!anchor) leaveFocus()
    }
    edit.addEventListener('scroll', onScroll, { capture: true, passive: true })
    edit.addEventListener('focusin', onFocusIn)
    edit.addEventListener('focusout', scheduleReconcile)
    edit.addEventListener('wheel', resumeFollow, { passive: true })
    edit.addEventListener('touchmove', resumeFollow, { passive: true })
    edit.addEventListener('keydown', onKeyDown)
    edit.addEventListener('pointerdown', onPointerDown)
    const pane = preview.closest('.pane-preview')
    const observed = pane instanceof HTMLElement ? pane : preview
    // 首次观测不做自动对齐：页面一打开就把预览滚到标题，会裁掉封面并让第一次场景切换从半截开始。
    // 之后编辑器滚动、聚焦或手工调用 run 时再按锚点跟随。
    let firstObservation = true
    const observer = new IntersectionObserver((entries) => {
      if (firstObservation) {
        firstObservation = false
        return
      }
      if (entries.some((entry) => entry.isIntersecting)) run()
    })
    observer.observe(observed)
    return () => {
      edit.removeEventListener('scroll', onScroll, { capture: true })
      edit.removeEventListener('focusin', onFocusIn)
      edit.removeEventListener('focusout', scheduleReconcile)
      edit.removeEventListener('wheel', resumeFollow)
      edit.removeEventListener('touchmove', resumeFollow)
      edit.removeEventListener('keydown', onKeyDown)
      edit.removeEventListener('pointerdown', onPointerDown)
      observer.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
      if (settle) window.clearTimeout(settle)
      runRef.current = () => {}
    }
    // 滚动容器和预览栏在首次绘出后就固定，焦点与锚点从 ref 读取。
  }, [editRef, focusRef, onFocus, previewRef])

  return useCallback(() => runRef.current(), [])
}
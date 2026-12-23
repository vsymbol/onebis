import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { followPreview } from './previewSync.ts'

/**
 * 中栏滚动时，用同一套锚点对齐右栏。
 * 传入 focusRef 时沿用调用方记下的聚焦块；否则在编辑区内聚焦到带 data-edit 的字段后记下，离开也不清。
 * 返回的函数在预览里新出现可对齐的内容时再对齐一次，例如分镜列表替换成片画面。
 */
export function usePreviewFollow(
  editRef: RefObject<HTMLElement | null>,
  previewRef: RefObject<HTMLElement | null>,
  focusRef?: RefObject<string>,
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
    const run = () => followPreview(preview, edit, focus.current)
    runRef.current = run
    const onScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        run()
      })
    }
    const onFocusIn = (event: FocusEvent) => {
      if (focusRef) return
      const node = event.target instanceof Element ? event.target.closest('[data-edit]') : null
      if (node instanceof HTMLElement) ownFocus.current = node.getAttribute('data-edit') ?? ''
    }
    edit.addEventListener('scroll', onScroll, { capture: true, passive: true })
    if (!focusRef) edit.addEventListener('focusin', onFocusIn)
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
      if (!focusRef) edit.removeEventListener('focusin', onFocusIn)
      observer.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
      runRef.current = () => {}
    }
    // 滚动容器和预览栏在首次绘出后就固定，焦点与锚点从 ref 读取。
  }, [editRef, focusRef, previewRef])

  return useCallback(() => runRef.current(), [])
}

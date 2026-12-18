import { useCallback, useEffect, useRef, useState } from 'react'
import {
  closeEditGroup,
  emptyEditHistory,
  isRedoKey,
  isUndoKey,
  recordDocEdit,
  redoDocEdit,
  undoDocEdit,
  type EditHistory,
} from '../../../src/core/editHistory.ts'
import { isOverlayBlur } from '../components/LeaveDirty.tsx'
import { useFindBarOpen } from '../lib/findBar.ts'
import { isStudioModalOpen } from '../lib/modalOpen.ts'

/** 文稿、图文和视频共用这一套记录、撤销、重做和快捷键。 */
export function useEditStack<T>({
  current,
  same,
  apply,
  disabled = false,
}: {
  current: () => T
  same: (a: T, b: T) => boolean
  apply: (value: T) => void
  disabled?: boolean
}) {
  const historyRef = useRef<EditHistory<T>>(emptyEditHistory<T>())
  const currentRef = useRef(current)
  const applyRef = useRef(apply)
  const sameRef = useRef(same)
  const disabledRef = useRef(disabled)
  currentRef.current = current
  applyRef.current = apply
  sameRef.current = same
  disabledRef.current = disabled

  const [size, setSize] = useState({ past: 0, future: 0 })
  const sync = useCallback(() => {
    const next = { past: historyRef.current.past.length, future: historyRef.current.future.length }
    setSize((prev) => prev.past === next.past && prev.future === next.future ? prev : next)
  }, [])

  const record = useCallback((before: T, after: T, group: string) => {
    historyRef.current = recordDocEdit(historyRef.current, before, after, group, sameRef.current)
    sync()
  }, [sync])

  const reset = useCallback(() => {
    historyRef.current = emptyEditHistory<T>()
    sync()
  }, [sync])

  const close = useCallback(() => {
    historyRef.current = closeEditGroup(historyRef.current)
  }, [])

  const findOpen = useFindBarOpen()
  useEffect(() => {
    if (findOpen) close()
  }, [findOpen, close])

  const undo = useCallback(() => {
    if (disabledRef.current) return false
    const next = undoDocEdit(historyRef.current, currentRef.current())
    if (!next) return false
    historyRef.current = next.history
    applyRef.current(next.value)
    sync()
    return true
  }, [sync])

  const redo = useCallback(() => {
    if (disabledRef.current) return false
    const next = redoDocEdit(historyRef.current, currentRef.current())
    if (!next) return false
    historyRef.current = next.history
    applyRef.current(next.value)
    sync()
    return true
  }, [sync])

  const undoRef = useRef(undo)
  const redoRef = useRef(redo)
  undoRef.current = undo
  redoRef.current = redo

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (isOverlayBlur()) return
      if (isStudioModalOpen()) return
      if (!isUndoKey(event) && !isRedoKey(event)) return
      if (disabledRef.current) return
      const has = isUndoKey(event) ? historyRef.current.past.length > 0 : historyRef.current.future.length > 0
      if (!has) return
      event.preventDefault()
      event.stopPropagation()
      if (isUndoKey(event)) undoRef.current()
      else redoRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  return {
    record,
    reset,
    close,
    undo,
    redo,
    canUndo: size.past > 0,
    canRedo: size.future > 0,
  }
}

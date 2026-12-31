import { useSyncExternalStore } from 'react'

/** 专注模式是否开启。正文栏顶栏和命令面板读同一份状态。 */
let active = false

const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function focusMode(): boolean {
  return active
}

export function setFocusMode(next: boolean) {
  if (active === next) return
  active = next
  emit()
}

export function toggleFocusMode() {
  setFocusMode(!active)
}

export function useFocusMode(): boolean {
  return useSyncExternalStore(subscribe, focusMode, () => false)
}
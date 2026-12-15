import { useSyncExternalStore } from 'react'

export type FindSeed = { query?: string; replace?: boolean }

const FIND_SEED_KEY = 'studio-find-seed'

let findOpen = false
const listeners = new Set<() => void>()

function emitFindOpenState() {
  for (const listener of listeners) listener()
}

/** 查找条打开时，正文窗口化先关掉，保证替换能覆盖这篇稿的全部段落。 */
export function setFindBarOpen(open: boolean) {
  if (findOpen === open) return
  findOpen = open
  emitFindOpenState()
}

function subscribeFindBar(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function findBarOpenNow(): boolean {
  return findOpen
}

export function useFindBarOpen(): boolean {
  return useSyncExternalStore(subscribeFindBar, findBarOpenNow, () => false)
}

/** 搜索浮层挑中一篇稿后，把关键词交给稿件页的查找条。 */
export function saveFindSeed(seed: FindSeed) {
  try {
    sessionStorage.setItem(FIND_SEED_KEY, JSON.stringify(seed))
  } catch {
    // 存不进去时当前页仍能通过事件打开查找条。
  }
}

export function takeFindSeed(): FindSeed | null {
  try {
    const raw = sessionStorage.getItem(FIND_SEED_KEY)
    if (!raw) return null
    sessionStorage.removeItem(FIND_SEED_KEY)
    const parsed = JSON.parse(raw) as FindSeed
    return typeof parsed === 'object' && parsed !== null ? parsed : null
  } catch {
    return null
  }
}

export function emitFindOpen(seed: FindSeed = {}) {
  window.dispatchEvent(new CustomEvent<FindSeed>('studio-find-open', { detail: seed }))
}

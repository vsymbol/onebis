export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(target.closest('input, textarea, select, option, [contenteditable="true"]'))
}

/** 带 ⌘/⌃/⌥ 的按键属于别的快捷键（例如 ⌘K 打开命令面板），不按列表导航处理。 */
export function listKeyDirection(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): 1 | -1 | 0 {
  if (e.metaKey || e.ctrlKey || e.altKey) return 0
  if (e.key === 'j' || e.key === 'ArrowDown') return 1
  if (e.key === 'k' || e.key === 'ArrowUp') return -1
  return 0
}

/** ⌃⇧↑/↓（Google Docs/Notion 同款移动段落键族）。不收 ⌘⇧↑，避免覆盖 macOS 文本原生「选到开头」。 */
export function moveBlockKeyDirection(e: {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
}): -1 | 1 | 0 {
  if (!e.ctrlKey || e.metaKey || e.altKey || !e.shiftKey) return 0
  if (e.key === 'ArrowUp') return -1
  if (e.key === 'ArrowDown') return 1
  return 0
}

export function nextListId(ids: string[], current: string | undefined, dir: 1 | -1): string | undefined {
  if (ids.length === 0) return undefined
  const at = current ? ids.indexOf(current) : -1
  if (at < 0) return dir === 1 ? ids[0] : ids[ids.length - 1]
  const next = at + dir
  if (next < 0 || next >= ids.length) return ids[at]
  return ids[next]
}

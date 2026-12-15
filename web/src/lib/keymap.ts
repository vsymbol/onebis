import type { StudioCopy } from './copy/index.ts'

/** 命令面板与键位表共用这一份键位数据，避免两处显示不一致。 */
export type KeymapId = keyof StudioCopy['keymap']['rows']

type KeymapGroup = keyof StudioCopy['keymap']['groups']

export type KeyBinding = {
  id: KeymapId
  keys: string
  group: KeymapGroup
}

const KEY_GROUP_ORDER: readonly KeymapGroup[] = ['global', 'find', 'document', 'edit', 'view']

export const KEYMAP: readonly KeyBinding[] = [
  { id: 'palette', keys: '⌘K', group: 'global' },
  { id: 'settings', keys: '⌘,', group: 'global' },
  { id: 'shortcuts', keys: '?', group: 'global' },
  { id: 'sidebar', keys: '⌘\\', group: 'global' },
  { id: 'find', keys: '⌘F', group: 'find' },
  { id: 'replace', keys: '⌘⌥F', group: 'find' },
  { id: 'search', keys: '⇧⌘F', group: 'find' },
  { id: 'next', keys: 'J / ↓', group: 'document' },
  { id: 'prev', keys: 'K / ↑', group: 'document' },
  { id: 'save', keys: '⌘S', group: 'document' },
  { id: 'write', keys: '⌘J', group: 'document' },
  { id: 'copy', keys: '⌘K C', group: 'document' },
  { id: 'preview', keys: '⌘K P', group: 'document' },
  { id: 'versions', keys: '⌘K H', group: 'document' },
  { id: 'moveUp', keys: '⌃⇧↑', group: 'edit' },
  { id: 'moveDown', keys: '⌃⇧↓', group: 'edit' },
  { id: 'undo', keys: '⌘Z / ⇧⌘Z', group: 'edit' },
  { id: 'focus', keys: '⌘K Z', group: 'view' },
  { id: 'exitFocus', keys: 'Esc Esc', group: 'view' },
]

export function keyFor(id: KeymapId): string {
  return KEYMAP.find((row) => row.id === id)?.keys ?? ''
}

export type KeymapSection = {
  group: KeymapGroup
  title: string
  rows: { id: KeymapId; keys: string; label: string }[]
}

/** 按组排好的键位行。输入筛选时同时匹配名称与键位。 */
export function keymapSections(copy: StudioCopy, filter = ''): KeymapSection[] {
  const needle = filter.trim().toLowerCase()
  return KEY_GROUP_ORDER.flatMap((group) => {
    const rows = KEYMAP.filter((row) => row.group === group)
      .filter((row) => {
        if (!needle) return true
        return `${copy.keymap.rows[row.id]} ${row.keys}`.toLowerCase().includes(needle)
      })
      .map((row) => ({ id: row.id, keys: row.keys, label: copy.keymap.rows[row.id] }))
    return rows.length ? [{ group, title: copy.keymap.groups[group], rows }] : []
  })
}

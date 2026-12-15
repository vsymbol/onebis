import type { Block } from './blocks.ts'

export type DocSnapshot = {
  title: string
  digest: string
  blocks: Block[]
  focus: string
}

export type EditHistory<T = DocSnapshot> = {
  past: T[]
  future: T[]
  group: string
}

const LIMIT = 100

export function emptyEditHistory<T = DocSnapshot>(): EditHistory<T> {
  return { past: [], future: [], group: '' }
}

let structureSeq = 0

export function editGroup(anchor: string): string {
  return `e:${anchor}`
}

export function structureGroup(): string {
  structureSeq += 1
  return `s:${structureSeq}`
}

export function closeEditGroup<T>(history: EditHistory<T>): EditHistory<T> {
  if (!history.group) return history
  return { ...history, group: '' }
}

export function sameDocContent(a: DocSnapshot, b: DocSnapshot): boolean {
  return a.title === b.title && a.digest === b.digest && JSON.stringify(a.blocks) === JSON.stringify(b.blocks)
}

export function recordDocEdit(
  history: EditHistory<DocSnapshot>,
  before: DocSnapshot,
  after: DocSnapshot,
  group: string,
): EditHistory<DocSnapshot>
export function recordDocEdit<T>(
  history: EditHistory<T>,
  before: T,
  after: T,
  group: string,
  same: (a: T, b: T) => boolean,
): EditHistory<T>
export function recordDocEdit<T>(
  history: EditHistory<T>,
  before: T,
  after: T,
  group: string,
  same?: (a: T, b: T) => boolean,
): EditHistory<T> {
  const equal =
    same ??
    ((left: T, right: T) => sameDocContent(left as DocSnapshot, right as DocSnapshot))
  if (equal(before, after)) return history
  if (group && group === history.group) return { ...history, future: [] }
  return {
    past: [...history.past, before].slice(-LIMIT),
    future: [],
    group,
  }
}

export function undoDocEdit<T>(
  history: EditHistory<T>,
  present: T,
): { history: EditHistory<T>; value: T } | null {
  const last = history.past[history.past.length - 1]
  if (!last) return null
  return {
    value: last,
    history: {
      past: history.past.slice(0, -1),
      future: [...history.future, present],
      group: '',
    },
  }
}

export function redoDocEdit<T>(
  history: EditHistory<T>,
  present: T,
): { history: EditHistory<T>; value: T } | null {
  const last = history.future[history.future.length - 1]
  if (!last) return null
  return {
    value: last,
    history: {
      past: [...history.past, present].slice(-LIMIT),
      future: history.future.slice(0, -1),
      group: '',
    },
  }
}

export function isUndoKey(e: {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
}): boolean {
  if (e.altKey || !(e.metaKey || e.ctrlKey)) return false
  return (e.key === 'z' || e.key === 'Z') && !e.shiftKey
}

export function isRedoKey(e: {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
}): boolean {
  if (e.altKey || !(e.metaKey || e.ctrlKey)) return false
  if ((e.key === 'z' || e.key === 'Z') && e.shiftKey) return true
  return (e.key === 'y' || e.key === 'Y') && e.ctrlKey && !e.metaKey
}

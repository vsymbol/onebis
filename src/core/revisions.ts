/** 各产线共用的本地稿与版本记录。比较用全文，冲突只看指纹。 */

export const REVISION_HISTORY_LIMIT = 100
/** 版本按时间和数量双重上限保留，先到者为准。 */
export const REVISION_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000
/** 版本面板展示占用时用的预算，不是硬性拒绝写入的上限。 */
export const REVISION_STORAGE_BUDGET_BYTES = 20 * 1024 * 1024
/** 连续自动保存并成一条版本，避免每停一下就多一条。 */
const REVISION_COALESCE_MS = 60_000
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export type Revision<T> = {
  id: string
  at: number
  /** 写下这份稿时服务端内容的指纹。两边不一致，说明稿件在这期间变过。 */
  baseFingerprint: string
  snapshot: T
  /** 命名即锁定；命名和锁定的版本不参与自动清理。 */
  name?: string
  locked?: boolean
}

export type RevisionBook<T> = {
  key: string
  pending: Revision<T> | null
  history: Revision<T>[]
}

export type RevisionAge =
  | { kind: 'now' }
  | { kind: 'minute'; n: number }
  | { kind: 'hour'; n: number }
  | { kind: 'day'; n: number }
  | { kind: 'date' }

export function emptyRevisionBook<T>(key: string): RevisionBook<T> {
  return { key, pending: null, history: [] }
}

export function createRevisionId(at: number, nonce: string): string {
  return `${at.toString(36)}-${nonce}`
}

export function cloneSnapshot<T>(value: T): T {
  return structuredClone(value)
}

export function fingerprintSnapshot(value: unknown): string {
  const text = JSON.stringify(value) ?? 'null'
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 0x01000193)
    h2 = Math.imul(h2 ^ (code + i), 0x01000193)
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`
}

export function sameSnapshot(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function acceptPending<T>(pending: Revision<T> | null, now: number): Revision<T> | null {
  if (!pending) return null
  if (now - pending.at > DRAFT_MAX_AGE_MS) return null
  return pending
}

export function recoveryOffer<T>(
  book: RevisionBook<T>,
  server: T,
): { pending: Revision<T> | null; conflict: boolean } {
  const pending = book.pending
  if (!pending || sameSnapshot(pending.snapshot, server)) return { pending: null, conflict: false }
  const conflict = pending.baseFingerprint !== '' && pending.baseFingerprint !== fingerprintSnapshot(server)
  return { pending, conflict }
}

export function withPending<T>(
  book: RevisionBook<T>,
  snapshot: T,
  server: T,
  at: number,
  id: string,
): RevisionBook<T> {
  if (sameSnapshot(snapshot, server)) return book.pending ? { ...book, pending: null } : book
  const previous = book.pending
  return {
    ...book,
    pending: {
      id: previous?.id ?? id,
      at,
      baseFingerprint: previous?.baseFingerprint || fingerprintSnapshot(server),
      snapshot: cloneSnapshot(snapshot),
    },
  }
}

/** 自动清理：先丢超过 90 天的未锁定版本，再按 100 条上限丢最早的未锁定版本。 */
export function pruneRevisions<T>(history: Revision<T>[], now: number): Revision<T>[] {
  const fresh = history.filter((row) => row.locked || row.name || now - row.at <= REVISION_MAX_AGE_MS)
  if (fresh.length <= REVISION_HISTORY_LIMIT) return fresh
  const drop = new Set<Revision<T>>()
  const excess = fresh.length - REVISION_HISTORY_LIMIT
  for (let i = fresh.length - 1; i >= 0 && drop.size < excess; i -= 1) {
    const row = fresh[i]
    if (!row || row.locked || row.name) continue
    drop.add(row)
  }
  return fresh.filter((row) => !drop.has(row))
}

/** 崩溃前没保存的稿放进版本列表，不覆盖最近一条已经保存的版本。 */
export function prependRevision<T>(book: RevisionBook<T>, revision: Revision<T>, now = revision.at): RevisionBook<T> {
  const last = book.history[0]
  if (last && sameSnapshot(last.snapshot, revision.snapshot)) return book
  const stored = { ...revision, snapshot: cloneSnapshot(revision.snapshot) }
  return { ...book, history: pruneRevisions([stored, ...book.history], now) }
}

export function withSaved<T>(book: RevisionBook<T>, snapshot: T, at: number, id: string): RevisionBook<T> {
  const revision: Revision<T> = {
    id,
    at,
    baseFingerprint: fingerprintSnapshot(snapshot),
    snapshot: cloneSnapshot(snapshot),
  }
  const last = book.history[0]
  let history = book.history
  if (!last || !sameSnapshot(last.snapshot, snapshot)) {
    if (last && !last.locked && !last.name && at - last.at < REVISION_COALESCE_MS) {
      history = [{ ...revision, id: last.id }, ...book.history.slice(1)]
    } else {
      history = [revision, ...book.history]
    }
  }
  return { ...book, pending: null, history: pruneRevisions(history, at) }
}

/** 命名即锁定。名称只去掉首尾空白，空名称不改动。 */
export function renameRevision<T>(book: RevisionBook<T>, id: string, name: string): RevisionBook<T> {
  const trimmed = name.trim()
  if (!trimmed) return book
  return {
    ...book,
    history: book.history.map((row) => (row.id === id ? { ...row, name: trimmed, locked: true } : row)),
  }
}

/** 手动清理只删未命名的版本。返回新的书和删掉的条数。 */
export function cleanupRevisions<T>(book: RevisionBook<T>): { book: RevisionBook<T>; removed: number } {
  const history = book.history.filter((row) => row.locked || row.name)
  return { book: { ...book, history }, removed: book.history.length - history.length }
}

/** 版本记录的大致占用，按 JSON 文本长度估算。 */
export function revisionBytes(history: Revision<unknown>[]): number {
  return new TextEncoder().encode(JSON.stringify(history)).byteLength
}

export function revisionAge(at: number, now: number): RevisionAge {
  const age = Math.max(0, now - at)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (age < minute) return { kind: 'now' }
  if (age < hour) return { kind: 'minute', n: Math.floor(age / minute) }
  if (age < day) return { kind: 'hour', n: Math.floor(age / hour) }
  if (age < 7 * day) return { kind: 'day', n: Math.floor(age / day) }
  return { kind: 'date' }
}

/** 对照用的可读文本。空字段不占一行。 */
export function labeledText(parts: { label: string; text: string }[]): string {
  return parts
    .filter((part) => part.text.trim())
    .map((part) => `${part.label}\n${part.text}`)
    .join('\n\n')
}

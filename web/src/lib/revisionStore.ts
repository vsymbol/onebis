import type { Revision } from '../../../src/core/revisions.ts'

/**
 * 未保存稿只进 localStorage，关页前能同步落盘。
 * 版本列表只进 IndexedDB。这一会话里先记在内存，避免刚写完再读时还要等数据库。
 */

const PENDING_PREFIX = 'onebis-draft:'
const DB_NAME = 'onebis-revisions'
const STORE = 'books'

type BookRecord = {
  key: string
  history: Revision<unknown>[]
}

const memoryHistory = new Map<string, Revision<unknown>[]>()
const chains = new Map<string, Promise<void>>()
let opening: Promise<IDBDatabase | null> | null = null

function pendingKey(key: string): string {
  return `${PENDING_PREFIX}${key}`
}

function enqueue(key: string, work: () => Promise<void>): void {
  const prev = chains.get(key) ?? Promise.resolve()
  const next = prev.then(work, work)
  chains.set(key, next)
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (opening) return opening
  opening = new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })
  return opening
}

function readRecord(key: string): Promise<BookRecord | null> {
  return openDb().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) {
          resolve(null)
          return
        }
        const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(key)
        request.onsuccess = () => resolve((request.result as BookRecord | undefined) ?? null)
        request.onerror = () => resolve(null)
      }),
  )
}

function putRecord(record: BookRecord): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) {
          resolve()
          return
        }
        const request = db.transaction(STORE, 'readwrite').objectStore(STORE).put(record)
        request.onsuccess = () => resolve()
        request.onerror = () => resolve()
      }),
  )
}

export function readPending<T>(key: string): Revision<T> | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(pendingKey(key))
    if (!raw) return null
    return JSON.parse(raw) as Revision<T>
  } catch {
    return null
  }
}

export function writePending<T>(key: string, pending: Revision<T> | null): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (!pending) localStorage.removeItem(pendingKey(key))
    else localStorage.setItem(pendingKey(key), JSON.stringify(pending))
  } catch {
    /* 配额满时这次写不进去。关页前还会再试一次。 */
  }
}

export async function readHistory<T>(key: string): Promise<Revision<T>[]> {
  if (memoryHistory.has(key)) return memoryHistory.get(key) as Revision<T>[]
  const record = await readRecord(key)
  const history = (record?.history ?? []) as Revision<T>[]
  memoryHistory.set(key, history)
  return history
}

export function writeHistory<T>(key: string, history: Revision<T>[]): void {
  memoryHistory.set(key, history)
  if (typeof indexedDB === 'undefined') return
  enqueue(key, () => putRecord({ key, history }))
}

export function resetRevisionStoreForTests(): void {
  memoryHistory.clear()
  chains.clear()
  opening = null
}

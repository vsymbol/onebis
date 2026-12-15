import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { diffHunks, type DiffHunk } from '../../../src/llm/diff.ts'
import {
  acceptPending,
  cleanupRevisions,
  cloneSnapshot,
  createRevisionId,
  emptyRevisionBook,
  fingerprintSnapshot,
  prependRevision,
  pruneRevisions,
  recoveryOffer,
  renameRevision,
  revisionBytes,
  sameSnapshot,
  withPending,
  withSaved,
  type Revision,
  type RevisionBook,
} from '../../../src/core/revisions.ts'
import { readHistory, readPending, writeHistory, writePending } from '../lib/revisionStore.ts'
import { useCopy } from '../lib/locale.tsx'
import { notify } from '../ui/Toast'

/** 输入停一下再写本地稿，关页时立刻写。 */
const LOCAL_DRAFT_MS = 200

type RevisionRow = {
  id: string
  at: number
  /** same：和当前稿是同一份。structured：可见文字一致，结构不同。diff：文字有差异。 */
  kind: 'same' | 'structured' | 'diff'
  hunks: DiffHunk[]
  name?: string
  locked?: boolean
  bytes?: number
}

type RevisionUsage = { count: number; bytes: number }

export type RevisionUi = {
  offer: { at: number; conflict: boolean; hunks: DiffHunk[] } | null
  history: RevisionRow[]
  open: boolean
  selectedId: string
  disabled: boolean
  usage?: RevisionUsage
  toggle: () => void
  select: (id: string) => void
  restoreOffer: () => void
  discardOffer: () => void
  restore: (id: string) => void
  rename?: (id: string, name: string) => void
  cleanup?: () => number
}

function nonce(): string {
  return Math.random().toString(36).slice(2, 8)
}

/**
 * 一份稿的本地草稿、版本列表和差异恢复。
 * 服务端保存仍由各编辑器自己做；这里只保证关页、崩溃之后还能对回来。
 */
export function useRevisionBook<T>({
  docKey,
  server,
  current,
  toText,
  disabled = false,
  onRestore,
}: {
  docKey: string
  server: T
  current: T
  toText: (value: T) => string
  disabled?: boolean
  onRestore: (snapshot: T) => void
}): { ui: RevisionUi; markSaved: (snapshot: T) => void } {
  const copy = useCopy()
  const [book, setBook] = useState<RevisionBook<T>>(() => emptyRevisionBook(docKey))
  const [offer, setOffer] = useState<Revision<T> | null>(null)
  const [conflict, setConflict] = useState(false)
  const [readyKey, setReadyKey] = useState('')
  const [open, setOpen] = useState(false)
  const [selectedId, setSelectedId] = useState('')

  const keyRef = useRef(docKey)
  const serverRef = useRef(server)
  const currentRef = useRef(current)
  const bookRef = useRef(book)
  const offerRef = useRef(offer)
  const holdRef = useRef(false)
  const armedRef = useRef(false)
  const onRestoreRef = useRef(onRestore)
  const disabledRef = useRef(disabled)
  const copyRef = useRef(copy)
  const toTextRef = useRef(toText)
  keyRef.current = docKey
  serverRef.current = server
  currentRef.current = current
  bookRef.current = book
  offerRef.current = offer
  onRestoreRef.current = onRestore
  disabledRef.current = disabled
  copyRef.current = copy
  toTextRef.current = toText

  const currentFp = fingerprintSnapshot(current)
  const serverFp = fingerprintSnapshot(server)

  const publish = useCallback((next: RevisionBook<T>) => {
    bookRef.current = next
    setBook(next)
  }, [])

  const commitRef = useRef(() => {})
  commitRef.current = () => {
    if (!armedRef.current || keyRef.current !== docKey) return
    const key = keyRef.current
    const live = currentRef.current
    const saved = serverRef.current
    if (sameSnapshot(live, saved)) {
      if (holdRef.current) return
      if (bookRef.current.pending) publish({ ...bookRef.current, pending: null })
      writePending(key, null)
      return
    }
    if (holdRef.current && offerRef.current) {
      const kept = offerRef.current
      holdRef.current = false
      offerRef.current = null
      setOffer(null)
      const remembered = { ...prependRevision(bookRef.current, kept), pending: null }
      publish(remembered)
      writeHistory(key, remembered.history)
      notify(copyRef.current.revisions.stashed)
    }
    const next = withPending(bookRef.current, live, saved, Date.now(), createRevisionId(Date.now(), nonce()))
    publish(next)
    writePending(key, next.pending)
  }

  useEffect(() => {
    let cancel = false
    armedRef.current = false
    holdRef.current = false
    offerRef.current = null
    setReadyKey('')
    setOffer(null)
    setConflict(false)
    setOpen(false)
    setSelectedId('')
    const now = Date.now()
    const stored = readPending<T>(docKey)
    const local = acceptPending(stored, now)
    const serverNow = serverRef.current
    if (local && !sameSnapshot(local.snapshot, serverNow)) {
      holdRef.current = true
      offerRef.current = local
      setOffer(local)
      setConflict(recoveryOffer({ key: docKey, pending: local, history: [] }, serverNow).conflict)
    } else if (stored) {
      writePending(docKey, null)
    }
    void readHistory<T>(docKey).then((history) => {
      if (cancel) return
      const kept = pruneRevisions(history, now)
      if (kept.length !== history.length) writeHistory(docKey, kept)
      publish({ key: docKey, pending: offerRef.current, history: kept })
      setReadyKey(docKey)
      armedRef.current = true
    })
    return () => {
      cancel = true
      armedRef.current = false
    }
  }, [docKey, publish])

  useEffect(() => {
    if (readyKey !== docKey) return
    const timer = window.setTimeout(() => commitRef.current(), LOCAL_DRAFT_MS)
    return () => window.clearTimeout(timer)
  }, [docKey, readyKey, currentFp, serverFp])

  useEffect(() => {
    const flush = () => commitRef.current()
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [])

  useEffect(() => {
    const pending = offerRef.current
    if (!pending || readyKey !== docKey) return
    const decision = recoveryOffer({ key: docKey, pending, history: [] }, serverRef.current)
    if (!decision.pending) {
      holdRef.current = false
      offerRef.current = null
      setOffer(null)
      writePending(docKey, null)
      return
    }
    setConflict(decision.conflict)
  }, [docKey, readyKey, serverFp])

  const markSaved = useCallback(
    (snapshot: T) => {
      holdRef.current = false
      offerRef.current = null
      setOffer(null)
      const next = withSaved(bookRef.current, snapshot, Date.now(), createRevisionId(Date.now(), nonce()))
      publish(next)
      writePending(docKey, null)
      writeHistory(docKey, next.history)
    },
    [docKey, publish],
  )

  const visibleBook = book.key === docKey ? book : emptyRevisionBook<T>(docKey)
  const visibleOffer = book.key === docKey ? offer : null
  const selected = visibleBook.history.find((row) => row.id === selectedId) ?? null
  const historyRows = useMemo(() => {
    if (!open) return []
    const items: RevisionRow[] = []
    const live = currentRef.current
    const read = toTextRef.current
    const liveText = read(live)
    for (const row of visibleBook.history) {
      if (sameSnapshot(live, row.snapshot)) {
        items.push({ id: row.id, at: row.at, kind: 'same', hunks: [], name: row.name, locked: row.locked, bytes: revisionBytes([row]) })
        continue
      }
      const hunks = diffHunks(liveText, read(row.snapshot))
      items.push({
        id: row.id,
        at: row.at,
        kind: hunks.length ? 'diff' : 'structured',
        hunks,
        name: row.name,
        locked: row.locked,
        bytes: revisionBytes([row]),
      })
    }
    return items
    // 比较读的是这一轮写入的 ref。currentFp 变了才重算，不把整份稿放进依赖。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleBook.history, open, currentFp])

  const ui: RevisionUi = {
    offer: visibleOffer
      ? {
          at: visibleOffer.at,
          conflict,
          hunks: diffHunks(toText(server), toText(visibleOffer.snapshot)),
        }
      : null,
    history: historyRows,
    open,
    selectedId: selected?.id ?? '',
    disabled,
    usage: { count: visibleBook.history.length, bytes: revisionBytes(visibleBook.history) },
    toggle: () =>
      setOpen((value) => {
        if (value) setSelectedId('')
        return !value
      }),
    select: (id: string) => {
      setSelectedId((prev) => (prev === id ? '' : id))
      setOpen(true)
    },
    restoreOffer: () => {
      const pending = offerRef.current
      if (!pending || disabledRef.current) return
      holdRef.current = false
      offerRef.current = null
      setOffer(null)
      onRestoreRef.current(cloneSnapshot(pending.snapshot))
    },
    discardOffer: () => {
      holdRef.current = false
      offerRef.current = null
      setOffer(null)
      publish({ ...bookRef.current, pending: null })
      writePending(keyRef.current, null)
    },
    restore: (id: string) => {
      if (disabledRef.current) return
      const row = bookRef.current.history.find((item) => item.id === id)
      if (!row || sameSnapshot(currentRef.current, row.snapshot)) return
      onRestoreRef.current(cloneSnapshot(row.snapshot))
    },
    rename: (id: string, name: string) => {
      const next = renameRevision(bookRef.current, id, name)
      if (next === bookRef.current) return
      publish(next)
      writeHistory(keyRef.current, next.history)
    },
    cleanup: () => {
      const { book: next, removed } = cleanupRevisions(bookRef.current)
      if (removed > 0) {
        publish(next)
        writeHistory(keyRef.current, next.history)
        if (!next.history.some((row) => row.id === selectedId)) setSelectedId('')
      }
      return removed
    },
  }

  return { ui, markSaved }
}

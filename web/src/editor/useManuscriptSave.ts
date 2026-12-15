import { useCallback, useEffect, useRef } from 'react'
import { presentError } from '../../../src/locale/apiCopy.ts'
import { ApiError } from '../lib/http.ts'
import { getLocale } from '../lib/locale.tsx'
import { isOverlayBlur } from '../components/LeaveDirty.tsx'
import { isStudioModalOpen } from '../lib/modalOpen.ts'
import { useSaveStatus } from '../components/saveStatus.tsx'

const MANUSCRIPT_AUTOSAVE_MS = 1200

export type SavedRevision = { revision: string; updatedAt?: string }

export type SaveRequest<TPatch, TResult extends SavedRevision> = {
  patch: TPatch
  label?: string
  onSaved?: (result: TResult, quiet: boolean) => void
}

type StageWrite = (expectedRevision: string) => Promise<SavedRevision>

type QueueItem<TPatch, TResult extends SavedRevision> = {
  request: SaveRequest<TPatch, TResult> | null
  stage?: StageWrite
  afterDraft?: boolean
  draftFirst?: boolean
  quiet: boolean
  promise: Promise<boolean>
  resolve: (saved: boolean) => void
}

function savedTimeOf(iso?: string): number | null {
  if (!iso) return null
  const at = Date.parse(iso)
  return Number.isFinite(at) ? at : null
}

/** 串行保存当前稿。远端合并只更新输入和比较基线，是否重存由这里统一决定。 */
export function useManuscriptSave<TPatch extends object, TResult extends SavedRevision>({
  revision,
  updatedAt,
  locked = false,
  send,
  buildCurrent,
  reload,
  onRemote,
}: {
  revision: string
  updatedAt?: string
  locked?: boolean
  send: (patch: TPatch, expectedRevision: string) => Promise<TResult>
  buildCurrent: () => SaveRequest<TPatch, TResult> | null
  reload?: () => Promise<TResult | null>
  onRemote: (next: TResult, allowAutoMerge: boolean) => 'merged' | 'conflict' | Promise<'merged' | 'conflict'>
}) {
  const { saving, savedAt, note, markSaved, showNote, clearNote, beginBusy, endBusy } = useSaveStatus(
    savedTimeOf(updatedAt),
  )
  const revisionRef = useRef(revision)
  const seenRevisionRef = useRef(revision)
  const lockedRef = useRef(locked)
  lockedRef.current = locked
  const sendRef = useRef(send)
  sendRef.current = send
  const buildCurrentRef = useRef(buildCurrent)
  buildCurrentRef.current = buildCurrent
  const reloadRef = useRef(reload)
  reloadRef.current = reload
  const onRemoteRef = useRef(onRemote)
  onRemoteRef.current = onRemote

  const queueRef = useRef<QueueItem<TPatch, TResult>[]>([])
  const activeItemRef = useRef<QueueItem<TPatch, TResult> | null>(null)
  const drainingRef = useRef(false)
  const conflictRef = useRef(false)
  const autoRebaseUsedRef = useRef(false)
  const fullWriteAfterConflictRef = useRef(false)
  const failedItemRef = useRef<QueueItem<TPatch, TResult> | null>(null)
  const timerRef = useRef(0)
  const idleWaitersRef = useRef<Array<() => void>>([])
  const generationRef = useRef(0)

  const clearScheduled = useCallback(() => window.clearTimeout(timerRef.current), [])

  const notifyIdle = useCallback(() => {
    const waiters = idleWaitersRef.current.splice(0)
    for (const resolve of waiters) resolve()
  }, [])

  const whenIdle = useCallback(() => {
    if (!drainingRef.current) return Promise.resolve()
    return new Promise<void>((resolve) => idleWaitersRef.current.push(resolve))
  }, [])

  const cancelQueue = useCallback(() => {
    generationRef.current += 1
    const items = queueRef.current.splice(0)
    for (const item of items) item.resolve(false)
    failedItemRef.current = null
    conflictRef.current = false
    notifyIdle()
  }, [notifyIdle])

  const applyRemote = useCallback(async (next: TResult, allowAutoMerge: boolean, fromConflict = false) => {
    revisionRef.current = next.revision
    seenRevisionRef.current = next.revision
    const decision = await onRemoteRef.current(next, allowAutoMerge)
    conflictRef.current = decision === 'conflict'
    if (decision === 'conflict') clearScheduled()
    else if (fromConflict) autoRebaseUsedRef.current = true
    return decision
  }, [clearScheduled])

  const receiveRemote = useCallback(async (next: TResult, refreshed = false) => {
    if (next.revision === seenRevisionRef.current) return
    const before = revisionRef.current
    await whenIdle()
    if (next.revision === seenRevisionRef.current) return
    if (before !== revisionRef.current) {
      if (refreshed) return
      const latest = await reloadRef.current?.().catch(() => null)
      if (latest) await receiveRemote(latest, true)
      return
    }
    const decision = await applyRemote(next, !conflictRef.current)
    if (decision === 'merged') void saveNowRef.current()
  }, [applyRemote, whenIdle])

  const drain = useCallback(async () => {
    if (drainingRef.current || conflictRef.current) return
    drainingRef.current = true
    const generation = generationRef.current
    const recordSaved = (result: SavedRevision) => {
      revisionRef.current = result.revision
      seenRevisionRef.current = result.revision
      fullWriteAfterConflictRef.current = false
      markSaved(savedTimeOf(result.updatedAt) ?? Date.now())
    }
    try {
      while (queueRef.current.length > 0 && !conflictRef.current) {
        const item = queueRef.current[0]
        const request = item.stage ? null : item.request ?? buildCurrentRef.current()
        if (!item.stage && !request) {
          queueRef.current.shift()
          item.resolve(true)
          continue
        }

        activeItemRef.current = item
        const started = beginBusy()
        if (!item.quiet) clearNote()
        let hold = false
        try {
          if (item.draftFirst) {
            const draft = buildCurrentRef.current()
            if (draft) {
              const draftResult = await sendRef.current(draft.patch, revisionRef.current) as TResult
              if (generation !== generationRef.current) break
              recordSaved(draftResult)
              draft.onSaved?.(draftResult, item.quiet)
            }
            item.draftFirst = false
          }
          const result = item.stage
            ? await item.stage(revisionRef.current)
            : await sendRef.current(request!.patch, revisionRef.current)
          if (generation !== generationRef.current) break
          queueRef.current.shift()
          item.resolve(true)
          recordSaved(result)
          autoRebaseUsedRef.current = false
          if (failedItemRef.current && !failedItemRef.current.stage && !failedItemRef.current.afterDraft) {
            failedItemRef.current = null
          }
          if (request && !item.stage) request.onSaved?.(result as TResult, item.quiet)
          if (item.stage || item.afterDraft) void enqueueRef.current(null, { quiet: true })
          if (!item.quiet && request?.label) {
            showNote(request.label)
            hold = true
          }
        } catch (error) {
          if (generation !== generationRef.current) break
          if (error instanceof ApiError && error.revision) revisionRef.current = error.revision
          if (error instanceof ApiError && error.status === 409 && error.revision) {
            conflictRef.current = true
            item.draftFirst = Boolean(item.stage || item.afterDraft)
            const latest = await reloadRef.current?.().catch(() => null) ?? null
            if (latest) await applyRemote(latest, !autoRebaseUsedRef.current, true)
            if (!conflictRef.current && !item.draftFirst && !item.stage && !item.afterDraft) item.request = null
            break
          }
          const message = error instanceof Error && error.message ? presentError(error.message, getLocale()) : ''
          showNote(message, true)
          if (item.stage || item.afterDraft) item.draftFirst = true
          queueRef.current.shift()
          item.resolve(false)
          failedItemRef.current = item
          break
        } finally {
          if (activeItemRef.current === item) activeItemRef.current = null
          await endBusy(started, hold)
        }
      }
    } finally {
      drainingRef.current = false
      if (queueRef.current.length > 0 && !conflictRef.current) void drain()
      else notifyIdle()
    }
  }, [beginBusy, clearNote, endBusy, markSaved, notifyIdle, showNote, applyRemote])

  const push = useCallback((
    request: SaveRequest<TPatch, TResult> | null,
    stage?: StageWrite,
    options: { quiet?: boolean; afterDraft?: boolean } = {},
  ) => {
    clearScheduled()
    if (lockedRef.current || conflictRef.current) return Promise.resolve(false)
    if (!stage && request === null) {
      const pending = queueRef.current.find((item) => item !== activeItemRef.current && !item.stage && item.request === null)
      if (pending) {
        if (!options.quiet) pending.quiet = false
        return pending.promise
      }
    }
    let resolve!: (saved: boolean) => void
    const promise = new Promise<boolean>((done) => { resolve = done })
    queueRef.current.push({
      request,
      stage,
      quiet: options.quiet ?? false,
      afterDraft: options.afterDraft,
      draftFirst: Boolean(stage || options.afterDraft),
      promise,
      resolve,
    })
    void drain()
    return promise
  }, [clearScheduled, drain])

  const enqueue = useCallback((request: SaveRequest<TPatch, TResult> | null, options: { quiet?: boolean } = {}) =>
    push(request, undefined, options), [push])
  const saveNow = useCallback(() => enqueue(null), [enqueue])
  const saveNowRef = useRef(saveNow)
  saveNowRef.current = saveNow
  const enqueueRef = useRef(enqueue)
  enqueueRef.current = enqueue
  const saveAfterDraft = useCallback((request: SaveRequest<TPatch, TResult>) =>
    push(request, undefined, { afterDraft: true }), [push])
  const saveAndStage = useCallback((stage: StageWrite) => push(null, stage), [push])
  const retry = useCallback(() => {
    const item = failedItemRef.current
    if (!item || conflictRef.current || lockedRef.current) return
    failedItemRef.current = null
    queueRef.current.push(item)
    void drain()
  }, [drain])

  const scheduleAutosave = useCallback(() => {
    clearScheduled()
    if (!lockedRef.current) timerRef.current = window.setTimeout(() => void enqueue(null, { quiet: true }), MANUSCRIPT_AUTOSAVE_MS)
  }, [clearScheduled, enqueue])

  const setRevision = useCallback((next: string) => {
    cancelQueue()
    revisionRef.current = next
    seenRevisionRef.current = next
    autoRebaseUsedRef.current = false
    fullWriteAfterConflictRef.current = false
  }, [cancelQueue])

  const resolveConflict = useCallback((nextRevision: string, keepMine = false) => {
    revisionRef.current = nextRevision
    seenRevisionRef.current = nextRevision
    conflictRef.current = false
    autoRebaseUsedRef.current = keepMine
    fullWriteAfterConflictRef.current = keepMine
    const item = queueRef.current[0]
    if (item && !item.draftFirst && !item.stage && !item.afterDraft) item.request = null
    if (queueRef.current.length === 0) void enqueue(null, { quiet: true })
    else void drain()
  }, [drain, enqueue])

  const acceptRemote = useCallback((nextRevision: string) => {
    revisionRef.current = nextRevision
    seenRevisionRef.current = nextRevision
    autoRebaseUsedRef.current = false
    fullWriteAfterConflictRef.current = false
    cancelQueue()
  }, [cancelQueue])

  useEffect(() => () => window.clearTimeout(timerRef.current), [])
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isOverlayBlur() || isStudioModalOpen() || lockedRef.current) return
      if (!(event.metaKey || event.ctrlKey) || event.key !== 's') return
      event.preventDefault()
      void saveNowRef.current()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return {
    saving, savedAt, note, markSaved, showNote, retry, enqueue, saveNow, saveAfterDraft, saveAndStage,
    scheduleAutosave, clearScheduled, setRevision, receiveRemote, acceptRemote,
    fullWriteAfterConflictRef, resolveConflict,
  }
}

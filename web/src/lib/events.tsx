import { useEffect, useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { isVideoLine } from '../../../src/core/kindBase.ts'
import type { AiDraftRemoteSession } from '../../../src/core/aiDraft.ts'
import { applyAiDraftEvent, hydrateAiDraftSessions } from './aiDraft.ts'
import { deskClientId, getJson, postJson } from './http.ts'
import { queryClient } from './query.ts'

type StudioEvent = {
  seq: number
  activityId: string
  at: string
  type:
    | 'item.created'
    | 'item.updated'
    | 'item.deleted'
    | 'stage.changed'
    | 'readiness.changed'
    | 'artifact.saved'
    | 'copied'
    | 'progress'
    | 'ai-draft'
  channel: string
  id: string
  revision?: string
  source: 'desk' | 'mcp' | 'fs'
  clientId?: string
  from?: string | boolean
  to?: string | boolean
  changed?: string[]
  kind?: string
  name?: string
  step?: string
  message?: string
  aiDraft?: boolean
  aiRevision?: number
  session?: AiDraftRemoteSession | null
}

export type ActivityRow = StudioEvent

export type ActivityState = {
  rows: ActivityRow[]
  ready: boolean
  loading: boolean
  hasMore: boolean
  nextBefore: number | null
  error: boolean
}

type ActivityPage = { rows: ActivityRow[]; nextBefore: number | null }

const EMPTY: ActivityState = {
  rows: [],
  ready: false,
  loading: false,
  hasMore: false,
  nextBefore: null,
  error: false,
}

const states = new Map<string, ActivityState>()
const seen = new Set<string>()
const inflight = new Set<string>()
const listeners = new Set<() => void>()
let progress = ''

function emitChange(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function keyOf(channel: string, id: string): string {
  return `${channel}/${id}`
}

function snapshotOf(key: string): ActivityState {
  return states.get(key) ?? EMPTY
}

function setState(key: string, patch: Partial<ActivityState>): void {
  states.set(key, { ...snapshotOf(key), ...patch })
}

/** 新记录按时间倒序插入，同一条 SSE 回放和落盘记录用 activityId 去重。 */
function insertRow(row: ActivityRow): void {
  if (seen.has(row.activityId)) return
  seen.add(row.activityId)
  const key = keyOf(row.channel, row.id)
  const rows = [...snapshotOf(key).rows, row].sort(
    (a, b) => b.at.localeCompare(a.at) || b.activityId.localeCompare(a.activityId),
  )
  setState(key, { rows })
}

async function loadPage(channel: string, id: string, before?: number): Promise<void> {
  const key = keyOf(channel, id)
  if (inflight.has(key)) return
  inflight.add(key)
  setState(key, { loading: true, error: false })
  emitChange()
  try {
    const query = new URLSearchParams({ channel, id, limit: '20' })
    if (before != null) query.set('before', String(before))
    const page = await getJson<ActivityPage>(`/api/activity?${query.toString()}`)
    for (const row of page.rows) insertRow(row)
    setState(key, { ready: true, loading: false, hasMore: page.nextBefore != null, nextBefore: page.nextBefore })
  } catch {
    setState(key, { ready: true, loading: false, error: true })
  } finally {
    inflight.delete(key)
    emitChange()
  }
}

function ensureActivity(channel: string, id: string): void {
  const state = snapshotOf(keyOf(channel, id))
  if (state.ready && !state.error) return
  void loadPage(channel, id)
}

export function useActivity(channel: string, id: string): ActivityState & { loadOlder: () => void } {
  const key = keyOf(channel, id)
  const state = useSyncExternalStore(subscribe, () => snapshotOf(key), () => snapshotOf(key))
  useEffect(() => ensureActivity(channel, id), [channel, id])
  return {
    ...state,
    loadOlder: () => {
      const current = snapshotOf(key)
      if (!current.hasMore || current.nextBefore == null) return
      void loadPage(channel, id, current.nextBefore)
    },
  }
}

export function useProgress(): string {
  return useSyncExternalStore(subscribe, () => progress, () => progress)
}

/** 复制成功的留痕交给服务端：落盘、广播，换浏览器也能看到。 */
export function noteCopied(channel: string, id: string): void {
  void postJson('/api/activity', { channel, id, type: 'copied', clientId: deskClientId }).catch((err) => {
    /* 记录失败不影响已经完成的复制，但要在控制台留下原因。 */
    console.error('activity write failed', err)
  })
}

function remember(event: StudioEvent): void {
  const consumedByDraft = applyAiDraftEvent(event)
  if (event.type === 'progress') {
    // AI 成稿进度已显示在弹窗、外框和平台/稿单流光里，不再重复弹全局进度条。
    progress = consumedByDraft ? '' : event.message ?? ''
    emitChange()
    return
  }
  if (event.type === 'ai-draft') {
    // 会话快照只更新弹窗、外框和平台/稿单流光，不进入文末操作记录。
    progress = ''
    emitChange()
    return
  }
  progress = ''
  // 作者自己在正文栏上保存，页头已经写着已保存。这条不进文末操作记录，避免正文被顶开。
  if (event.type === 'item.updated' && event.source === 'desk') {
    emitChange()
    return
  }
  insertRow(event)
  emitChange()
}

/** 进度只改瞬时条文。自己刚保存的回声不重载正在编辑的稿。 */
function refresh(client: QueryClient, event: StudioEvent): void {
  if (event.type === 'progress' || event.type === 'ai-draft') return
  if (event.type === 'item.deleted') {
    void client.invalidateQueries({ queryKey: ['queue'] })
    void client.invalidateQueries({ queryKey: ['templates', event.channel] })
    if (event.channel === 'wechat') {
      void client.invalidateQueries({ queryKey: ['articles'], exact: true })
      client.removeQueries({ queryKey: ['article', event.id] })
      return
    }
    const api = `/api/${event.channel}`
    const root = isVideoLine(event.channel) ? 'film' : 'outbox'
    void client.invalidateQueries({ queryKey: [root, api], exact: true })
    client.removeQueries({ queryKey: [root, api, event.id] })
    return
  }
  const ownEcho =
    event.clientId === deskClientId &&
    (event.type === 'item.updated' || event.type === 'item.created' || event.type === 'readiness.changed')
  void client.invalidateQueries({ queryKey: ['queue'] })
  if (event.channel === 'wechat') {
    void client.invalidateQueries({ queryKey: ['articles'], exact: true })
    if (!ownEcho) void client.invalidateQueries({ queryKey: ['article', event.id] })
    return
  }
  const api = `/api/${event.channel}`
  const root = isVideoLine(event.channel) ? 'film' : 'outbox'
  void client.invalidateQueries({ queryKey: [root, api], exact: true })
  if (!ownEcho) void client.invalidateQueries({ queryKey: [root, api, event.id] })
}

export function StudioEvents() {
  useEffect(() => {
    void hydrateAiDraftSessions()
    const source = new EventSource('/api/events')
    let needsRefresh = false
    source.onopen = () => {
      if (!needsRefresh) return
      needsRefresh = false
      // 断线期间可能漏掉 MCP、AI 成稿进度或文件写入事件。重连后补拉会话并重取当前活跃的稿件。
      void hydrateAiDraftSessions()
      for (const key of [['article'], ['outbox'], ['film']]) {
        void queryClient.invalidateQueries({ queryKey: key })
      }
    }
    source.onerror = () => {
      needsRefresh = true
    }
    source.onmessage = (message) => {
      const event = JSON.parse(message.data) as StudioEvent
      remember(event)
      refresh(queryClient, event)
    }
    return () => source.close()
  }, [])
  return null
}

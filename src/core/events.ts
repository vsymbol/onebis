import { EventEmitter } from 'node:events'
import type { Stage } from './status.ts'
import type { AiDraftRemoteSession } from './aiDraft.ts'
import { appendActivity } from './activity.ts'

export type EventOrigin = 'desk' | 'mcp' | 'fs'

export type StudioEvent =
  | { type: 'item.created'; channel: string; id: string; revision: string; source: EventOrigin; clientId?: string }
  | { type: 'item.updated'; channel: string; id: string; revision: string; source: EventOrigin; clientId?: string; changed?: string[] }
  | { type: 'item.deleted'; channel: string; id: string; source: EventOrigin; clientId?: string }
  | { type: 'stage.changed'; channel: string; id: string; from: Stage; to: Stage; source: EventOrigin; clientId?: string }
  | { type: 'readiness.changed'; channel: string; id: string; from: boolean; to: boolean; source: EventOrigin; clientId?: string }
  | { type: 'artifact.saved'; channel: string; id: string; kind: 'note' | 'review'; name: string; source: EventOrigin; clientId?: string }
  | { type: 'copied'; channel: string; id: string; source: EventOrigin; clientId?: string }
  | { type: 'progress'; channel: string; id: string; stage: Stage; step: string; message: string; source: EventOrigin; clientId?: string; aiDraft?: true }
  | { type: 'ai-draft'; channel: string; id: string; source: EventOrigin; aiRevision: number; session: AiDraftRemoteSession | null }

export type StoredEvent = StudioEvent & { seq: number; at: string; activityId: string }

type EventHub = {
  bus: EventEmitter
  history: StoredEvent[]
  recentRevision: Map<string, number>
  seq: number
}

/**
 * Vite 把 web/vite.config.ts 单独打包加载，接口和内容监听会各拿到一份模块。
 * 事件总线必须是进程级单例，否则监听产生的变更进不了 SSE，写稿回显也压不住。
 */
const HUB_KEY = Symbol.for('onebis.event-hub')
const scope = globalThis as unknown as Record<symbol, EventHub | undefined>
const hub: EventHub = (scope[HUB_KEY] ??= {
  bus: new EventEmitter(),
  history: [] as StoredEvent[],
  recentRevision: new Map<string, number>(),
  seq: 0,
})
hub.bus.setMaxListeners(0)

const HISTORY_LIMIT = 200

/** 只保留最近几秒的写入摘要，供文件监听判断回声，避免这张表随会话一直增长。 */
export function markRevisionEmitted(channel: string, id: string, revision: string): void {
  const now = Date.now()
  for (const [key, at] of hub.recentRevision) {
    if (now - at > 5000) hub.recentRevision.delete(key)
  }
  hub.recentRevision.set(`${channel}/${id}/${revision}`, now)
}

export function emitStudioEvent(event: StudioEvent): StoredEvent {
  hub.seq += 1
  const at = new Date().toISOString()
  const stored = { ...event, seq: hub.seq, at, activityId: `${at}#${hub.seq}` } as StoredEvent
  hub.history.push(stored)
  if (hub.history.length > HISTORY_LIMIT) hub.history.shift()
  if (event.type === 'item.created' || event.type === 'item.updated') {
    markRevisionEmitted(event.channel, event.id, event.revision)
  }
  appendActivity(stored)
  hub.bus.emit('event', stored)
  return stored
}

/**
 * 一次写入统一发两种事件：新建或更新，以及真正变化的导出条件。
 * 新建不再补一条条件事件，item.created 已经把状态说清。
 */
export function emitItemWrite(write: {
  channel: string
  id: string
  revision: string
  source: EventOrigin
  clientId?: string
  changed?: string[]
  created?: boolean
  beforeReady?: boolean | null
  afterReady?: boolean | null
}): void {
  if (write.created) {
    emitStudioEvent({
      type: 'item.created',
      channel: write.channel,
      id: write.id,
      revision: write.revision,
      source: write.source,
      clientId: write.clientId,
    })
    return
  }
  emitStudioEvent({
    type: 'item.updated',
    channel: write.channel,
    id: write.id,
    revision: write.revision,
    source: write.source,
    clientId: write.clientId,
    ...(write.changed && write.changed.length > 0 ? { changed: write.changed } : {}),
  })
  if (write.beforeReady != null && write.afterReady != null && write.beforeReady !== write.afterReady) {
    emitStudioEvent({
      type: 'readiness.changed',
      channel: write.channel,
      id: write.id,
      from: write.beforeReady,
      to: write.afterReady,
      source: write.source,
      clientId: write.clientId,
    })
  }
}

/** 阶段变化统一发阶段事件，再补真正变化的导出条件。 */
export function emitStageChange(change: {
  channel: string
  id: string
  revision: string
  from: Stage
  to: Stage
  source: EventOrigin
  clientId?: string
  beforeReady: boolean
  afterReady: boolean
}): void {
  emitStudioEvent({
    type: 'stage.changed',
    channel: change.channel,
    id: change.id,
    from: change.from,
    to: change.to,
    source: change.source,
    clientId: change.clientId,
  })
  markRevisionEmitted(change.channel, change.id, change.revision)
  if (change.beforeReady !== change.afterReady) {
    emitStudioEvent({
      type: 'readiness.changed',
      channel: change.channel,
      id: change.id,
      from: change.beforeReady,
      to: change.afterReady,
      source: change.source,
      clientId: change.clientId,
    })
  }
}

/** 文件监听在服务刚发出同一 revision 时不再重复发 item.updated。 */
export function revisionJustEmitted(channel: string, id: string, revision: string, windowMs = 1000): boolean {
  const at = hub.recentRevision.get(`${channel}/${id}/${revision}`)
  return at != null && Date.now() - at < windowMs
}

export function subscribeStudioEvents(listener: (event: StoredEvent) => void): () => void {
  hub.bus.on('event', listener)
  return () => hub.bus.off('event', listener)
}

export function eventsSince(lastId: number): StoredEvent[] {
  return hub.history.filter((event) => event.seq > lastId)
}

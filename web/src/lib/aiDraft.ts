import { useCallback, useSyncExternalStore } from 'react'
import type {
  AiDraftDoneSteps,
  AiDraftLogEntry,
  AiDraftRemoteSession,
} from '../../../src/core/aiDraft.ts'
import { deleteJson, getJson, postJson } from './http.ts'

/**
 * 各稿件的「AI 成稿」会话。等待调用、运行、完成与日志由本地服务进程保存；
 * 这里只是当前页面的镜像：刷新或重连后从 /api/ai-draft/sessions 恢复，
 * idle 只是尚未复制指令的本地草稿输入。
 */
type AiDraftPhase = 'idle' | 'copied' | 'running' | 'done' | 'failed'

export type AiDraftSession = {
  phase: AiDraftPhase
  idea: string
  /** 当前高亮的环轨节点：0 提交想法，1–4 执行步骤。 */
  active: number
  done: AiDraftDoneSteps
  log: AiDraftLogEntry[]
  panelOpen: boolean
  /** 有值表示这条会话来自服务端；本地草稿为 undefined。 */
  remoteRevision?: number
}

type AiDraftSnapshot = { revision: number; sessions: AiDraftRemoteSession[] }

const sessions = new Map<string, AiDraftSession>()
const listeners = new Set<() => void>()
let runningKeys: readonly string[] = []
let runningChannels: readonly string[] = []
let hydration: Promise<void> | null = null

const aiDraftKey = (channel: string, id: string) => `${channel}/${id}`

/** 需要自动恢复弹窗或流光提示的阶段：仍在等待外部 AI 调用，或正在成稿。 */
function needsAttention(phase: AiDraftPhase): boolean {
  return phase === 'copied' || phase === 'running'
}

function publish(): void {
  const keys: string[] = []
  for (const [key, session] of sessions) if (session.phase === 'running') keys.push(key)
  const changed = keys.length !== runningKeys.length || keys.some((key, index) => key !== runningKeys[index])
  if (changed) {
    runningKeys = keys
    runningChannels = [...new Set(keys.map((key) => key.slice(0, key.indexOf('/'))))]
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const getRunningKeys = () => runningKeys
const getRunningChannels = () => runningChannels

function blankSession(idea = ''): AiDraftSession {
  return { phase: 'idle', idea, active: 0, done: [false, false, false, false, false], log: [], panelOpen: false }
}

function fromRemote(remote: AiDraftRemoteSession, panelOpen: boolean): AiDraftSession {
  return {
    phase: remote.phase,
    idea: remote.idea,
    active: remote.active,
    done: [...remote.done] as AiDraftDoneSteps,
    log: remote.log.map((entry) => ({ ...entry })),
    panelOpen,
    remoteRevision: remote.revision,
  }
}

function update(key: string, patch: Partial<AiDraftSession>): void {
  const current = sessions.get(key)
  if (!current) return
  sessions.set(key, { ...current, ...patch })
  publish()
}

export function getAiDraftSession(channel: string, id: string): AiDraftSession | null {
  return sessions.get(aiDraftKey(channel, id)) ?? null
}

export function useAiDraftSession(channel: string, id: string): AiDraftSession | null {
  const key = aiDraftKey(channel, id)
  const read = useCallback(() => sessions.get(key) ?? null, [key])
  return useSyncExternalStore(subscribe, read, read)
}

export function useRunningAiDraftKeys(): readonly string[] {
  return useSyncExternalStore(subscribe, getRunningKeys, getRunningKeys)
}

export function getRunningAiDraftKeys(): readonly string[] {
  return runningKeys
}

export function useRunningAiDraftChannels(): readonly string[] {
  return useSyncExternalStore(subscribe, getRunningChannels, getRunningChannels)
}

export function setAiDraftIdea(channel: string, id: string, idea: string): void {
  const key = aiDraftKey(channel, id)
  const current = sessions.get(key)
  if (!current || current.phase !== 'idle') return
  update(key, { idea })
}

/** 点开「AI 成稿」：没有会话时创建待填写会话。 */
export function openAiDraft(channel: string, id: string): void {
  const key = aiDraftKey(channel, id)
  const current = sessions.get(key)
  if (!current) {
    sessions.set(key, { ...blankSession(), panelOpen: true })
    publish()
    return
  }
  if (!current.panelOpen) update(key, { panelOpen: true })
}

/** 切到等待调用或正在成稿的稿件时恢复弹窗；未发起或已完成的不再自动弹出。 */
export function activateAiDraft(channel: string, id: string): void {
  const key = aiDraftKey(channel, id)
  const current = sessions.get(key)
  if (!current || !needsAttention(current.phase) || current.panelOpen) return
  update(key, { panelOpen: true })
}

export function dismissAiDraft(channel: string, id: string): void {
  const current = sessions.get(aiDraftKey(channel, id))
  if (!current?.panelOpen) return
  update(aiDraftKey(channel, id), { panelOpen: false })
}

/** 复制指令后由服务端建立等待会话；刷新页面后仍能恢复「等待 AI 调用」。 */
export async function markAiDraftCopied(channel: string, id: string, idea: string): Promise<void> {
  const key = aiDraftKey(channel, id)
  const { session: remote } = await postJson<{ session: AiDraftRemoteSession }>('/api/ai-draft/sessions', {
    channel,
    id,
    idea,
  })
  const current = sessions.get(key)
  if (current?.remoteRevision != null && current.remoteRevision > remote.revision) return
  sessions.set(key, fromRemote(remote, current?.panelOpen ?? true))
  publish()
}

/** 「再写一轮」：先回到本地待填写，再清掉服务端记录；失败时恢复原状态。 */
export async function restartAiDraft(channel: string, id: string): Promise<void> {
  const key = aiDraftKey(channel, id)
  const current = sessions.get(key)
  if (!current) return
  sessions.set(key, { ...blankSession(current.idea), panelOpen: true })
  publish()
  try {
    await deleteJson(`/api/ai-draft/sessions/${encodeURIComponent(channel)}/${encodeURIComponent(id)}`)
  } catch (error) {
    if (!sessions.get(key)?.remoteRevision) {
      sessions.set(key, current)
      publish()
    }
    throw error
  }
}

/** 从服务端拉取全量会话；按修订号保留已通过 SSE 到达的更新状态。 */
export function hydrateAiDraftSessions(): Promise<void> {
  if (hydration) return hydration
  hydration = (async () => {
    try {
      const snapshot = await getJson<AiDraftSnapshot>('/api/ai-draft/sessions')
      let changed = false
      const seen = new Set<string>()
      for (const remote of snapshot.sessions) {
        const key = aiDraftKey(remote.channel, remote.id)
        seen.add(key)
        const current = sessions.get(key)
        if (current?.remoteRevision != null && current.remoteRevision > remote.revision) continue
        sessions.set(key, fromRemote(remote, current?.panelOpen ?? needsAttention(remote.phase)))
        changed = true
      }
      for (const [key, current] of [...sessions]) {
        if (seen.has(key) || current.remoteRevision == null) continue
        if (current.remoteRevision < snapshot.revision) {
          sessions.delete(key)
          changed = true
        }
      }
      if (changed) publish()
    } catch {
      /* 本地服务暂不可用时保留当前状态，SSE 重连后会再次拉取。 */
    } finally {
      hydration = null
    }
  })()
  return hydration
}

type AiDraftWireEvent = {
  type: string
  channel?: string
  id?: string
  aiRevision?: number
  session?: AiDraftRemoteSession | null
  aiDraft?: boolean
}

/** 把工作台 SSE 事件接到会话镜像：会话快照以服务端为准；返回是否已由 AI 成稿消费。 */
export function applyAiDraftEvent(event: AiDraftWireEvent): boolean {
  if (!event.channel || !event.id) return false
  const key = aiDraftKey(event.channel, event.id)
  if (event.type === 'item.deleted') {
    if (sessions.delete(key)) publish()
    return false
  }
  if (event.type === 'ai-draft') {
    if (typeof event.aiRevision !== 'number') return false
    const current = sessions.get(key)
    if (current?.remoteRevision != null && current.remoteRevision >= event.aiRevision) return true
    if (event.session) {
      sessions.set(key, fromRemote(event.session, current?.panelOpen ?? needsAttention(event.session.phase)))
    } else if (current?.remoteRevision != null) {
      sessions.delete(key)
    }
    publish()
    return true
  }
  if (event.type === 'progress') return Boolean(event.aiDraft)
  return false
}
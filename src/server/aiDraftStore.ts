import {
  AI_DRAFT_LOG_LIMIT,
  aiDraftStepPosition,
  type AiDraftDoneSteps,
  type AiDraftFinishStatus,
  type AiDraftRemoteSession,
} from '../core/aiDraft.ts'
import { emitStudioEvent, subscribeStudioEvents } from '../core/events.ts'

/**
 * AI 成稿会话的服务端权威存储：等待调用、运行中、已完成与日志都留在本地服务工作进程。
 * 页面刷新、切稿或关闭前端都不会打断；真正退出程序时随服务进程一起结束。
 */
type AiDraftStore = {
  sessions: Map<string, AiDraftRemoteSession>
  revision: number
  nextLogId: number
  reportedRunning: number
  watching: boolean
}

const STORE_KEY = Symbol.for('onebis.ai-draft-sessions')
const globalRef = globalThis as typeof globalThis & { [STORE_KEY]?: AiDraftStore }
const store: AiDraftStore = (globalRef[STORE_KEY] ??= {
  sessions: new Map(),
  revision: 0,
  nextLogId: 0,
  reportedRunning: 0,
  watching: false,
})

const sessionKey = (channel: string, id: string) => `${channel}/${id}`

function runningCount(): number {
  let count = 0
  for (const session of store.sessions.values()) if (session.phase === 'running') count += 1
  return count
}

/** 桌面主进程按运行中数量决定退出前是否提示；浏览器或命令行启动没有 IPC 通道时跳过。 */
function notifyParent(): void {
  const running = runningCount()
  if (running === store.reportedRunning) return
  store.reportedRunning = running
  if (process.env.ELECTRON_RUN_AS_NODE !== '1' || typeof process.send !== 'function' || process.connected === false) return
  try {
    process.send({ onebisAiDraft: { running } })
  } catch {
    /* 父进程已经退出时无需再报状态。 */
  }
}

function commit(
  channel: string,
  id: string,
  next: Omit<AiDraftRemoteSession, 'revision'> | null,
): AiDraftRemoteSession | null {
  store.revision += 1
  const session = next ? { ...next, revision: store.revision } : null
  const key = sessionKey(channel, id)
  if (session) store.sessions.set(key, session)
  else store.sessions.delete(key)
  emitStudioEvent({ type: 'ai-draft', channel, id, source: 'desk', aiRevision: store.revision, session })
  notifyParent()
  return session
}

/** 复制指令后由界面发起：建立等待 AI 调用的会话，保留用户填写的写作想法。 */
export function startAiDraftSession(channel: string, id: string, idea: string): AiDraftRemoteSession {
  const existing = store.sessions.get(sessionKey(channel, id))
  if (existing?.phase === 'running') return existing
  return commit(channel, id, {
    channel,
    id,
    phase: 'copied',
    idea,
    active: 1,
    done: [true, false, false, false, false],
    log: [],
  })!
}

function appendLog(log: AiDraftRemoteSession['log'], message: string): AiDraftRemoteSession['log'] {
  const text = message.trim()
  if (!text) return log
  return [...log, { id: ++store.nextLogId, text }].slice(-AI_DRAFT_LOG_LIMIT)
}

/**
 * 外部 AI 通过 start_ai_draft 通知开始：会话进入运行态并记录启动说明。
 * 首次稿件工具调用若早于 start_ai_draft，也会先把等待会话切到运行态，之后仍可补上启动说明。
 */
export function applyAiDraftStart(channel: string, id: string, message = ''): boolean {
  const session = store.sessions.get(sessionKey(channel, id))
  if (!session || (session.phase !== 'copied' && session.phase !== 'running')) return false
  if (session.phase === 'running' && session.active > 1) return false
  const text = message.trim()
  const repeated = text !== '' && session.log.at(-1)?.text === text
  const log = repeated ? session.log : appendLog(session.log, text)
  if (session.phase === 'running' && log === session.log) return true
  commit(channel, id, { ...session, phase: 'running', active: 1, done: [true, false, false, false, false], log })
  return true
}

/** 外部 AI 已开始调用 MCP 操作这篇稿件：等待会话立刻转为运行态，三栏流光不再等第一条进度。 */
export function markAiDraftStarted(channel: string, id: string): boolean {
  const session = store.sessions.get(sessionKey(channel, id))
  if (!session || session.phase !== 'copied') return false
  return applyAiDraftStart(channel, id)
}

/** 「再写一轮」或删除稿件时清掉服务端会话；界面保留本地的待填写输入。 */
export function resetAiDraftSession(channel: string, id: string): void {
  if (!store.sessions.has(sessionKey(channel, id))) return
  commit(channel, id, null)
}

/** 外部 AI 通过 finish_ai_draft 通知结束：写入完成态或未完成态，并停止所有运行中提示。 */
export function applyAiDraftFinish(
  channel: string,
  id: string,
  status: AiDraftFinishStatus,
  message = '',
): boolean {
  const session = store.sessions.get(sessionKey(channel, id))
  if (!session || (session.phase !== 'copied' && session.phase !== 'running')) return false
  const completed = status === 'completed'
  commit(channel, id, {
    ...session,
    phase: completed ? 'done' : 'failed',
    active: completed ? 4 : session.active,
    done: completed ? [true, true, true, true, true] : session.done,
    log: appendLog(session.log, message),
  })
  return true
}

/** MCP 伴生进程转回的 report_progress：只有已发起且仍在等待或运行的会话才被消费。 */
export function applyAiDraftProgress(event: {
  channel: string
  id: string
  step: string
  message: string
}): boolean {
  const session = store.sessions.get(sessionKey(event.channel, event.id))
  if (!session || (session.phase !== 'copied' && session.phase !== 'running')) return false
  const active = aiDraftStepPosition(event.step)
  if (active === null) return true
  const done: AiDraftDoneSteps = [true, active > 1, active > 2, active > 3, false]
  commit(event.channel, event.id, {
    ...session,
    phase: 'running',
    active,
    done,
    log: appendLog(session.log, event.message),
  })
  return true
}

export function aiDraftSessionsSnapshot(): { revision: number; sessions: AiDraftRemoteSession[] } {
  return { revision: store.revision, sessions: [...store.sessions.values()] }
}

// 稿件删除时清理它的会话，避免之后复用同一 id 时带出旧进度。
if (!store.watching) {
  store.watching = true
  subscribeStudioEvents((event) => {
    if (event.type !== 'item.deleted') return
    if (store.sessions.has(sessionKey(event.channel, event.id))) commit(event.channel, event.id, null)
  })
}
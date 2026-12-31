import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { buildAiDraftInstruction } from '../../../src/core/aiDraft.ts'
import { AI_DRAFT_ICONS } from './AiDraftIcons.tsx'
import { DESK_MARK } from './deskMarks.tsx'
import { TOOL_MARK } from './toolMarks.tsx'
import { Button } from '../ui/Button'
import { notify } from '../ui/Toast'
import { useCopy } from '../lib/locale.tsx'
import { copyText } from '../lib/shipPng.ts'
import { notifyCopyFailed } from '../lib/copyFeedback.ts'
import { isStudioModalOpen } from '../lib/modalOpen.ts'
import type { PieceTarget } from '../desk/DeletePieceDialog.tsx'
import {
  activateAiDraft,
  dismissAiDraft,
  markAiDraftCopied,
  openAiDraft,
  restartAiDraft,
  setAiDraftIdea,
  useAiDraftSession,
  type AiDraftSession,
} from '../lib/aiDraft.ts'

const NODE_POSITIONS = [
  { x: 84, y: 24, lx: -8, ly: 10 },
  { x: 137.2, y: 62.7, lx: 43.8, ly: 4.3 },
  { x: 116.9, y: 125.3, lx: 39.1, ly: 41.2 },
  { x: 51.1, y: 125.3, lx: 0.9, ly: 41.2 },
  { x: 30.8, y: 62.7, lx: -3.7, ly: 6.4 },
] as const
const LOG_ROW_PX = 21
const LOG_STAR_PATH = 'M10.5 3.6c.8 4.5 2.4 6.1 6.9 6.9-4.5.8-6.1 2.4-6.9 6.9-.8-4.5-2.4-6.1-6.9-6.9 4.5-.8 6.1-2.4 6.9-6.9z'

type NodeState = 'pending' | 'current' | 'active' | 'done'

function nodeState(session: AiDraftSession, index: number): NodeState {
  if (session.phase === 'done') return 'done'
  if (session.phase === 'idle') return index === 0 ? 'current' : 'pending'
  if (session.done[index]) return 'done'
  if (session.phase === 'running' && index === session.active) return 'active'
  if (session.phase === 'copied' && index === session.active) return 'current'
  return 'pending'
}

function arcProgress(session: AiDraftSession): number {
  if (session.phase === 'done') return 1
  if (session.phase === 'running' || session.phase === 'failed') return session.active / 5
  return 0
}

/** 正文栏页头的「AI 成稿」入口。 */
export function AiDraftTrigger({ piece, disabled }: { piece: PieceTarget; disabled?: boolean }) {
  const copy = useCopy()
  const session = useAiDraftSession(piece.line, piece.id)
  const running = session?.phase === 'running'
  return (
    <Button
      variant="secondary"
      size="md"
      className={running ? 'ai-draft-trigger is-running' : 'ai-draft-trigger'}
      aria-haspopup="dialog"
      aria-expanded={session?.panelOpen ? true : undefined}
      title={copy.aiDraft.action}
      disabled={disabled}
      onClick={() => {
        if (session?.panelOpen) dismissAiDraft(piece.line, piece.id)
        else openAiDraft(piece.line, piece.id)
      }}
    >
      <TOOL_MARK.write aria-hidden className="ai-draft-trigger-icon" />
      {copy.aiDraft.action}
    </Button>
  )
}

/** 浮在中栏的 AI 成稿弹窗；收起后由正文栏外框显示运行流光。 */
export function AiDraftOverlay({ piece }: { piece: PieceTarget }) {
  const copy = useCopy()
  const channel = piece.line
  const id = piece.id
  const session = useAiDraftSession(channel, id)
  const popRef = useRef<HTMLDivElement>(null)
  const ideaRef = useRef<HTMLTextAreaElement>(null)
  const previousPhase = useRef<AiDraftSession['phase'] | undefined>(session?.phase)
  const [justDone, setJustDone] = useState(false)
  const open = Boolean(session?.panelOpen)
  const running = session?.phase === 'running'
  const sessionPhase = session?.phase

  useEffect(() => {
    activateAiDraft(channel, id)
  }, [channel, id])

  // 运行→完成的瞬间播一次落印收尾：标题着色压印、节点依次泛彩后回到完成态。
  useEffect(() => {
    if (sessionPhase === undefined) return
    const previous = previousPhase.current
    previousPhase.current = sessionPhase
    if (sessionPhase !== 'done' || previous !== 'running') return
    setJustDone(true)
    const timer = window.setTimeout(() => setJustDone(false), 1900)
    return () => window.clearTimeout(timer)
  }, [sessionPhase])

  // 点击弹窗和入口以外的任意区域、按 Esc 都收起弹窗，平台栏和稿单仍可继续操作。
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (!target || target.closest('.ai-draft-popover') || target.closest('.ai-draft-trigger')) return
      dismissAiDraft(channel, id)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || isStudioModalOpen()) return
      dismissAiDraft(channel, id)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, channel, id])

  // AI 运行期间锁住中栏正文：键盘、粘贴、焦点和指针都不能改动稿件，但滚轮仍可浏览。
  useEffect(() => {
    if (!running) return
    const pane = popRef.current?.closest('.pane-doc-ship') as HTMLElement | null
    if (!pane) return
    const scroll = pane.querySelector<HTMLElement>('.ship-scroll')
    if (!scroll) return
    const active = document.activeElement
    if (active instanceof HTMLElement && scroll.contains(active)) active.blur()
    const inEditor = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest('.ship-scroll'))
    const onBeforeInput = (event: Event) => {
      if (inEditor(event.target)) event.preventDefault()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || !inEditor(event.target)) return
      event.preventDefault()
    }
    const onFocusIn = (event: FocusEvent) => {
      if (!inEditor(event.target)) return
      const popup = popRef.current
      if (popup && !popup.classList.contains('is-hidden')) popup.focus({ preventScroll: true })
      else if (event.target instanceof HTMLElement) event.target.blur()
    }
    scroll.addEventListener('beforeinput', onBeforeInput, true)
    scroll.addEventListener('keydown', onKeyDown, true)
    scroll.addEventListener('focusin', onFocusIn)
    return () => {
      scroll.removeEventListener('beforeinput', onBeforeInput, true)
      scroll.removeEventListener('keydown', onKeyDown, true)
      scroll.removeEventListener('focusin', onFocusIn)
    }
  }, [running, channel, id])

  // 打开待填写弹窗或点「再写一轮」后，焦点回到写作想法输入框。
  useEffect(() => {
    if (!open || session?.phase !== 'idle') return
    ideaRef.current?.focus({ preventScroll: true })
  }, [open, session?.phase, channel, id])

  if (!session) return null

  const phase = session.phase
  const editing = phase === 'idle' || phase === 'copied'
  const showLog = phase === 'running' || phase === 'done' || phase === 'failed'
  const step = copy.aiDraft.steps
  const title = phase === 'idle' || phase === 'copied'
    ? copy.aiDraft.submitTitle
    : phase === 'running'
      ? step[session.active]?.label ?? copy.aiDraft.writing
      : phase === 'failed'
        ? copy.aiDraft.failedTitle
        : copy.aiDraft.doneTitle
  const status = phase === 'copied'
    ? copy.aiDraft.waiting
    : phase === 'running'
      ? `${copy.aiDraft.writing} · ${session.active + 1}/${step.length}`
      : phase === 'done'
        ? copy.aiDraft.savedStatus
        : phase === 'failed'
          ? copy.aiDraft.failedStatus
          : ''
  const center = phase === 'done'
    ? copy.aiDraft.centerDone
    : phase === 'failed'
      ? copy.aiDraft.centerFailed
      : phase === 'running'
        ? copy.aiDraft.centerRunning
        : phase === 'copied'
          ? copy.aiDraft.centerCopied
          : copy.aiDraft.centerIdle
  const logRows = session.log.length > 0
    ? session.log.map((entry, index) => ({
        key: String(entry.id),
        text: entry.text,
        done: phase !== 'running' || index < session.log.length - 1,
      }))
    : showLog
      ? [{
          key: 'placeholder',
          text: phase === 'done'
            ? copy.aiDraft.savedStatus
            : phase === 'failed'
              ? copy.aiDraft.failedLog
              : copy.aiDraft.logWaiting,
          done: phase !== 'running',
        }]
      : []
  const logShift = (3 - logRows.length) * LOG_ROW_PX

  function notifySyncFailed(error: unknown) {
    notify(copy.aiDraft.syncFailed, error instanceof Error ? error.message : undefined, undefined, false)
  }

  async function copyInstructions() {
    if (!session) return
    const idea = session.idea
    const platform = (copy.channel as Record<string, string>)[channel] ?? channel
    try {
      await copyText(buildAiDraftInstruction({ channel, id, platform, idea }))
    } catch (error) {
      notifyCopyFailed(error)
      return
    }
    try {
      await markAiDraftCopied(channel, id, idea)
    } catch (error) {
      notifySyncFailed(error)
    }
  }

  async function restart() {
    try {
      await restartAiDraft(channel, id)
    } catch (error) {
      notifySyncFailed(error)
    }
  }

  return (
    <div
      ref={popRef}
      className={[
        'ai-draft-popover',
        `is-${phase}`,
        open ? 'is-open' : 'is-hidden',
        running ? 'is-running' : '',
        justDone ? 'is-just-done' : '',
      ].filter(Boolean).join(' ')}
      role="dialog"
      aria-label={copy.aiDraft.title}
      aria-modal="false"
      tabIndex={-1}
      inert={open ? undefined : true}
    >
      <div className="ai-draft-head">
        <div className="ai-draft-title">
          <h2>{copy.aiDraft.title}</h2>
          {status ? (
            <span
              className={
                phase === 'copied'
                  ? 'ai-draft-status is-wait'
                  : phase === 'done'
                    ? 'ai-draft-status is-done'
                    : phase === 'failed'
                      ? 'ai-draft-status is-failed'
                      : 'ai-draft-status'
              }
              role="status"
            >
              {status}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="ai-draft-collapse"
          aria-label={copy.aiDraft.collapse}
          title={copy.aiDraft.collapse}
          onClick={() => dismissAiDraft(channel, id)}
        >
          <DESK_MARK.chevronUp aria-hidden />
        </button>
      </div>

      <div className="ai-draft-body">
        <div className="ai-draft-rail" aria-label={copy.aiDraft.title}>
          <div className="ai-draft-ring">
            <svg className="ai-draft-ring-svg" viewBox="0 0 168 160" aria-hidden="true">
              <circle className="ai-draft-ring-track" cx="84" cy="80" r="56" />
              <circle
                className="ai-draft-ring-arc"
                cx="84"
                cy="80"
                r="56"
                pathLength={100}
                transform="rotate(-90 84 80)"
                style={{ strokeDashoffset: 100 - arcProgress(session) * 100 }}
              />
            </svg>
            <div className="ai-draft-ring-center" role="status" aria-live="polite">
              {center}
            </div>
            {NODE_POSITIONS.map((position, index) => {
              const Icon = AI_DRAFT_ICONS[index] ?? AI_DRAFT_ICONS[0]
              const state = nodeState(session, index)
              const item = step[index]
              const label = item?.label ?? ''
              const stateText = state === 'done'
                ? copy.aiDraft.centerDone
                : state === 'active'
                  ? copy.aiDraft.centerRunning
                  : state === 'current'
                    ? (phase === 'idle' ? copy.aiDraft.centerIdle : copy.aiDraft.centerCopied)
                    : ''
              const style = {
                left: `${position.x}px`,
                top: `${position.y}px`,
                '--ai-node-x': `${position.lx}px`,
                '--ai-node-y': `${position.ly}px`,
                '--ai-node-i': index,
              } as CSSProperties
              return (
                <div
                  key={label}
                  className={`ai-loop-node is-${state}`}
                  style={style}
                  role="img"
                  aria-label={`${String(index + 1).padStart(2, '0')} ${label}${stateText ? ` · ${stateText}` : ''}`}
                  title={label}
                >
                  <Icon aria-hidden />
                  <i>{String(index + 1).padStart(2, '0')}</i>
                </div>
              )
            })}
          </div>
        </div>

        <div className="ai-draft-side">
          <div className="ai-draft-side-head">
            <strong>{title}</strong>
          </div>
          <div className="ai-draft-side-mid">
            {editing ? (
              <textarea
                ref={ideaRef}
                className="ai-draft-idea"
                rows={4}
                spellCheck={false}
                readOnly={phase !== 'idle'}
                value={session.idea}
                placeholder={copy.aiDraft.placeholder}
                aria-label={copy.aiDraft.ideaLabel}
                onChange={(event) => setAiDraftIdea(channel, id, event.target.value)}
              />
            ) : (
              <div className="ai-draft-log" aria-label={copy.aiDraft.title} aria-live="polite">
                <div className="ai-draft-log-track" style={{ transform: `translateY(${logShift}px)` }}>
                  {logRows.map((row) => (
                    <div key={row.key} className={row.done ? 'ai-draft-log-row is-done' : 'ai-draft-log-row is-active'}>
                      <span className="ai-draft-log-icon" aria-hidden="true">
                        {row.done ? (
                          <svg className="ai-log-check" viewBox="0 0 16 16">
                            <path d="M3.3 8.3 6.5 11.3 12.4 4.9" />
                          </svg>
                        ) : (
                          <svg className="ai-log-star" viewBox="0 0 24 24">
                            <path className="ai-log-star-base" d={LOG_STAR_PATH} />
                            <path className="ai-log-star-run" pathLength={100} d={LOG_STAR_PATH} />
                          </svg>
                        )}
                      </span>
                      <span className="ai-draft-log-text" title={row.text}>{row.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="ai-draft-action">
            {phase === 'running' ? null : phase === 'done' || phase === 'failed' ? (
              <button type="button" className="ai-draft-button is-primary" onClick={() => void restart()}>
                <DESK_MARK.repeat aria-hidden />
                {copy.aiDraft.onceMore}
              </button>
            ) : (
              <button
                type="button"
                className={phase === 'copied' ? 'ai-draft-button is-copied' : 'ai-draft-button is-primary'}
                disabled={!session.idea.trim()}
                onClick={() => void copyInstructions()}
              >
                {phase === 'copied' ? <DESK_MARK.check aria-hidden /> : <DESK_MARK.copy aria-hidden />}
                {phase === 'copied' ? copy.aiDraft.copied : copy.aiDraft.copy}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

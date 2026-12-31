import { Popover } from '@base-ui/react/popover'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { type LlmWriteStream } from '../../../src/llm/status.ts'
import { cleanDraft } from '../../../src/llm/review.ts'
import { applyHunks, diffHunks } from '../../../src/llm/diff.ts'
import { appendRevision, nextPendingIndex, proposalsFromDrafts, rejectProposal, viewedText, type Proposal } from '../../../src/llm/proposals.ts'
import { runnableWriteSchemes, selectedWriteSchemes } from '../../../src/llm/schemes.ts'
import { decisionCompare, type DecisionCompare } from '../../../src/llm/decisions.ts'
import { apiText, presentError } from '../../../src/locale/apiCopy.ts'
import { schemeLabel, WritePopover } from '../editor/WritePopover.tsx'
import { copyOf, type StudioCopy } from '../lib/copy/index.ts'
import { generateLlm } from '../lib/http.ts'
import { isStudioModalOpen } from '../lib/modalOpen.ts'
import { readWriteSchemeIds, rememberWriteSchemeIds } from '../lib/llmWritePreferences.ts'
import { getLocale, useCopy } from '../lib/locale.tsx'
import { Button } from '../ui/Button'
import { Checkbox } from '../ui/Checkbox.tsx'
import { TOOL_MARK } from './toolMarks.tsx'
import { notify } from '../ui/Toast'

/** 续写会发给模型，不随界面语言变化。 */
const CONTINUE_INSTRUCTION = '从中断处继续写完当前栏位，不要重复已写内容。'

let writeHeld = false
const writeWatchers = new Set<() => void>()

/** 按栏位算出写稿浮层的决策、比较份数与方式摘要；组件与测试共用同一份计算。 */
export function writePopoverModel(
  field: string,
  value: string,
  schemeIds: string[],
): {
  decision: DecisionCompare | undefined
  maxSlots: number | undefined
  plannedSummary: string
  skippedSummary: string
  canWrite: boolean
} {
  const copy = copyOf(getLocale())
  const pending = runnableWriteSchemes(schemeIds, value)
  const baseDecision = decisionCompare(field)
  const decision =
    baseDecision && (!baseDecision.authorTriggered || pending.length >= 2) ? baseDecision : undefined
  const maxSlots = decision?.max
  const planned = maxSlots ? pending.slice(0, maxSlots) : pending
  const skipped = maxSlots ? pending.slice(maxSlots) : []
  return {
    decision,
    maxSlots,
    plannedSummary: planned.map((row) => schemeLabel(copy, row.id)).join(' · '),
    skippedSummary: skipped.map((row) => schemeLabel(copy, row.id)).join(' · '),
    canWrite: pending.length > 0,
  }
}

function notifyWrite() {
  writeWatchers.forEach((fn) => fn())
}

function tryHoldWrite(): boolean {
  if (writeHeld) return false
  writeHeld = true
  notifyWrite()
  return true
}

function releaseWrite() {
  if (!writeHeld) return
  writeHeld = false
  notifyWrite()
}

let writeShortcutUsers = 0

function onWriteShortcut(event: KeyboardEvent) {
  if (event.key.toLowerCase() !== 'j' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return
  if (isStudioModalOpen()) return
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return
  const card = active.closest('.body-card')
  const trigger = card?.querySelector<HTMLButtonElement>('.llm-write-trigger')
  if (!trigger || trigger.disabled) return
  event.preventDefault()
  trigger.click()
}

function useWriteShortcut() {
  useEffect(() => {
    if (writeShortcutUsers === 0) window.addEventListener('keydown', onWriteShortcut)
    writeShortcutUsers += 1
    return () => {
      writeShortcutUsers -= 1
      if (writeShortcutUsers === 0) window.removeEventListener('keydown', onWriteShortcut)
    }
  }, [])
}

function hasDraft(rows: string[]): boolean {
  return rows.some((row) => row.trim())
}

/** 差异只用于审阅；写作和空闲时不能为隐藏面板扫描整篇当前稿。 */
export function reviewHunks(phase: 'idle' | 'writing' | 'review', value: string, current: string) {
  return phase === 'review' ? diffHunks(value, current) : []
}

type WriteSlot = {
  id: string
  label: string
  note: string
}

function writeStatus(copy: StudioCopy, phase: 'writing' | 'review', stream: LlmWriteStream, began: number, now: number): string {
  if (phase === 'review') return copy.llm.writeReady
  const sec = Math.max(0, Math.floor((now - began) / 1000))
  return stream === 'loading' ? copy.llm.writeLoading(sec) : copy.llm.writeGenerating(sec)
}

function slotsFor(ids: string[], currentText: string): WriteSlot[] {
  const filled = currentText.trim() !== ''
  return runnableWriteSchemes(ids, currentText).map((row) => ({
    id: row.id,
    label: row.label,
    note: filled ? row.filled : row.empty,
  }))
}

export function LlmFieldWrite({
  articleId,
  stage,
  field,
  preferenceKey,
  value,
  disabled,
  neighbors,
  onAccept,
  onBusy,
}: {
  articleId: string
  stage: string
  field: string
  preferenceKey: string
  value: string
  disabled: boolean
  neighbors?: { before?: string; after?: string }
  onAccept: (text: string) => void
  onBusy?: (busy: boolean) => void
}) {
  const copy = useCopy()
  useWriteShortcut()
  const popId = `llm-write-${useId().replaceAll(':', '')}`
  // 写作方式按「稿件 + 栏位类型」记忆，不跨稿串扰。
  const storeKey = `${preferenceKey}@${articleId}`
  const ask = useRef<HTMLTextAreaElement>(null)
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'writing' | 'review'>('idle')
  const [stream, setStream] = useState<LlmWriteStream>('generating')
  const [drafts, setDrafts] = useState<string[]>([])
  const [incomplete, setIncomplete] = useState<boolean[]>([])
  const [reviewMode, setReviewMode] = useState<'diff' | 'edit'>('diff')
  const [hunkPicks, setHunkPicks] = useState<boolean[]>([])
  const [closedHunks, setClosedHunks] = useState<number[]>([])
  const [edited, setEdited] = useState('')
  const [slots, setSlots] = useState<WriteSlot[]>([])
  const [picked, setPicked] = useState(0)
  const [streamingAt, setStreamingAt] = useState(0)
  const [reasoning, setReasoning] = useState('')
  const [fail, setFail] = useState('')
  const [thinkOpen, setThinkOpen] = useState(true)
  const [instruction, setInstruction] = useState('')
  const [schemeIds, setSchemeIds] = useState(() => readWriteSchemeIds(storeKey))
  const [hintFor, setHintFor] = useState<string | null>(null)
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [askChange, setAskChange] = useState('')
  const [revising, setRevising] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [, setLock] = useState(0)
  const beganRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const heldRef = useRef(false)
  const backgroundRef = useRef(false)

  function dropHold() {
    if (!heldRef.current) return
    heldRef.current = false
    releaseWrite()
  }

  function goIdle() {
    abortRef.current = null
    setOpen(false)
    setPhase('idle')
    setDrafts([])
    setIncomplete([])
    setSlots([])
    setProposals([])
    setAskChange('')
    setRevising(false)
    setPicked(0)
    setStreamingAt(0)
    setReasoning('')
    onBusy?.(false)
  }

  useEffect(() => {
    const bump = () => setLock((n) => n + 1)
    writeWatchers.add(bump)
    return () => {
      writeWatchers.delete(bump)
      abortRef.current?.abort()
      dropHold()
    }
  }, [])

  useEffect(() => {
    if (phase !== 'writing' && !revising) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [phase, revising])

  useEffect(() => {
    setSchemeIds(readWriteSchemeIds(storeKey))
  }, [storeKey])

  // 派生计算与 useMemo 必须在一切早退 return 之前，否则 disabled 翻转时钩子数变化会崩溃。
  // 生成中的文字在 drafts；审阅时只看提案里正在看的那一版。
  const proposal = proposals[picked]
  const current = phase === 'review' && proposal ? viewedText(proposal) : (drafts[picked] ?? '')
  const hunks = useMemo(() => reviewHunks(phase, value, current), [phase, value, current])

  useEffect(() => {
    if (phase !== 'review') return
    setReviewMode('diff')
    setEdited(current)
    setHunkPicks(hunks.map(() => true))
    setClosedHunks([])
  }, [phase, picked, current, hunks])

  const { decision, maxSlots, plannedSummary, skippedSummary, canWrite } = writePopoverModel(
    field,
    value,
    schemeIds,
  )

  async function write() {
    const dict = copyOf(getLocale())
    const allSlots = slotsFor(schemeIds, value)
    const nextSlots = maxSlots ? allSlots.slice(0, maxSlots) : allSlots
    if (!nextSlots.length) return
    const brief = decision?.brief.trim() ?? ''
    const asked = instruction.trim()
    const request = brief && asked ? `${brief}\n${asked}` : `${brief}${asked}`
    rememberWriteSchemeIds(
      storeKey,
      selectedWriteSchemes(schemeIds).map((row) => row.id),
    )
    if (!tryHoldWrite()) return
    heldRef.current = true
    const ac = new AbortController()
    abortRef.current = ac
    const live = nextSlots.map(() => '')
    const unfinished = nextSlots.map(() => false)
    setSlots(nextSlots)
    setDrafts(live)
    setIncomplete([])
    backgroundRef.current = false
    setPicked(0)
    setStreamingAt(0)
    setReasoning('')
    setFail('')
    setStream('generating')
    setThinkOpen(true)
    beganRef.current = Date.now()
    setNow(beganRef.current)
    setOpen(true)
    setPhase('writing')
    onBusy?.(true)
    let thought = ''
    const basePayload = (extra: string) => ({
      articleId,
      stage,
      field,
      currentText: value,
      neighbors,
      instruction: extra ? `${request}\n${extra}` : request,
      schemes: nextSlots.map((slot) => slot.id),
    })
    /** 生成一轮并流入弹层；截断的方案自动续写一次，最后统一清洗。 */
    async function runOnce(extra: string): Promise<void> {
      const result = await generateLlm(basePayload(extra), {
        onDelta: (delta, index = 0) => {
          if (!nextSlots[index]) return
          live[index] += delta
          setDrafts(live.slice())
          setStreamingAt(index)
          if (live.some((row) => row.trim())) setThinkOpen(false)
        },
        onReasoning: (delta) => {
          thought += delta
          setReasoning(thought)
        },
        onStatus: setStream,
        signal: ac.signal,
      })
      for (const index of result.truncated) {
        if (!nextSlots[index] || !live[index].trim()) continue
        setStreamingAt(index)
        const cont = await generateLlm(
          {
            ...basePayload(CONTINUE_INSTRUCTION),
            currentText: live[index],
            schemes: [nextSlots[index].id],
          },
          {
            onDelta: (delta) => {
              live[index] += delta
              setDrafts(live.slice())
            },
            onStatus: setStream,
            signal: ac.signal,
          },
        )
        if (cont.truncated.length) unfinished[index] = true
      }
      for (let index = 0; index < live.length; index += 1) live[index] = cleanDraft(live[index])
      setDrafts(live.slice())
    }
    try {
      await runOnce('')
      setIncomplete(unfinished.slice())
      setProposals(proposalsFromDrafts(nextSlots, live, value, instruction.trim()))
      setThinkOpen(false)
      setPhase('review')
      if (backgroundRef.current) {
        backgroundRef.current = false
        notify(dict.write.readyNotice)
      }
    } catch (err) {
      if (!ac.signal.aborted) {
        setFail(err instanceof Error && err.message ? presentError(err.message, getLocale()) : apiText(getLocale(), 'generateFailed'))
      }
      if (hasDraft(live)) {
        setIncomplete(unfinished.slice())
        setProposals(proposalsFromDrafts(nextSlots, live, value, instruction.trim()))
        setThinkOpen(false)
        setPhase('review')
      } else {
        goIdle()
      }
    } finally {
      abortRef.current = null
      dropHold()
    }
  }

  function selectVersion(index: number) {
    if (proposals[picked]?.versions[index] == null) return
    setProposals((rows) => rows.map((row, at) => (at === picked ? { ...row, viewing: index } : row)))
  }

  function rejectCurrent() {
    const nextRows = proposals.map((row, index) => (index === picked ? rejectProposal(row) : row))
    const next = nextPendingIndex(nextRows, picked)
    if (next < 0) {
      goIdle()
      return
    }
    setProposals(nextRows)
    setPicked(next)
  }

  /** 按正在看的那一版再写一版。旧版留在提案里，接受之前不写入稿件。 */
  async function revise() {
    const note = askChange.trim()
    const proposal = proposals[picked]
    if (!note || !proposal || proposal.status !== 'pending' || revising) return
    const base = reviewMode === 'edit' ? edited : viewedText(proposal)
    if (!tryHoldWrite()) return
    heldRef.current = true
    const ac = new AbortController()
    abortRef.current = ac
    setRevising(true)
    setFail('')
    setStream('generating')
    beganRef.current = Date.now()
    setNow(beganRef.current)
    let text = ''
    try {
      await generateLlm(
        {
          articleId,
          stage,
          field,
          currentText: base,
          neighbors,
          instruction: note,
          schemes: [proposal.id],
        },
        {
          onDelta: (delta) => {
            text += delta
          },
          onStatus: setStream,
          signal: ac.signal,
        },
      )
      const cleaned = cleanDraft(text)
      if (!cleaned.trim()) {
        setFail(copy.write.revisionEmpty)
        return
      }
      const revised = appendRevision(proposal, cleaned, note)
      setProposals((rows) => rows.map((row, index) => (index === picked ? revised : row)))
      setAskChange('')
    } catch (err) {
      if (!ac.signal.aborted) {
        setFail(err instanceof Error && err.message ? presentError(err.message, getLocale()) : apiText(getLocale(), 'generateFailed'))
      }
    } finally {
      abortRef.current = null
      setRevising(false)
      dropHold()
    }
  }

  if (disabled && phase === 'idle') return null

  const holding = phase === 'review' && hasDraft(drafts)
  const WRITE_LABEL = copy.write.write
  const VIEW_LABEL = copy.write.view
  const triggerLabel = phase === 'writing' ? copy.write.generating : holding ? VIEW_LABEL : WRITE_LABEL
  const pendingCount = proposals.filter((row) => row.status === 'pending').length
  const status =
    phase === 'idle'
      ? ''
      : writeStatus(copy, revising || phase !== 'review' ? 'writing' : 'review', stream, beganRef.current, now)
  const issues = phase === 'review' && incomplete[picked] ? [copy.write.truncated] : []
  const picksAligned = hunkPicks.length === hunks.length ? hunkPicks : hunks.map(() => true)
  const pickedCount = picksAligned.filter(Boolean).length
  const acceptText =
    phase !== 'review'
      ? ''
      : reviewMode === 'edit'
        ? edited
        : applyHunks(value, hunks, picksAligned)

  return (
    <div className="llm-field-write">
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          // 生成中不响应点外部与 Esc（等价原 manual popover）；停止/转后台在浮层内操作
          if (!next && phase === 'writing') return
          setOpen(next)
        }}
      >
        <Popover.Trigger
          render={
            <button
              type="button"
              className="llm-write-trigger button-bare inline-flex h-6 min-h-6 w-auto items-center gap-1 rounded-sm px-1.75 text-xs text-ai"
              disabled={disabled || writeHeld}
            />
          }
        >
          <TOOL_MARK.write className="size-3.5" />
          {triggerLabel}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner sideOffset={8} align="start" className="overlay-positioner">
            <Popover.Popup
              className="llm-write-pop"
              aria-label={triggerLabel}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || phase !== 'writing') return
                event.preventDefault()
                abortRef.current?.abort()
              }}
            >
        {fail ? (
          <p className="llm-error" role="alert">
            {fail}
          </p>
        ) : null}
        {phase === 'idle' ? (
          <WritePopover
            popId={popId}
            askRef={ask}
            instruction={instruction}
            disabled={disabled || writeHeld}
            canWrite={canWrite}
            value={value}
            preferenceKey={storeKey}
            schemeIds={schemeIds}
            plannedSummary={plannedSummary}
            skippedSummary={skippedSummary}
            maxSlots={maxSlots}
            decision={decision}
            hintFor={hintFor}
            onInstruction={setInstruction}
            onSchemeIds={setSchemeIds}
            onHint={setHintFor}
            onSubmit={() => void write()}
          />
        ) : (
          <>
            <div className="llm-write-head">
              <div>
                <p className="llm-write-kicker">{decision ? copy.write.decisionTitle : copy.write.schemes}</p>
                <p className="llm-write-status" role="status">
                  {status}
                </p>
              </div>
              {phase === 'writing' ? (
                <div className="flex gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      backgroundRef.current = true
                      setOpen(false)
                    }}
                  >
                    {copy.write.background}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => abortRef.current?.abort()}>
                    {copy.write.stop}
                  </Button>
                </div>
              ) : null}
            </div>
            {phase === 'review' && instruction.trim() ? (
              <p className="llm-ask-label">{copy.write.requirement(instruction.trim())}</p>
            ) : null}
            <div className="llm-write-body scroll-fade-y">
              {reasoning ? (
                <details
                  className="llm-think"
                  open={thinkOpen}
                  onToggle={(event) => setThinkOpen(event.currentTarget.open)}
                >
                  <summary>{copy.write.thinking}</summary>
                  <pre>{reasoning}</pre>
                </details>
              ) : null}
              {phase === 'writing' && stream === 'loading' ? (
                <div className="llm-progress-wrap">
                  <progress className="llm-progress" aria-label={copy.write.loadingModel} />
                </div>
              ) : (
                <>
                  {slots.length > 1 ? (
                    <div className="llm-picks" role="tablist" aria-label={copy.write.schemes}>
                      {slots.map((slot, index) => (
                        <button
                          key={slot.id}
                          id={`${popId}-pick-${index}`}
                          type="button"
                          role="tab"
                          aria-controls={`${popId}-draft`}
                          aria-selected={picked === index}
                          className={picked === index ? 'llm-pick llm-pick-on' : 'llm-pick'}
                          onPointerDown={(event) => {
                            event.preventDefault()
                            setPicked(index)
                          }}
                          onClick={() => setPicked(index)}
                        >
                          {schemeLabel(copy, slot.id)}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {decision && slots.length ? (
                    <p className="llm-diff">{copy.write.mainDiff(slots[picked]?.note ?? '')}</p>
                  ) : null}
                  {phase === 'review' ? (
                    <>
                      {proposal ? (
                        <div className="llm-proposal">
                          <p>{proposal.kind === 'create' ? copy.write.proposalCreate : copy.write.proposalUpdate}</p>
                          {proposals.length > 1 ? <p className="llm-ask-label">{copy.write.proposalOne}</p> : null}
                          {proposal.status === 'rejected' ? <p className="llm-ask-label">{copy.write.rejected}</p> : null}
                          {proposal.versions.length > 1 ? (
                            <div className="llm-picks" role="group" aria-label={copy.write.proposalVersions}>
                              {proposal.versions.map((_, index) => (
                                <button
                                  key={`${proposal.id}-${index}`}
                                  type="button"
                                  className={proposal.viewing === index ? 'llm-pick llm-pick-on' : 'llm-pick'}
                                  aria-pressed={proposal.viewing === index}
                                  onClick={() => selectVersion(index)}
                                >
                                  {copy.write.proposalVersion(index + 1)}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      <div className="llm-mode-seg" role="group" aria-label={copy.write.reviewView}>
                        <button
                          type="button"
                          className={reviewMode === 'diff' ? 'llm-mode llm-mode-on' : 'llm-mode'}
                          aria-pressed={reviewMode === 'diff'}
                          onClick={() => setReviewMode('diff')}
                        >
                          {copy.write.diff}
                        </button>
                        <button
                          type="button"
                          className={reviewMode === 'edit' ? 'llm-mode llm-mode-on' : 'llm-mode'}
                          aria-pressed={reviewMode === 'edit'}
                          onClick={() => setReviewMode('edit')}
                        >
                          {copy.write.edit}
                        </button>
                      </div>
                      {reviewMode === 'diff' ? (
                        <section
                          className="llm-diff-editor"
                          id={`${popId}-draft`}
                          role="tabpanel"
                          aria-labelledby={slots.length > 1 ? `${popId}-pick-${picked}` : undefined}
                        >
                          <div className="llm-diff-toolbar">
                            <div>
                              <h3 className="llm-diff-title">{copy.write.diffEdit}</h3>
                              <p className="llm-diff-summary" role="status">
                                {hunks.length ? copy.write.hunkSummary(hunks.length, pickedCount) : copy.write.same}
                              </p>
                            </div>
                            {hunks.length > 1 ? (
                              <div className="llm-diff-bulk" role="group" aria-label={copy.write.bulk}>
                                <Button variant="ghost" size="sm" onClick={() => setHunkPicks(hunks.map(() => true))}>
                                  {copy.write.selectAll}
                                </Button>
                                <Button variant="ghost" size="sm" onClick={() => setHunkPicks(hunks.map(() => false))}>
                                  {copy.write.selectNone}
                                </Button>
                              </div>
                            ) : null}
                          </div>
                          <ul className="llm-hunks">
                            {hunks.map((hunk, index) => {
                              const on = picksAligned[index] ?? true
                              const closed = closedHunks.includes(index)
                              return (
                                <li key={`${hunk.at}-${index}`}>
                                  <article className={on ? 'llm-hunk llm-hunk-on' : 'llm-hunk'}>
                                    <div className="llm-hunk-head">
                                      <label className="llm-hunk-pick">
                                        <Checkbox
                                          checked={on}
                                          onCheckedChange={(next) =>
                                            setHunkPicks(picksAligned.map((picked, at) => (at === index ? next : picked)))
                                          }
                                          aria-label={copy.write.changeN(index + 1)}
                                        />
                                        <span>{copy.write.changeN(index + 1)}</span>
                                      </label>
                                      <span className="llm-hunk-state">{on ? copy.write.willApply : copy.write.keepOriginal}</span>
                                      <button
                                        type="button"
                                        className="llm-hunk-fold"
                                        aria-expanded={!closed}
                                        aria-controls={`${popId}-hunk-${index}`}
                                        onClick={() =>
                                          setClosedHunks((rows) =>
                                            rows.includes(index) ? rows.filter((row) => row !== index) : [...rows, index],
                                          )
                                        }
                                      >
                                        {closed ? copy.expand : copy.write.fold}
                                      </button>
                                    </div>
                                    {!closed ? (
                                      <div className="llm-hunk-body" id={`${popId}-hunk-${index}`}>
                                        {hunk.del ? (
                                          <div className="llm-hunk-line llm-hunk-old">
                                            <span className="llm-hunk-sign" aria-hidden>−</span>
                                            <del className="llm-hunk-del">{hunk.del}</del>
                                          </div>
                                        ) : null}
                                        {hunk.ins ? (
                                          <div className="llm-hunk-line llm-hunk-new">
                                            <span className="llm-hunk-sign" aria-hidden>+</span>
                                            <ins className="llm-hunk-ins">{hunk.ins}</ins>
                                          </div>
                                        ) : null}
                                      </div>
                                    ) : null}
                                  </article>
                                </li>
                              )
                            })}
                          </ul>
                          {hunks.length ? (
                            <details className="llm-result">
                              <summary>{copy.write.previewApply}</summary>
                              <pre className="llm-result-preview">{acceptText}</pre>
                            </details>
                          ) : null}
                        </section>
                      ) : (
                        <textarea
                          className="ship-input body-grow llm-draft-edit"
                          id={`${popId}-draft`}
                          role="tabpanel"
                          aria-labelledby={slots.length > 1 ? `${popId}-pick-${picked}` : undefined}
                          aria-label={copy.write.editResult}
                          value={edited}
                          onChange={(event) => setEdited(event.target.value)}
                        />
                      )}
                    </>
                  ) : (
                    <pre
                      className="llm-draft"
                      id={`${popId}-draft`}
                      role="tabpanel"
                      aria-labelledby={slots.length > 1 ? `${popId}-pick-${picked}` : undefined}
                    >
                      {current}
                      {streamingAt === picked ? <span className="llm-caret" aria-hidden /> : null}
                    </pre>
                  )}
                </>
              )}
              {phase === 'review' && issues.length ? (
                <ul className="llm-review">
                  {issues.map((row) => (
                    <li key={row}>{row}</li>
                  ))}
                </ul>
              ) : null}
            </div>
            {phase === 'review' ? (
              <div className="llm-review-footer">
                {proposal && proposal.status === 'pending' ? (
                  <form
                    className="llm-ask-row"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void revise()
                    }}
                  >
                    <input
                      className="ship-input"
                      value={askChange}
                      disabled={revising}
                      aria-label={copy.write.askChanges}
                      placeholder={copy.write.askChangesPlaceholder}
                      onChange={(event) => setAskChange(event.target.value)}
                    />
                    <Button type="submit" variant="ghost" size="sm" disabled={revising || !askChange.trim()}>
                      {copy.write.askChanges}
                    </Button>
                  </form>
                ) : null}
                <div className="llm-actions">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={
                      revising ||
                      proposal?.status === 'rejected' ||
                      !acceptText.trim() ||
                      (reviewMode === 'diff' && hunks.length > 0 && pickedCount === 0)
                    }
                    onClick={() => {
                      const text = acceptText
                      goIdle()
                      onAccept(text)
                    }}
                  >
                    {reviewMode === 'diff' && hunks.length > 0 ? copy.write.applyPicked(pickedCount) : copy.write.apply}
                  </Button>
                  {decision ? (
                    <Button variant="ghost" size="sm" onClick={() => goIdle()}>
                      {copy.write.rejectRetry}
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => void write()}>
                      {copy.write.regenerate}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => goIdle()}
                  >
                    {decision ? copy.write.keepCurrent : copy.cancel}
                  </Button>
                  {pendingCount > 1 && proposal?.status === 'pending' ? (
                    <Button variant="ghost" size="sm" onClick={rejectCurrent}>
                      {copy.write.rejectOne}
                    </Button>
                  ) : null}
                </div>
                {reviewMode === 'diff' && hunks.length > 0 ? (
                  <p className="llm-accept-note">
                    {pickedCount ? copy.write.previewNote : copy.write.nonePicked}
                  </p>
                ) : value.trim() ? (
                  <p className="llm-accept-note">{copy.write.replaceNote}</p>
                ) : null}
              </div>
            ) : null}
          </>
        )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  )
}

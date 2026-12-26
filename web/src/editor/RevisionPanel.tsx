import { DESK_MARK } from '../components/deskMarks.tsx'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import {
  REVISION_HISTORY_LIMIT,
  REVISION_MAX_AGE_MS,
  REVISION_STORAGE_BUDGET_BYTES,
  revisionAge,
} from '../../../src/core/revisions.ts'
import { inlineDiffPair, type DiffHunk, type DiffSpan } from '../../../src/llm/diff.ts'
import type { StudioCopy } from '../lib/copy/index.ts'
import { useCopy } from '../lib/locale.tsx'
import { Button } from '../ui/Button'
import type { RevisionUi } from './useRevisionBook.ts'

const HUNK_CAP = 80

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatWhen(at: number, now: number, copy: StudioCopy['revisions']): string {
  const age = revisionAge(at, now)
  if (age.kind === 'now') return copy.justNow
  if (age.kind === 'minute') return copy.minutesAgo(age.n)
  if (age.kind === 'hour') return copy.hoursAgo(age.n)
  if (age.kind === 'day') return copy.daysAgo(age.n)
  const date = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

type FlowPart = { kind: 'same' | 'del' | 'ins'; text: string }

/** 同一句里把删除和新增按原文顺序并回一条，未改动的词只出现一次。 */
function mergeSpans(del: DiffSpan[], ins: DiffSpan[]): FlowPart[] {
  const parts: FlowPart[] = []
  const push = (kind: FlowPart['kind'], text: string) => {
    if (!text) return
    const last = parts[parts.length - 1]
    if (last && last.kind === kind) last.text += text
    else parts.push({ kind, text })
  }
  let d = 0
  let i = 0
  while (d < del.length || i < ins.length) {
    const left = del[d]
    const right = ins[i]
    if (left && right && !left.changed && !right.changed) {
      push('same', left.text)
      d += 1
      i += 1
    } else if (left?.changed && right?.changed) {
      push('del', left.text)
      push('ins', right.text)
      d += 1
      i += 1
    } else if (left?.changed) {
      push('del', left.text)
      d += 1
    } else if (right?.changed) {
      push('ins', right.text)
      i += 1
    } else if (left) {
      push('same', left.text)
      d += 1
    } else if (right) {
      push('same', right.text)
      i += 1
    }
  }
  return parts
}

function HunkBody({ del, ins }: { del: string; ins: string }) {
  const spans = inlineDiffPair(del, ins)
  const hasInline = spans.del.some((span) => span.changed) || spans.ins.some((span) => span.changed)
  if (!hasInline) {
    const oldText = spans.del.map((span) => span.text).join('')
    const newText = spans.ins.map((span) => span.text).join('')
    return (
      <p className="revision-diff-block is-whole">
        {oldText ? <span className="revision-whole-del">{oldText}</span> : null}
        {newText ? <span className="revision-whole-ins">{newText}</span> : null}
      </p>
    )
  }
  return (
    <p className="revision-diff-block">
      {mergeSpans(spans.del, spans.ins).map((part, index) => {
        if (part.kind === 'del') {
          return (
            <del key={index} className="revision-flow-del">
              <mark className="revision-word-del">{part.text}</mark>
            </del>
          )
        }
        if (part.kind === 'ins') {
          return (
            <ins key={index} className="revision-flow-ins">
              <mark className="revision-word-ins">{part.text}</mark>
            </ins>
          )
        }
        return <span key={index}>{part.text}</span>
      })}
    </p>
  )
}

export function HunkList({
  hunks,
  label,
  beforeLabel,
  afterLabel,
}: {
  hunks: DiffHunk[]
  label?: string
  beforeLabel: string
  afterLabel: string
}) {
  const copy = useCopy()
  const shown = hunks.slice(0, HUNK_CAP)
  const rest = hunks.length - shown.length
  if (!hunks.length) return null
  return (
    <div className="revision-diff-card">
      <div className="revision-diff-head">
        {label ? <p className="revision-diff-label">{label}</p> : null}
        <div className="revision-diff-legend">
          <span className="revision-diff-key is-del">
            <span className="revision-diff-sign" aria-hidden>
              −
            </span>
            <span>{beforeLabel}</span>
          </span>
          <span className="revision-diff-key is-ins">
            <span className="revision-diff-sign" aria-hidden>
              +
            </span>
            <span>{afterLabel}</span>
          </span>
        </div>
      </div>
      <div className="revision-diff-body">
        {shown.map((hunk, index) => (
          <HunkBody key={`${hunk.at}-${index}`} del={hunk.del} ins={hunk.ins} />
        ))}
      </div>
      {rest > 0 ? <p className="revision-same">{copy.revisions.more(rest)}</p> : null}
    </div>
  )
}

export function RevisionPanel({ revisions, now = Date.now() }: { revisions: RevisionUi; now?: number }) {
  const copy = useCopy()
  const baseId = useId()
  const [showOfferDiff, setShowOfferDiff] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)
  const lastSelected = useRef('')
  const [closingId, setClosingId] = useState('')
  const [namingId, setNamingId] = useState('')
  const [nameDraft, setNameDraft] = useState('')
  const [confirmCleanup, setConfirmCleanup] = useState(false)
  const [cleanupNote, setCleanupNote] = useState('')
  const offer = revisions.offer
  const when = offer ? formatWhen(offer.at, now, copy.revisions) : ''
  const selectedId = revisions.selectedId ?? ''
  const usage = revisions.usage
  const unlocked = revisions.history.filter((row) => !row.locked && !row.name)
  const unlockedBytes = unlocked.reduce((sum, row) => sum + (row.bytes ?? 0), 0)

  // 版本差异按网格行高展开和收起，下方版本跟着变高，不再先挂载再硬推。
  useLayoutEffect(() => {
    const previous = lastSelected.current
    lastSelected.current = selectedId
    if (previous && previous !== selectedId) setClosingId(previous)
  }, [selectedId])

  useEffect(() => {
    if (!closingId) return
    const timer = window.setTimeout(() => setClosingId(''), 280)
    return () => window.clearTimeout(timer)
  }, [closingId])

  if (!offer && !revisions.open) return null
  return (
    <section className="revision-panel" aria-label={copy.revisions.versionsTitle}>
      {offer ? (
        <div className="revision-banner" role="status">
          <p>{offer.conflict ? copy.revisions.conflict(when) : copy.revisions.found(when)}</p>
          <div className="revision-actions">
            <Button size="sm" variant="ghost" onClick={() => setShowOfferDiff((value) => !value)}>
              {showOfferDiff ? copy.revisions.hideDiff : copy.revisions.showDiff}
            </Button>
            <Button size="sm" variant="secondary" disabled={revisions.disabled} onClick={revisions.restoreOffer}>
              {copy.revisions.restore}
            </Button>
            <Button size="sm" variant="ghost" onClick={revisions.discardOffer}>
              {copy.revisions.discard}
            </Button>
          </div>
          {showOfferDiff ? (
            offer.hunks.length ? (
              <div className="revision-banner-diff scroll-fade-y">
                <HunkList
                  hunks={offer.hunks}
                  label={copy.revisions.diffLabel}
                  beforeLabel={copy.revisions.savedBase}
                  afterLabel={copy.revisions.draftTarget}
                />
              </div>
            ) : (
              <p className="revision-same">{copy.revisions.structuredOnly}</p>
            )
          ) : null}
        </div>
      ) : null}
      {revisions.open ? (
        <div className="revision-versions">
          <div className="revision-rules-row">
            <p
              className="revision-rules"
              title={`${REVISION_HISTORY_LIMIT} / ${Math.round(REVISION_MAX_AGE_MS / 86_400_000)}`}
            >
              {copy.revisions.rules}
            </p>
            {usage ? (
              <span className="revision-usage">
                {copy.revisions.usage(formatBytes(usage.bytes), formatBytes(REVISION_STORAGE_BUDGET_BYTES))}
              </span>
            ) : null}
          </div>
          {revisions.history.length ? (
            <div className="revision-toolbar">
              {revisions.rename ? (
                <button
                  type="button"
                  className="revision-tool"
                  disabled={revisions.disabled}
                  onClick={() => {
                    const first = revisions.history[0]
                    if (!first) return
                    setNamingId(first.id)
                    setNameDraft(first.name ?? '')
                  }}
                >
                  {copy.revisions.nameCurrent}
                </button>
              ) : null}
              {revisions.cleanup ? (
                <button
                  type="button"
                  className="revision-tool is-danger"
                  disabled={revisions.disabled || unlocked.length === 0}
                  onClick={() => {
                    setConfirmCleanup(true)
                    setCleanupNote('')
                  }}
                >
                  {copy.revisions.cleanup}
                </button>
              ) : null}
            </div>
          ) : null}
          {confirmCleanup && revisions.cleanup ? (
            <div className="revision-cleanup" role="alert">
              <p>
                {unlocked.length
                  ? copy.revisions.cleanupConfirm(unlocked.length, formatBytes(unlockedBytes))
                  : copy.revisions.cleanupNone}
              </p>
              <div className="revision-actions">
                <Button
                  size="sm"
                  variant="danger"
                  disabled={unlocked.length === 0}
                  onClick={() => {
                    const removed = revisions.cleanup?.() ?? 0
                    setConfirmCleanup(false)
                    setCleanupNote(removed ? copy.revisions.cleanupDone(removed) : '')
                  }}
                >
                  {copy.revisions.cleanupDo}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmCleanup(false)}>
                  {copy.revisions.nameCancel}
                </Button>
              </div>
            </div>
          ) : null}
          {cleanupNote ? (
            <p className="revision-same" role="status">
              {cleanupNote}
            </p>
          ) : null}
          {revisions.history.length ? (
            <ul className="revision-list scroll-fade-y" ref={listRef}>
              {revisions.history.map((row) => {
                const expandable = row.kind !== 'same'
                const on = expandable && row.id === revisions.selectedId
                const panelId = `${baseId}-${row.id}`
                let note = ''
                if (row.kind === 'same') note = copy.revisions.same
                else if (row.kind === 'structured') note = copy.revisions.structuredNote
                else note = copy.revisions.diffCount(row.hunks.length)
                return (
                  <li key={row.id} className="revision-version-item" data-revision-row={row.id}>
                    <div className={on ? 'revision-version is-on' : 'revision-version'}>
                      {expandable ? (
                        <button
                          type="button"
                          className="revision-version-hit"
                          aria-expanded={on}
                          aria-controls={on ? panelId : undefined}
                          aria-label={`${formatWhen(row.at, now, copy.revisions)}，${note}`}
                          onClick={() => revisions.select(row.id)}
                        >
                          <span className="revision-version-when">{formatWhen(row.at, now, copy.revisions)}</span>
                          <DESK_MARK.chevronRight className="revision-version-chevron" aria-hidden />
                        </button>
                      ) : (
                        <div className="revision-version-hit is-static">
                          <span className="revision-version-when">{formatWhen(row.at, now, copy.revisions)}</span>
                        </div>
                      )}
                      <div className="revision-version-aside">
                        {row.name ? (
                          <p className="revision-version-name">
                            <DESK_MARK.lock className="revision-version-lock" aria-label={copy.revisions.locked} />
                            <span>{row.name}</span>
                          </p>
                        ) : null}
                        <p className="revision-version-note">{note}</p>
                        <div className="revision-version-actions">
                          {!row.name && revisions.rename ? (
                            <button
                              type="button"
                              className="revision-version-rename"
                              disabled={revisions.disabled}
                              onClick={() => {
                                setNamingId(row.id)
                                setNameDraft('')
                              }}
                            >
                              {copy.revisions.name}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="revision-version-restore"
                            aria-label={`${copy.revisions.restoreVersion}：${formatWhen(row.at, now, copy.revisions)}`}
                            disabled={revisions.disabled || row.kind === 'same'}
                            onClick={() => revisions.restore(row.id)}
                          >
                            {copy.revisions.restoreVersion}
                          </button>
                        </div>
                      </div>
                    </div>
                    {namingId === row.id && revisions.rename ? (
                      <div className="revision-name-row">
                        <input
                          autoFocus
                          className="revision-name-input"
                          value={nameDraft}
                          placeholder={copy.revisions.namePlaceholder}
                          aria-label={copy.revisions.namePlaceholder}
                          maxLength={40}
                          onChange={(event) => setNameDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault()
                              revisions.rename?.(row.id, nameDraft)
                              setNamingId('')
                              setNameDraft('')
                            }
                            if (event.key === 'Escape') {
                              event.preventDefault()
                              setNamingId('')
                              setNameDraft('')
                            }
                          }}
                        />
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={!nameDraft.trim()}
                          onClick={() => {
                            revisions.rename?.(row.id, nameDraft)
                            setNamingId('')
                            setNameDraft('')
                          }}
                        >
                          {copy.revisions.nameSave}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setNamingId('')
                            setNameDraft('')
                          }}
                        >
                          {copy.revisions.nameCancel}
                        </Button>
                      </div>
                    ) : null}
                    {(() => {
                      const expanded = on || row.id === closingId
                      return (
                        <div className={on ? 'revision-version-drawer is-open' : 'revision-version-drawer'}>
                          <div className="revision-version-inner">
                            {expanded ? (
                              <div id={panelId} className="revision-version-detail">
                                {row.kind === 'diff' ? (
                                  <HunkList
                                    hunks={row.hunks}
                                    label={copy.revisions.diffLabel}
                                    beforeLabel={copy.revisions.currentBase}
                                    afterLabel={copy.revisions.versionTarget}
                                  />
                                ) : (
                                  <p className="revision-same">{copy.revisions.structuredOnly}</p>
                                )}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      )
                    })()}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="revision-same">{copy.revisions.empty}</p>
          )}
          <p className="revision-auto-note">
            {copy.revisions.mergeNote} {copy.revisions.autoNote}
          </p>
        </div>
      ) : null}
    </section>
  )
}

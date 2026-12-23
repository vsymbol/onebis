import type { Ref } from 'react'
import type { DecisionCompare } from '../../../src/llm/decisions.ts'
import {
  WRITE_SCHEME_GROUPS,
  WRITE_SCHEMES,
  defaultWriteSchemeIds,
  schemeRunnable,
  writeScheme,
} from '../../../src/llm/schemes.ts'
import type { StudioCopy } from '../lib/copy/index.ts'
import { resetWriteSchemeIds } from '../lib/llmWritePreferences.ts'
import { useCopy } from '../lib/locale.tsx'
import { Button } from '../ui/Button'

const SCHEME_GROUP_KEY: Record<string, keyof StudioCopy['scheme']['groups']> = {
  写清楚: 'clear',
  改长短: 'length',
  改口气: 'tone',
  看位置: 'place',
}

export function schemeLabel(copy: StudioCopy, id: string): string {
  switch (id) {
    case 'clarify':
    case 'copyedit':
    case 'explain':
    case 'shorten':
    case 'plain':
    case 'neighbors':
      return copy.scheme[id]
    default:
      return writeScheme(id)?.label ?? id
  }
}

function schemeGroupLabel(copy: StudioCopy, group: string): string {
  const key = SCHEME_GROUP_KEY[group]
  return key ? copy.scheme.groups[key] : group
}

function schemeHelp(copy: StudioCopy, id: string, filled: boolean): string {
  const help = copy.scheme.help
  switch (id) {
    case 'clarify':
      return filled ? help.clarifyFilled : help.clarifyEmpty
    case 'copyedit':
      return filled ? help.copyeditFilled : help.copyeditEmpty
    case 'explain':
      return filled ? help.explainFilled : help.explainEmpty
    case 'shorten':
      return filled ? help.shortenFilled : help.shortenEmpty
    case 'plain':
      return filled ? help.plainFilled : help.plainEmpty
    case 'neighbors':
      return filled ? help.neighborsFilled : help.neighborsEmpty
    default: {
      const row = writeScheme(id)
      return (filled ? row?.helpFilled : row?.helpEmpty) ?? ''
    }
  }
}

export function WritePopover({
  popId,
  askRef,
  instruction,
  disabled,
  canWrite,
  value,
  preferenceKey,
  schemeIds,
  plannedSummary,
  skippedSummary,
  maxSlots,
  decision,
  hintFor,
  onInstruction,
  onSchemeIds,
  onHint,
  onSubmit,
}: {
  popId: string
  askRef: Ref<HTMLTextAreaElement>
  instruction: string
  disabled: boolean
  canWrite: boolean
  value: string
  preferenceKey: string
  schemeIds: string[]
  plannedSummary: string
  skippedSummary: string
  maxSlots: number | undefined
  decision: DecisionCompare | undefined
  hintFor: string | null
  onInstruction: (value: string) => void
  onSchemeIds: (ids: string[]) => void
  onHint: (id: string | null) => void
  onSubmit: () => void
}) {
  const copy = useCopy()
  const hintRow = hintFor ? writeScheme(hintFor) : undefined
  const filled = value.trim() !== ''
  const decisionTitle = copy.write.decisionTitle
  return (
    <form
      className="llm-ask scroll-fade-y"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <label className="llm-ask-label" htmlFor={`${popId}-ask`}>
        {copy.write.ask}
      </label>
      <div className="llm-ask-row">
        <textarea
          ref={askRef}
          id={`${popId}-ask`}
          className="ship-input llm-ask-input"
          rows={1}
          value={instruction}
          disabled={disabled}
          placeholder={copy.write.askPlaceholder}
          onChange={(event) => onInstruction(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey) return
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }}
        />
        <Button type="submit" variant="primary" size="sm" className="min-h-10 min-w-[4.5em]" disabled={disabled || !canWrite}>
          {copy.write.write}
        </Button>
      </div>
      {decision ? (
        <div className="llm-decision" role="group" aria-label={decisionTitle}>
          <p className="llm-scheme-label">{copy.write.compareTitle(decisionTitle, decision.max)}</p>
          <p className="llm-scheme-note">
            {copy.write.compareDimensions(copy.write.decisionDimensions.join(copy.listSep))}
          </p>
        </div>
      ) : null}
      <details className="llm-schemes">
        <summary className="llm-scheme-summary" aria-live="polite">
          {copy.write.methods}
          <span>{copy.write.methodsNow(plannedSummary)}</span>
        </summary>
        <div role="group" aria-label={copy.write.methodsGroup}>
          <div className="llm-scheme-intro">
            <div className="llm-scheme-head">
              <p className="llm-scheme-label">{copy.write.methodsMulti}</p>
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => {
                  resetWriteSchemeIds(preferenceKey)
                  onSchemeIds(defaultWriteSchemeIds())
                }}
              >
                {copy.write.restoreDefault}
              </Button>
            </div>
            <p className="llm-scheme-note">{copy.write.methodsNote}</p>
          </div>
          {WRITE_SCHEME_GROUPS.map((group) => {
            const groupLabel = schemeGroupLabel(copy, group)
            return (
              <div key={group} className="llm-scheme-group" role="group" aria-label={groupLabel}>
                <p className="llm-scheme-kicker">{groupLabel}</p>
                <div className="llm-scheme-chips">
                  {WRITE_SCHEMES.filter((row) => row.group === group).map((row) => {
                    const blocked = !schemeRunnable(row, value)
                    const checked = schemeIds.includes(row.id)
                    const hintId = `${popId}-scheme-${row.id}-hint`
                    const hint = schemeHelp(copy, row.id, filled)
                    const label = schemeLabel(copy, row.id)
                    return (
                      <label
                        key={row.id}
                        className="llm-scheme"
                        onPointerEnter={() => onHint(row.id)}
                        onPointerLeave={() => onHint(null)}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={label}
                          aria-describedby={hintId}
                          disabled={disabled || blocked}
                          onChange={() =>
                            onSchemeIds(
                              schemeIds.includes(row.id)
                                ? schemeIds.filter((item) => item !== row.id)
                                : [...schemeIds, row.id],
                            )
                          }
                          onFocus={() => onHint(row.id)}
                          onBlur={() => onHint(null)}
                        />
                        <span className="llm-scheme-label">{label}</span>
                        <span id={hintId} className="llm-scheme-hint" role="tooltip">
                          {hint}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>
            )
          })}
          {skippedSummary && maxSlots != null ? (
            <p className="llm-scheme-trim">{copy.write.skipped(maxSlots, skippedSummary)}</p>
          ) : null}
          <p className="llm-scheme-hintbar" aria-hidden="true">
            {hintRow ? schemeHelp(copy, hintRow.id, filled) : copy.write.methodHelpFallback}
          </p>
        </div>
      </details>
    </form>
  )
}

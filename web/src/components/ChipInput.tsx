import { useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { DESK_MARK } from './deskMarks.tsx'
import { isOverlayBlur } from './LeaveDirty.tsx'
import { splitChipTokens } from '../lib/publishMeta.ts'

/**
 * 标签/话题共用的签状输入：回车或逗号成签、失焦提交、退格删签、粘贴拆签。
 * 文章标签按空白与逗号拆，话题只按逗号拆；数量上限、单条超长和去重只在这里判断一次。
 */
export function ChipInput({
  id,
  value,
  onChange,
  onBlur,
  ariaLabel,
  placeholder,
  prefix = '',
  max,
  fullLabel,
  itemMax,
  itemTooLong,
  removeLabel,
  splitWhitespace = false,
  dataEdit,
}: {
  id?: string
  value: string[]
  onChange: (next: string[]) => void
  onBlur?: () => void
  ariaLabel: string
  placeholder: string
  prefix?: '#' | ''
  max?: number
  fullLabel?: string
  itemMax?: number
  itemTooLong?: (max: number) => string
  removeLabel: (item: string) => string
  splitWhitespace?: boolean
  dataEdit?: string
}) {
  const [draft, setDraft] = useState('')
  const full = max != null && value.length >= max
  const separator = splitWhitespace ? /[,，\s]/ : /[，,]/

  function commit(text: string) {
    const parts = splitChipTokens(text, splitWhitespace)
    if (parts.length === 0) return
    const next = [...value]
    for (const part of parts) {
      if (max != null && next.length >= max) break
      if (next.includes(part)) continue
      next.push(part)
    }
    if (next.length !== value.length) onChange(next)
    setDraft('')
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.key === 'Process') return
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      commit(draft)
    } else if (event.key === 'Backspace' && draft === '' && value.length > 0) {
      onChange(value.slice(0, -1))
    }
  }

  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData('text')
    if (text && separator.test(text)) {
      event.preventDefault()
      commit(text)
    }
  }

  return (
    <div className="topic-chips">
      {value.map((item, index) => {
        const over = itemMax != null && [...item].length > itemMax
        return (
          <span
            key={`${item}-${index}`}
            className={`topic-chip${over ? ' is-over' : ''}`}
            title={over && itemMax != null ? itemTooLong?.(itemMax) : undefined}
          >
            {prefix}{item}
            <button
              type="button"
              className="topic-chip-x"
              aria-label={removeLabel(item)}
              onClick={() => onChange(value.filter((_, j) => j !== index))}
            >
              <DESK_MARK.close className="size-3" aria-hidden />
            </button>
          </span>
        )
      })}
      <input
        id={id}
        className="topic-chip-input"
        aria-label={ariaLabel}
        data-edit={dataEdit}
        placeholder={full && fullLabel ? fullLabel : placeholder}
        value={draft}
        disabled={full}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onBlur={(event) => {
          if (isOverlayBlur(event)) return
          if (draft.trim()) commit(draft)
          onBlur?.()
        }}
      />
    </div>
  )
}
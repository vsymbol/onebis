import { DESK_MARK } from './deskMarks.tsx'
import { useCallback, useEffect, useRef, useState } from 'react'
import { takeFindSeed, setFindBarOpen, type FindSeed } from '../lib/findBar.ts'
import { useCopy } from '../lib/locale.tsx'

type Field = HTMLTextAreaElement | HTMLInputElement
type Match = { el: Field; start: number; end: number }

function editableFields(): Field[] {
  const root = document.querySelector('.pane-doc-ship .ship-scroll')
  if (!(root instanceof HTMLElement)) return []
  return [...root.querySelectorAll<Field>('textarea[data-edit], input[data-edit]')].filter(
    (el) => !el.disabled && el.offsetParent !== null,
  )
}

function collect(query: string): Match[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const matches: Match[] = []
  for (const el of editableFields()) {
    const text = el.value.toLowerCase()
    let at = text.indexOf(needle)
    while (at >= 0 && matches.length < 500) {
      matches.push({ el, start: at, end: at + needle.length })
      at = text.indexOf(needle, at + needle.length)
    }
  }
  return matches
}

function setNativeValue(el: Field, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

function selectedText(): string {
  const active = document.activeElement
  if (!(active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement)) return ''
  const start = active.selectionStart ?? 0
  const end = active.selectionEnd ?? 0
  if (end <= start) return ''
  return active.value.slice(start, end).split('\n')[0]?.trim() ?? ''
}

/** 当前稿内的查找替换条。只扫描这篇稿已经挂载的输入框，替换也只改这篇稿。 */
export function FindBar() {
  const copy = useCopy()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [showReplace, setShowReplace] = useState(false)
  const [matches, setMatches] = useState<Match[]>([])
  const [index, setIndex] = useState(0)
  const [message, setMessage] = useState('')
  const [tick, setTick] = useState(0)
  const queryRef = useRef<HTMLInputElement>(null)
  const returnRef = useRef<{ el: Field; start: number; end: number } | null>(null)
  const jumpRef = useRef(false)

  const openFind = useCallback((seed: FindSeed = {}) => {
    const active = document.activeElement
    if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) {
      returnRef.current = { el: active, start: active.selectionStart ?? 0, end: active.selectionEnd ?? 0 }
    }
    setOpen(true)
    if (seed.replace) setShowReplace(true)
    const fromSearch = Boolean(seed.query?.trim())
    if (seed.query !== undefined) {
      setQuery(seed.query)
      jumpRef.current = fromSearch
    } else {
      const picked = selectedText()
      if (picked) {
        setQuery(picked)
        jumpRef.current = true
      }
    }
    setMessage('')
    if (!fromSearch) window.setTimeout(() => queryRef.current?.focus(), 0)
  }, [])

  const close = useCallback(() => {
    setOpen(false)
    setMatches([])
    setMessage('')
    const back = returnRef.current
    if (back?.el.isConnected) {
      back.el.focus({ preventScroll: true })
      back.el.setSelectionRange(back.start, back.end)
    }
    returnRef.current = null
  }, [])

  useEffect(() => {
    setFindBarOpen(open)
    if (!open) return () => setFindBarOpen(false)
    // 关掉窗口化后，等新挂载的段落进 DOM 再重新收集一次命中。
    const timer = window.setTimeout(() => setTick((value) => value + 1), 0)
    return () => {
      window.clearTimeout(timer)
      setFindBarOpen(false)
    }
  }, [open])

  useEffect(() => {
    const seed = takeFindSeed()
    if (seed) openFind(seed)
    function onOpen(event: Event) {
      openFind((event as CustomEvent<FindSeed>).detail ?? {})
    }
    window.addEventListener('studio-find-open', onOpen)
    return () => window.removeEventListener('studio-find-open', onOpen)
  }, [openFind])

  useEffect(() => {
    if (!open) return
    const root = document.querySelector('.pane-doc-ship .ship-scroll')
    if (!(root instanceof HTMLElement)) return
    const onInput = () => setTick((value) => value + 1)
    root.addEventListener('input', onInput)
    return () => root.removeEventListener('input', onInput)
  }, [open])

  useEffect(() => {
    if (!open) return
    const next = collect(query)
    setMatches(next)
    setIndex((current) => (next.length ? Math.min(current, next.length - 1) : 0))
    if (jumpRef.current && next.length > 0) {
      jumpRef.current = false
      const first = next[0]
      if (first) {
        first.el.scrollIntoView({ block: 'center' })
        first.el.focus({ preventScroll: true })
        first.el.setSelectionRange(first.start, first.end)
      }
    }
  }, [open, query, tick])

  const select = useCallback((match: Match) => {
    match.el.scrollIntoView({ block: 'center' })
    match.el.focus({ preventScroll: true })
    match.el.setSelectionRange(match.start, match.end)
  }, [])

  const step = useCallback(
    (delta: number) => {
      if (matches.length === 0) return
      const next = (index + delta + matches.length) % matches.length
      setIndex(next)
      const match = matches[next]
      if (match) select(match)
    },
    [index, matches, select],
  )

  useEffect(() => {
    if (!open) return
    const root = document.querySelector('.pane-doc-ship .ship-scroll')
    if (!(root instanceof HTMLElement)) return
    function onKey(event: KeyboardEvent) {
      if (event.isComposing) return
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
        return
      }
      if (event.key !== 'Enter') return
      const target = event.target
      const inField = target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement
      if (!inField || !(target as HTMLElement).closest('.ship-scroll')) return
      event.preventDefault()
      step(event.shiftKey ? -1 : 1)
    }
    root.addEventListener('keydown', onKey, true)
    return () => root.removeEventListener('keydown', onKey, true)
  }, [open, step, close])

  function replaceAt(match: Match, value: string): boolean {
    const text = match.el.value
    if (text.slice(match.start, match.end).toLowerCase() !== query.trim().toLowerCase()) return false
    setNativeValue(match.el, `${text.slice(0, match.start)}${value}${text.slice(match.end)}`)
    return true
  }

  function replaceOne() {
    if (!query.trim() || matches.length === 0) return
    const match = matches[index] ?? matches[0]
    if (!match || !replaceAt(match, replacement)) return
    setMessage(copy.search.replaced(1))
    setTick((value) => value + 1)
  }

  function replaceAll() {
    const needle = query.trim()
    if (!needle) return
    let count = 0
    const lower = needle.toLowerCase()
    for (const el of editableFields()) {
      const text = el.value
      const parts: string[] = []
      let at = 0
      let hit = text.toLowerCase().indexOf(lower, at)
      if (hit < 0) continue
      while (hit >= 0) {
        parts.push(text.slice(at, hit), replacement)
        at = hit + needle.length
        count += 1
        hit = text.toLowerCase().indexOf(lower, at)
      }
      parts.push(text.slice(at))
      setNativeValue(el, parts.join(''))
    }
    setMessage(count ? copy.search.replaced(count) : copy.search.findEmpty)
    setTick((value) => value + 1)
  }

  if (!open) return null

  return (
    <div className="find-bar" role="search" aria-label={copy.search.findPlaceholder}>
      <div className="find-bar-row">
        <DESK_MARK.search className="find-bar-icon" aria-hidden />
        <input
          ref={queryRef}
          type="text"
          className="find-bar-input"
          value={query}
          placeholder={copy.search.findPlaceholder}
          aria-label={copy.search.findPlaceholder}
          onChange={(event) => {
            setQuery(event.target.value)
            setMessage('')
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              close()
              return
            }
            if (event.key === 'Enter') {
              event.preventDefault()
              step(event.shiftKey ? -1 : 1)
            }
          }}
        />
        <span className="find-bar-count">
          {query.trim() ? (matches.length ? copy.search.findCount(index + 1, matches.length) : copy.search.findEmpty) : ''}
        </span>
        <button type="button" className="icon-btn" aria-label={copy.search.previous} onClick={() => step(-1)}>
          <DESK_MARK.chevronUp aria-hidden />
        </button>
        <button type="button" className="icon-btn" aria-label={copy.search.next} onClick={() => step(1)}>
          <DESK_MARK.chevronDown aria-hidden />
        </button>
        <button
          type="button"
          className={showReplace ? 'find-bar-toggle is-on' : 'find-bar-toggle'}
          aria-pressed={showReplace}
          onClick={() => setShowReplace((value) => !value)}
        >
          {copy.search.toggleReplace}
        </button>
        <button type="button" className="icon-btn" aria-label={copy.search.close} onClick={close}>
          <DESK_MARK.close aria-hidden />
        </button>
      </div>
      {showReplace ? (
        <div className="find-bar-row is-replace">
          <input
            type="text"
            className="find-bar-input"
            value={replacement}
            placeholder={copy.search.replacePlaceholder}
            aria-label={copy.search.replacePlaceholder}
            onChange={(event) => setReplacement(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                close()
              }
            }}
          />
          <button type="button" className="find-bar-action" onClick={replaceOne}>
            {copy.search.replace}
          </button>
          <button type="button" className="find-bar-action" onClick={replaceAll}>
            {copy.search.replaceAll}
          </button>
          <span className="find-bar-note">{copy.search.replaceNote}</span>
        </div>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {message}
      </span>
    </div>
  )
}

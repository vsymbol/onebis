import { Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useDeskLeave } from './LeaveDirty.tsx'
import { loadSearch, type SearchItem, type SearchPayload } from '../lib/http.ts'
import { collectionLabel } from '../lib/labels.ts'
import { useCopy, useLocale } from '../lib/locale.tsx'
import { emitFindOpen, saveFindSeed } from '../lib/findBar.ts'
import { setStudioModal } from '../lib/modalOpen.ts'
import { DialogPopup, DialogRoot } from '../ui/Dialog'
import { cn } from '../ui/cn.ts'

type FlatHit = { item: SearchItem; hit: SearchItem['hits'][number]; hitIndex: number }

function Highlight({ text, query }: { text: string; query: string }) {
  const needle = query.trim()
  if (!needle) return <>{text}</>
  const lower = text.toLowerCase()
  const target = needle.toLowerCase()
  const parts: ReactNode[] = []
  let at = 0
  let index = 0
  let hit = lower.indexOf(target, at)
  while (hit >= 0) {
    if (hit > at) parts.push(text.slice(at, hit))
    parts.push(
      <mark key={`${hit}-${index}`} className="search-hit">
        {text.slice(hit, hit + needle.length)}
      </mark>,
    )
    at = hit + needle.length
    index += 1
    hit = lower.indexOf(target, at)
  }
  if (at < text.length) parts.push(text.slice(at))
  return <>{parts}</>
}

/** 跨稿搜索浮层。结果按稿件分组，命中用蓝色薄染。选中后打开稿件并定位到第一处命中。 */
export function SearchOverlay({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const copy = useCopy()
  const { locale } = useLocale()
  const { goOrConfirm } = useDeskLeave()
  const [query, setQuery] = useState('')
  const [payload, setPayload] = useState<SearchPayload | null>(null)
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const flat = useMemo<FlatHit[]>(
    () =>
      (payload?.items ?? []).flatMap((item) =>
        item.hits.map((hit, hitIndex) => ({ item, hit, hitIndex })),
      ),
    [payload],
  )

  useEffect(() => {
    setStudioModal('search', open)
    if (!open) {
      setQuery('')
      setPayload(null)
      setSelected(0)
      setBusy(false)
    } else {
      window.setTimeout(() => inputRef.current?.focus(), 0)
    }
    return () => setStudioModal('search', false)
  }, [open])

  useEffect(() => {
    if (!open) return
    const needle = query.trim()
    if (!needle) {
      setPayload(null)
      setBusy(false)
      return
    }
    let cancelled = false
    setBusy(true)
    const timer = window.setTimeout(() => {
      void loadSearch(needle)
        .then((next) => {
          if (cancelled) return
          setPayload(next)
          setSelected(0)
        })
        .catch(() => {
          if (cancelled) return
          setPayload({ query: needle, total: 0, items: [] })
        })
        .finally(() => {
          if (!cancelled) setBusy(false)
        })
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, query])

  useEffect(() => {
    if (!open) return
    document.querySelector<HTMLElement>(`[data-search-index="${selected}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, selected])

  function openHit(entry: FlatHit) {
    const needle = payload?.query ?? query.trim()
    saveFindSeed({ query: needle })
    emitFindOpen({ query: needle })
    onOpenChange(false)
    goOrConfirm(entry.item.href)
  }

  function onInputKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setSelected((value) => (flat.length ? (value + 1) % flat.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSelected((value) => (flat.length ? (value - 1 + flat.length) % flat.length : 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const entry = flat[selected]
      if (entry) openHit(entry)
    }
  }

  const flatIndex = useMemo(() => {
    const map = new Map<string, number>()
    flat.forEach((entry, index) => {
      map.set(`${entry.item.collection}:${entry.item.id}:${entry.hitIndex}`, index)
    })
    return map
  }, [flat])

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      {open ? (
        <DialogPopup title={copy.search.title} size="lg">
          <div className="search-overlay">
            <div className="search-overlay-field">
              <Search className="search-overlay-icon" aria-hidden />
              <input
                ref={inputRef}
                type="text"
                className="search-overlay-input"
                value={query}
                placeholder={copy.search.placeholder}
                aria-label={copy.search.placeholder}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onInputKey}
              />
              <span className="search-overlay-summary">
                {payload ? copy.search.summary(payload.items.length, payload.total) : copy.search.hint}
              </span>
            </div>
            <div className="search-overlay-results scroll-fade-y">
              {busy && !payload ? <p className="search-overlay-empty">{copy.search.hint}</p> : null}
              {!busy && query.trim() && payload && payload.items.length === 0 ? (
                <p className="search-overlay-empty">{copy.search.empty}</p>
              ) : null}
              {payload?.items.map((item) => (
                <section key={`${item.collection}:${item.id}`} className="search-overlay-group">
                  <h3 className="search-overlay-title">
                    <Highlight text={item.title} query={payload.query} />
                    <span className="search-overlay-collection">{collectionLabel(item.collection, locale)}</span>
                  </h3>
                  <ul className="m-0 list-none p-0">
                    {item.hits.map((hit, hitIndex) => {
                      const at = flatIndex.get(`${item.collection}:${item.id}:${hitIndex}`) ?? 0
                      const active = at === selected
                      return (
                        <li key={`${hit.field}-${hitIndex}`}>
                          <button
                            type="button"
                            data-search-index={at}
                            className={cn('search-overlay-hit', active && 'is-on')}
                            onMouseMove={() => setSelected(at)}
                            onClick={() => openHit({ item, hit, hitIndex })}
                          >
                            <span className="search-overlay-field-label">
                              {hit.field === 'title'
                                ? copy.search.titleHit
                                : hit.field === 'digest'
                                  ? copy.search.digestHit
                                  : copy.search.bodyHit}
                            </span>
                            <span className="search-overlay-snippet">
                              <Highlight text={hit.snippet} query={payload.query} />
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </DialogPopup>
      ) : null}
    </DialogRoot>
  )
}

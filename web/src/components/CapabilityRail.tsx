import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Plus, Search, X } from 'lucide-react'
import { SegmentedControl } from '../ui/SegmentedControl'
import { cn } from '../ui/cn'

export type CapabilityFilterOption<F extends string> = {
  id: F
  label: string
  count: number
}

export type CapabilityRailItem<F extends string = string> = {
  id: string
  name: string
  description?: string
  tag?: string
  meta?: ReactNode
  group: F
  searchText?: string
  leading?: ReactNode
  headingAccessory?: ReactNode
  trailing?: ReactNode
  className?: string
}

export function CapabilityRail<F extends string>({
  title,
  ariaLabel,
  headingLevel = 2,
  action,
  onAdd,
  addLabel,
  overview,
  items,
  filters,
  allFilter,
  filter: controlledFilter,
  onFilterChange,
  selectedId,
  onSelect,
  filterLabel,
  filterPlaceholder,
  searchLabel,
  emptyLabel,
  noResultsLabel,
  clearLabel,
  clearSearchLabel,
  resultsLabel,
}: {
  title: string
  ariaLabel: string
  headingLevel?: 1 | 2
  action?: ReactNode
  onAdd?: () => void
  addLabel?: string
  overview?: ReactNode
  items: readonly CapabilityRailItem<F>[]
  filters: readonly CapabilityFilterOption<F>[]
  allFilter: F
  /** 传入后由父级控制筛选；不传时沿用组件内部状态。 */
  filter?: F
  onFilterChange?: (next: F) => void
  selectedId: string | null
  onSelect: (id: string) => void
  filterLabel: string
  filterPlaceholder: string
  searchLabel: string
  emptyLabel: ReactNode
  noResultsLabel: string
  clearLabel: string
  clearSearchLabel: string
  resultsLabel: (count: number) => string
}) {
  const listRef = useRef<HTMLUListElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const [query, setQuery] = useState('')
  const [innerFilter, setInnerFilter] = useState<F>(allFilter)
  const filter = controlledFilter ?? innerFilter
  const needle = query.trim().toLocaleLowerCase()
  const visibleItems = items.filter((item) => {
    if (filter !== allFilter && item.group !== filter) return false
    if (!needle) return true
    return `${item.name} ${item.id} ${item.description ?? ''} ${item.searchText ?? ''}`
      .toLocaleLowerCase()
      .includes(needle)
  })
  const Heading = headingLevel === 1 ? 'h1' : 'h2'
  const hasNarrowed = filter !== allFilter || query.length > 0

  function setFilter(next: F) {
    if (controlledFilter === undefined) setInnerFilter(next)
    onFilterChange?.(next)
  }

  function clearFilters() {
    setFilter(allFilter)
    setQuery('')
    inputRef.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    if (visibleItems.length <= 1) return
    event.preventDefault()
    const delta = event.key === 'ArrowDown' ? 1 : -1
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('.skills-item__select')
    const focusedButton = event.target instanceof Element ? event.target.closest('.skills-item__select') : null
    const focusedIndex = focusedButton ? Array.from(buttons ?? []).indexOf(focusedButton as HTMLButtonElement) : -1
    const selectedIndex = visibleItems.findIndex((item) => item.id === selectedId)
    const currentIndex = focusedIndex >= 0 ? focusedIndex : selectedIndex
    const startIndex = currentIndex < 0 ? (delta === 1 ? -1 : 0) : currentIndex
    const nextIndex = (startIndex + delta + visibleItems.length) % visibleItems.length
    const next = visibleItems[nextIndex]
    if (!next) return
    onSelect(next.id)
    buttons?.[nextIndex]?.focus()
  }

  return (
    <aside className="skills-rail capability-rail" aria-label={title}>
      <header className="skills-rail__head">
        <Heading>{title}</Heading>
        <div className="capability-rail__actions">
          {action ?? <span className="skills-tag is-mono">{items.length}</span>}
          {onAdd && addLabel ? (
            <button type="button" className="capability-rail__add" aria-label={addLabel} title={addLabel} onClick={onAdd}>
              <Plus className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
      </header>

      {overview}

      <SegmentedControl
        className="capability-filters"
        label={filterLabel}
        value={filter}
        onValueChange={(next) => setFilter(next as F)}
        controlsId={listId}
        fullWidth
        dense
        options={filters.map((option) => ({
          value: option.id,
          label: option.label,
          count: option.count,
        }))}
      />

      <div className="capability-filter">
        <Search className="capability-filter-icon size-4" aria-hidden />
        <input
          ref={inputRef}
          type="search"
          value={query}
          aria-label={searchLabel}
          placeholder={filterPlaceholder}
          className="capability-filter-input"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {query ? (
          <button
            type="button"
            className="capability-filter-clear"
            aria-label={clearSearchLabel}
            title={clearSearchLabel}
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
          >
            <X className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </div>

      <ul
        ref={listRef}
        id={listId}
        className="skills-list scroll-fade-y"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
      >
        {visibleItems.map((item) => {
          const selected = item.id === selectedId
          return (
            <li
              key={item.id}
              className={cn(
                'skills-item capability-item',
                selected && 'is-selected',
                Boolean(item.trailing) && 'has-trailing',
                item.className,
              )}
            >
              <button
                type="button"
                className="skills-item__select"
                aria-current={selected ? 'true' : undefined}
                onClick={() => onSelect(item.id)}
              >
                <span className="skills-item__row1">
                  {item.leading}
                  <span className="skills-item__name">{item.name}</span>
                  {item.headingAccessory}
                </span>
                {item.description ? <span className="skills-item__desc">{item.description}</span> : null}
                {item.tag || item.meta ? (
                  <span className="skills-item__tags">
                    {item.tag ? <code className="skills-code-tag">{item.tag}</code> : null}
                    {item.meta ? <span className="skills-item__meta">{item.meta}</span> : null}
                  </span>
                ) : null}
              </button>
              {item.trailing}
            </li>
          )
        })}
        {visibleItems.length === 0 ? (
          <li className="capability-filter-empty">
            {items.length === 0 ? emptyLabel : <p>{noResultsLabel}</p>}
            {hasNarrowed ? (
              <button type="button" className="capability-filter-reset" onClick={clearFilters}>
                {clearLabel}
              </button>
            ) : null}
          </li>
        ) : null}
      </ul>
      <p className="sr-only" role="status">
        {resultsLabel(visibleItems.length)}
      </p>
    </aside>
  )
}

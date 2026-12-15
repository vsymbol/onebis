import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ChannelMark } from '../components/channelMark.tsx'
import { copyQueueItem } from '../lib/copyQueueItem.ts'
import { runCopyTask } from '../lib/copyFeedback.ts'
import type { QueueItem, ShippedItem } from '../lib/http.ts'
import { calendarDay, collectionChannel, collectionLabel, contentTypeLabel, outletLabel } from '../lib/labels.ts'
import { useCopy } from '../lib/locale.tsx'
import { queueQuery } from '../lib/query.ts'
import { todayGroups } from '../lib/queueAttention.ts'
import { Button } from '../ui/Button'
import { SelectMenu } from '../ui/Select'
import { EmptyState } from '../ui/EmptyState'
import { ErrorState } from '../ui/ErrorState'
import { Skeleton } from '../ui/Skeleton'

function QueueRow({ item, meta, action }: { item: QueueItem; meta: string; action?: boolean }) {
  const copy = useCopy()
  const channel = collectionChannel(item.collection) ?? 'desk'
  return (
    <li className="queue-row flex items-center gap-3">
      <Link
        to={item.href}
        data-doc-link=""
        className="flex min-w-0 flex-1 items-center gap-3 text-ink no-underline"
      >
        <ChannelMark channel={channel} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="min-w-0 truncate text-base">{item.title}</span>
          {meta ? <span className="min-w-0 truncate text-sm text-muted">{meta}</span> : null}
        </span>
      </Link>
      {action ? (
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            void runCopyTask(() => copyQueueItem(item)).catch(() => undefined)
          }}
        >
          {copy.home.copyFull}
        </Button>
      ) : null}
    </li>
  )
}

function shippedMeta(item: ShippedItem, dueLabel: string): string {
  return item.outlets
    .map((row) => {
      const name = item.outlets.length > 1 ? `${outletLabel(row.outlet)} ` : ''
      const due = item.statsDue.includes(row.outlet) ? dueLabel : ''
      return `${name}${calendarDay(item.publishedAt)}${due}`
    })
    .join(' ')
}

export function Home() {
  const copy = useCopy()
  const queue = useQuery(queueQuery)
  const [channel, setChannel] = useState('')
  const [contentType, setContentType] = useState('')
  const filtered = useMemo(() => {
    const data = queue.data ?? { draft: [], review: [], published: [], readErrors: [] }
    const keep = (row: QueueItem) =>
      (channel === '' || collectionChannel(row.collection) === channel) &&
      (contentType === '' || row.contentType === contentType)
    return {
      draft: data.draft.filter(keep),
      review: data.review.filter(keep),
      published: data.published.filter(keep),
    }
  }, [queue.data, channel, contentType])
  const groups = todayGroups(filtered)
  const channels = useMemo(() => {
    const rows = queue.data ? [...queue.data.draft, ...queue.data.review, ...queue.data.published] : []
    const map = new Map<string, string>()
    for (const row of rows) {
      const key = collectionChannel(row.collection)
      if (key && !map.has(key)) map.set(key, collectionLabel(row.collection))
    }
    return [...map]
  }, [queue.data])
  const types = useMemo(() => {
    const rows = queue.data ? [...queue.data.draft, ...queue.data.review, ...queue.data.published] : []
    return [...new Set(rows.map((row) => row.contentType).filter(Boolean))]
  }, [queue.data])
  if (queue.isError) {
    return <ErrorState onRetry={() => void queue.refetch()} />
  }
  if (!queue.data) {
    return (
      <div className="flex flex-col gap-3 p-5">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    )
  }

  const columns = [
    { key: 'draft' as const, title: copy.home.draft, rows: groups.draft, action: false },
    { key: 'review' as const, title: copy.home.review, rows: groups.review, action: true },
    { key: 'published' as const, title: copy.home.published, rows: groups.published, action: false },
  ]
  const hasWork = queue.data.draft.length + queue.data.review.length + queue.data.published.length > 0
  const empty = !hasWork
  const noMatch = hasWork && columns.every((column) => column.rows.length === 0)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="home-view min-h-0 flex-1 overflow-auto">
        <div className="home-hero">
          <h1>{copy.home.title}</h1>
        </div>
        <div className="home-filters">
          <label>
            {copy.home.channel}
            <SelectMenu
              className="home-filter"
              label={copy.home.channel}
              value={channel}
              onValueChange={setChannel}
              options={[
                { value: '', label: copy.status.all },
                ...channels.map(([key, name]) => ({ value: key, label: name })),
              ]}
            />
          </label>
          <label>
            {copy.home.contentType}
            <SelectMenu
              className="home-filter"
              label={copy.home.contentType}
              value={contentType}
              onValueChange={setContentType}
              options={[
                { value: '', label: copy.status.all },
                ...types.map((key) => ({ value: key, label: contentTypeLabel(key) })),
              ]}
            />
          </label>
        </div>
        {(queue.data?.readErrors.length ?? 0) > 0 ? (
          <div className="mx-5 mt-4 rounded-md border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
            {queue.data?.readErrors.map((message) => <p key={message} className="m-0 whitespace-pre-wrap break-words">{message}</p>)}
          </div>
        ) : null}
        {empty ? (
          <EmptyState title={copy.home.empty}>{copy.home.emptyBody}</EmptyState>
        ) : null}
        {noMatch ? <p>{copy.home.noMatch}</p> : null}
        {!empty && !noMatch ? (
          <div className="home-board">
            {columns.map((column) => (
              <section key={column.key}>
                <h2 className="eyebrow m-0 mb-2 flex items-baseline gap-2">
                  {column.title}
                  <span className="font-medium text-muted tabular-nums">{column.rows.length}</span>
                </h2>
                {column.rows.length === 0 ? <p className="muted">{copy.attention[column.key]}</p> : (
                  <ul className="home-queue">
                    {column.rows.map((item) => {
                      const hasOutlets = column.key === 'published' && 'outlets' in item && item.outlets.length > 0
                      return (
                        <QueueRow
                          key={`${item.collection}:${item.id}`}
                          item={item}
                          meta={[
                            hasOutlets ? '' : collectionLabel(item.collection),
                            hasOutlets ? '' : calendarDay(item.updatedAt),
                            item.publishedBehind ? copy.stage.behind : '',
                            hasOutlets ? shippedMeta(item, copy.home.statsDue) : '',
                          ].filter(Boolean).join(' · ')}
                          action={column.action}
                        />
                      )
                    })}
                  </ul>
                )}
              </section>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

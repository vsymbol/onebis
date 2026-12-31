import type { CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { defaultPlatformRail } from '../../../src/core/manuscript.ts'
import { ChannelMark } from '../components/channelMark.tsx'
import { useCopy, useLocale } from '../lib/locale.tsx'
import { queueQuery, settingsQuery } from '../lib/query.ts'
import { railItems, todaySummary } from '../lib/queueAttention.ts'
import { EmptyState } from '../ui/EmptyState'
import { ErrorState } from '../ui/ErrorState'
import { Skeleton } from '../ui/Skeleton'

export function Home() {
  const copy = useCopy()
  const { locale } = useLocale()
  const queue = useQuery(queueQuery)
  const settings = useQuery(settingsQuery)

  if (queue.isError) return <ErrorState onRetry={() => void queue.refetch()} />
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

  const data = queue.data
  const rail = settings.data?.platformRail ?? defaultPlatformRail()
  const summary = todaySummary(data, railItems(locale, rail.order))
  const empty = summary.total === 0
  const states = [
    { tone: 'primary', label: copy.home.manuscriptTotal, count: summary.total, platforms: null },
    { tone: 'neutral', label: copy.home.writing, count: summary.stages.draft, platforms: summary.draftPlatforms },
    { tone: 'secondary', label: copy.home.awaiting, count: summary.stages.review, platforms: summary.reviewPlatforms },
    { tone: 'strong', label: copy.home.publishedTotal, count: summary.stages.published, platforms: null },
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="home-view min-h-0 flex-1 overflow-auto">
        <div className="home-hero">
          <h1>{copy.home.title}</h1>
        </div>
        {data.readErrors.length > 0 ? (
          <div
            className="mx-5 mt-4 rounded-md border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
            role="alert"
          >
            {data.readErrors.map((message) => (
              <p key={message} className="m-0 whitespace-pre-wrap break-words">
                {message}
              </p>
            ))}
          </div>
        ) : null}
        {empty ? (
          <EmptyState title={copy.home.empty}>{copy.home.emptyBody}</EmptyState>
        ) : (
          <div className="home-dashboard">
            <div className="home-states">
              {states.map((state) => (
                <section key={state.label} className={`home-state home-state-${state.tone}`}>
                  <div className="home-state-head">
                    <h2>{state.label}</h2>
                    {state.platforms !== null ? (
                      <span className="home-state-chip">{copy.home.platformSpread(state.platforms)}</span>
                    ) : null}
                  </div>
                  <span className="home-state-count" style={{ '--count': state.count } as CSSProperties}>
                    <span className="sr-only">{state.count}</span>
                    <span className="home-count-digits" aria-hidden="true" />
                  </span>
                  {state.tone === 'primary' ? <span className="home-state-shape" aria-hidden="true" /> : null}
                </section>
              ))}
            </div>
            <section className="home-panel" aria-labelledby="home-platforms-title">
              <dl className="home-metrics">
                <div className="home-metric">
                  <dt className="home-metric-label">{copy.home.formats}</dt>
                  <dd className="home-metric-values">
                    {summary.formats.map(({ id, count }) => (
                      <span key={id}>{copy.manuscript[id]} <b>{count}</b></span>
                    ))}
                  </dd>
                </div>
                <div className="home-metric">
                  <dt className="home-metric-label">{copy.home.updated}</dt>
                  <dd className="home-metric-values">
                    <span>{copy.home.title} <b>{summary.updatedToday}</b></span>
                    <span>{copy.home.lastSevenDays} <b>{summary.updatedWeek}</b></span>
                  </dd>
                </div>
                <div className="home-metric">
                  <dt className="home-metric-label">{copy.home.published}</dt>
                  <dd className="home-metric-values">
                    <span>{copy.home.lastSevenDays} <b>{summary.publishedWeek}</b></span>
                    <span>{copy.home.statsDueLabel} <b>{summary.statsDue}</b></span>
                  </dd>
                </div>
              </dl>
              <div className="home-divider" aria-hidden="true" />
              <div className="home-panel-head">
                <h2 id="home-platforms-title">{copy.home.platformBoard}</h2>
              </div>
              <ul className="home-platform-grid">
                {summary.platforms.map(({ item, draft, review, published, total }) => (
                  <li key={item.channel}>
                    <Link to={item.to} className="home-platform-card" data-empty={total === 0 ? '' : undefined}>
                      <span className="home-platform-icon">
                        <ChannelMark channel={item.channel} />
                      </span>
                      <span className="home-platform-copy">
                        <span className="home-platform-name">{item.label}</span>
                        {total > 0 ? (
                          <span className="home-platform-split">
                            {copy.home.platformSplit(draft, review, published)}
                          </span>
                        ) : null}
                      </span>
                      {total > 0 ? <span className="home-platform-total">{total}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}

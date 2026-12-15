import { useEffect, useMemo, useState } from 'react'
import type { ActivityRow, useActivity } from '../lib/events.tsx'
import type { StudioCopy } from '../lib/copy/index.ts'
import { useCopy, useLocale } from '../lib/locale.tsx'
import { absoluteTime, dayLabel, groupActivity, relativeTime } from '../lib/activityView.ts'

const PAGE = 6

function stageLabel(value: string | boolean | undefined, copy: StudioCopy): string {
  if (typeof value !== 'string') return ''
  return (copy.status as Record<string, string>)[value] ?? value
}

function fieldLabels(row: ActivityRow, copy: StudioCopy): string[] {
  const seen = new Set<string>()
  const labels: string[] = []
  const fields = copy.activity.fields as Record<string, string>
  for (const key of row.changed ?? []) {
    const label = fields[key] ?? copy.activity.fields.other
    if (seen.has(label)) continue
    seen.add(label)
    labels.push(label)
  }
  return labels
}

function actionText(row: ActivityRow, copy: StudioCopy): string {
  switch (row.type) {
    case 'item.created':
      return copy.activity.created
    case 'item.updated': {
      const labels = fieldLabels(row, copy)
      return copy.activity.updated(labels.length > 0 ? copy.activity.joinFields(labels) : '')
    }
    case 'item.deleted':
      return copy.activity.deleted
    case 'stage.changed':
      return copy.activity.stage(stageLabel(row.from, copy), stageLabel(row.to, copy))
    case 'readiness.changed': {
      const label = (value: string | boolean | undefined) =>
        value === true ? copy.activity.ready : copy.activity.notReady
      return copy.activity.readiness(label(row.from), label(row.to))
    }
    case 'artifact.saved':
      return copy.activity.artifact
    case 'copied':
      return copy.activity.copied
    default:
      return copy.activity.updated('')
  }
}

export function ActivityLog({ activity }: { activity: ReturnType<typeof useActivity> }) {
  const copy = useCopy()
  const { locale } = useLocale()
  const [visible, setVisible] = useState(PAGE)
  const [requestedOlder, setRequestedOlder] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const groups = useMemo(() => groupActivity(activity.rows), [activity.rows])
  const shown = groups.slice(0, visible)
  const canShowMore = visible < groups.length || activity.hasMore
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function showOlder() {
    setRequestedOlder(true)
    setVisible((value) => value + PAGE)
    if (visible >= groups.length && activity.hasMore) activity.loadOlder()
  }

  let lastDay = ''
  return (
    <section className="activity-log">
      <h2>{copy.activity.title}</h2>
      {activity.error ? <p className="muted">{copy.activity.loadFailed}</p> : null}
      {groups.length > 0 ? (
        <ol className="activity-list">
          {shown.map((group) => {
            const latest = group.latest
            const key = latest.activityId
            const day = dayLabel(latest.at, now, copy, locale)
            const showDay = day !== lastDay
            lastDay = day
            return (
              <li className="activity-item" key={key}>
                {showDay ? <p className="activity-day">{day}</p> : null}
                <div className="activity-row" data-source={latest.source}>
                  <span className="activity-dot" aria-hidden />
                  <time className="activity-time" dateTime={latest.at} title={absoluteTime(latest.at, locale)}>
                    {relativeTime(latest.at, now, copy, locale)}
                  </time>
                  <span className="activity-body">
                    <span className="activity-source">{copy.activity[latest.source]}</span>
                    {actionText(latest, copy)}
                    {group.rows.length > 1 ? (
                      <button
                        type="button"
                        className="activity-count"
                        aria-expanded={expanded.has(key)}
                        onClick={() => toggle(key)}
                      >
                        {copy.activity.times(group.rows.length)}
                      </button>
                    ) : null}
                  </span>
                </div>
                {group.rows.length > 1 && expanded.has(key) ? (
                  <ol className="activity-subrows">
                    {group.rows.slice(1).map((row) => (
                      <li className="activity-subrow" key={row.activityId}>
                        <time dateTime={row.at} title={absoluteTime(row.at, locale)}>
                          {relativeTime(row.at, now, copy, locale)}
                        </time>
                        <span>{actionText(row, copy)}</span>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </li>
            )
          })}
        </ol>
      ) : null}
      {groups.length > 0 && canShowMore ? (
        <button type="button" className="activity-more" disabled={activity.loading} onClick={showOlder}>
          {copy.activity.loadOlder}
        </button>
      ) : null}
      {groups.length > 0 && !canShowMore && requestedOlder ? <p className="activity-end muted">{copy.activity.end}</p> : null}
    </section>
  )
}

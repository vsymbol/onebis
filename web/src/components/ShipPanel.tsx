import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import {
  LINE_OUTLETS,
  SHIP_FIELDS,
  SHIP_METRICS,
  statsDue,
  type Ship,
  type ShipEntry,
  type ShipEntryPatch,
  type ShipMetric,
  type ShipOutlet,
  type ShipStats,
  type ShipStatsPatch,
} from '../../../src/core/ship.ts'
import { nowDay } from '../../../src/core/topic.ts'
import { PublishInfoGroup, PublishInfoRow } from './PublishInfo.tsx'
import { DESK_MARK } from './deskMarks.tsx'
import { Button, buttonClass } from '../ui/Button.tsx'
import { SelectMenu } from '../ui/Select.tsx'
import { type ShipMeta, type ShipMetaPatch, type StudioLine } from '../lib/http.ts'
import { calendarDay } from '../lib/labels.ts'
import { useCopy } from '../lib/locale.tsx'
import { isOverlayBlur } from './LeaveDirty.tsx'

function metricText(value: number | boolean | undefined): string {
  return typeof value === 'number' ? String(value) : ''
}

function toDraft(stats: ShipStats | null, specs: readonly ShipMetric[]): Record<string, string> {
  const draft: Record<string, string> = {}
  for (const spec of specs) {
    const value = stats?.metrics[spec.key]
    draft[spec.key] = spec.kind === 'flag' ? (typeof value === 'boolean' ? String(value) : '') : metricText(value)
  }
  return draft
}

function parseMetric(spec: ShipMetric, text: string): number | null {
  if (spec.kind === 'percent') {
    if (!/^\d+(\.\d+)?$/.test(text)) return null
    const value = Number(text)
    return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null
  }
  if (!/^\d+$/.test(text)) return null
  const value = Number(text)
  return Number.isSafeInteger(value) ? value : null
}

function linkFromClipboard(text: string): string {
  const match = text.match(/https?:\/\/[^\s，。；、）】》]+/)
  return match ? match[0] : ''
}

/** 当前平台的发布链接与一周数据。复用发布信息的白卡与左右行布局；指标放进一条发丝线连体统计条。 */
function ShipRecordFields({
  outlet,
  entry,
  onSave,
}: {
  outlet: ShipOutlet
  entry: ShipEntry
  onSave: (patch: ShipMetaPatch, field: string) => void
}) {
  const copy = useCopy()
  const uid = useId()
  const fields = SHIP_FIELDS[outlet]
  const specs = SHIP_METRICS[outlet]
  const labels = copy.ship.metrics[outlet] as Record<string, string>
  const [url, setUrl] = useState(entry.url)
  const [draft, setDraft] = useState<Record<string, string>>(() => toDraft(entry.stats, specs))
  const savedUrl = useRef(entry.url)
  const savedStats = useRef(entry.stats)
  const trimmedUrl = url.trim()
  const openable = /^https?:\/\//.test(trimmedUrl)

  // 连续填几项时保存会逐个返回；只把用户没改过的项换成服务端值，避免回写覆盖正在输入的内容。
  useEffect(() => {
    setUrl((current) => (current === savedUrl.current ? entry.url : current))
    savedUrl.current = entry.url
  }, [entry.url])
  useEffect(() => {
    const next = toDraft(entry.stats, specs)
    const before = toDraft(savedStats.current, specs)
    setDraft((current) => {
      const merged = { ...current }
      for (const spec of specs) {
        if (current[spec.key] === before[spec.key] || current[spec.key] === undefined) merged[spec.key] = next[spec.key]
      }
      return merged
    })
    savedStats.current = entry.stats
  }, [entry.stats, specs])

  function commit(next: ShipEntryPatch, field: string) {
    onSave({ ship: { [outlet]: next } }, field)
  }

  function commitMetric(key: string, value: number | boolean | null) {
    const stats: ShipStatsPatch = { capturedAt: nowDay(new Date()), metrics: { [key]: value } }
    commit({ stats }, copy.ship.week)
  }

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText()
      const link = linkFromClipboard(text)
      if (link === '') return
      setUrl(link)
      commit({ url: link }, copy.ship.url)
    } catch {
      // 浏览器不提供剪贴板读取时，用户仍可在输入框里直接粘贴
    }
  }

  function blurMetric(spec: ShipMetric) {
    const original = metricText(entry.stats?.metrics[spec.key])
    const text = (draft[spec.key] ?? '').trim()
    if (text === original) return
    if (text === '') {
      if (entry.stats?.metrics[spec.key] !== undefined) commitMetric(spec.key, null)
      return
    }
    const parsed = parseMetric(spec, text)
    if (parsed === null) {
      setDraft((current) => ({ ...current, [spec.key]: original }))
      return
    }
    commitMetric(spec.key, parsed)
  }

  const urlId = `${uid}-url`
  const metricsId = `${uid}-metrics`
  const rowLabel = entry.stats ? (
    <span className="ship-stats-label">
      <span>{copy.ship.week}</span>
      <span className="ship-stats-captured" title={copy.ship.captured}>{calendarDay(entry.stats.capturedAt)}</span>
    </span>
  ) : copy.ship.week

  return (
    <>
      {fields.includes('url') ? (
        <PublishInfoRow label={copy.ship.url} htmlFor={urlId} className="ship-url-row">
          <input
            id={urlId}
            className="ship-input ship-url-input"
            value={url}
            placeholder="https://"
            onChange={(e) => setUrl(e.target.value)}
            onBlur={(e) => {
              if (isOverlayBlur(e)) return
              if (url.trim() !== entry.url) commit({ url: url.trim() }, copy.ship.url)
            }}
          />
          {openable ? (
            <a
              className={buttonClass('ghost', 'sm', 'ship-link-action')}
              href={trimmedUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={copy.ship.open}
              title={copy.ship.open}
            >
              <DESK_MARK.externalLink aria-hidden />
              {copy.ship.open}
            </a>
          ) : trimmedUrl === '' ? (
            <Button
              variant="ghost"
              size="sm"
              className="ship-link-action"
              aria-label={copy.ship.pasteLink}
              title={copy.ship.pasteLink}
              onClick={() => void pasteFromClipboard()}
            >
              <DESK_MARK.paste aria-hidden />
              {copy.ship.pasteLink}
            </Button>
          ) : null}
        </PublishInfoRow>
      ) : null}
      {fields.includes('stats') ? (
        <PublishInfoRow label={rowLabel} className="ship-stats-row">
          <div
            id={metricsId}
            className="ship-metrics"
            role="group"
            aria-label={copy.ship.week}
            style={{ '--ship-metric-cols': specs.length } as CSSProperties}
          >
            {specs.map((spec) => {
              const label = labels[spec.key] ?? spec.key
              if (spec.kind === 'flag') {
                return (
                  <div className="ship-metric" key={spec.key}>
                    <span className="ship-metric-label">{label}</span>
                    <SelectMenu
                      id={`${uid}-${spec.key}`}
                      value={draft[spec.key] ?? ''}
                      options={[
                        { value: '', label: '—' },
                        { value: 'true', label: copy.ship.flagYes },
                        { value: 'false', label: copy.ship.flagNo },
                      ]}
                      label={label}
                      className="ship-metric-select"
                      onValueChange={(next) => {
                        const before = entry.stats?.metrics[spec.key]
                        setDraft((current) => ({ ...current, [spec.key]: next }))
                        const value = next === '' ? null : next === 'true'
                        if (value === null ? before === undefined : before === value) return
                        commitMetric(spec.key, value)
                      }}
                    />
                  </div>
                )
              }
              const inputId = `${uid}-${spec.key}`
              return (
                <label className="ship-metric" key={spec.key} htmlFor={inputId}>
                  <span className="ship-metric-label">{label}</span>
                  <span className="ship-metric-value">
                    <input
                      id={inputId}
                      className="ship-metric-input"
                      value={draft[spec.key] ?? ''}
                      placeholder="—"
                      inputMode={spec.kind === 'percent' ? 'decimal' : 'numeric'}
                      onChange={(e) => {
                        const next = e.target.value
                        setDraft((current) => ({ ...current, [spec.key]: next }))
                      }}
                      onBlur={(e) => {
                        if (isOverlayBlur(e)) return
                        blurMetric(spec)
                      }}
                    />
                    {spec.kind === 'percent' ? <span className="ship-metric-unit" aria-hidden>%</span> : null}
                  </span>
                </label>
              )
            })}
          </div>
        </PublishInfoRow>
      ) : null}
    </>
  )
}

/** 版本比较沿用的发布记录文本行，与发布信息共用同一套标签。 */
export function shipRevisionRows(ship: Ship, copy: ReturnType<typeof useCopy>) {
  const rows: { label: string; text: string }[] = []
  for (const outlet of Object.keys(ship) as ShipOutlet[]) {
    const entry = ship[outlet]
    if (!entry) continue
    if (SHIP_FIELDS[outlet].includes('url') && entry.url) rows.push({ label: copy.ship.url, text: entry.url })
    if (SHIP_FIELDS[outlet].includes('stats') && entry.stats) {
      const labels = copy.ship.metrics[outlet] as Record<string, string>
      const parts: string[] = []
      for (const spec of SHIP_METRICS[outlet]) {
        const value = entry.stats.metrics[spec.key]
        if (value === undefined) continue
        const text = typeof value === 'boolean' ? (value ? copy.ship.flagYes : copy.ship.flagNo) : String(value)
        parts.push(`${labels[spec.key] ?? spec.key} ${text}`)
      }
      if (parts.length > 0) rows.push({ label: copy.ship.week, text: parts.join(' · ') })
    }
  }
  return rows
}

/** 发布记录。发布日期随发布阶段自动写入；链接和数据只登记当前平台自己的出口。 */
export function ShipPanel({
  line,
  meta,
  saving,
  onSave,
}: {
  line: StudioLine
  meta: ShipMeta
  saving: boolean
  onSave: (patch: ShipMetaPatch, field: string) => void
}) {
  const copy = useCopy()
  const recordId = useId()
  const outlet = LINE_OUTLETS[line][0]
  if (!outlet) return null
  const entry = meta.ship[outlet] ?? EMPTY_ENTRY
  const due = statsDue(meta.ship, meta.publishedAt, nowDay(new Date())).includes(outlet)

  return (
    <section className="ship-panel" aria-busy={saving}>
      <PublishInfoGroup
        id={recordId}
        className="ship-record"
        title={copy.ship.record}
        aside={meta.publishedAt ? (
          <span
            className="ship-panel-date"
            title={copy.ship.published}
            aria-label={`${copy.ship.published} ${calendarDay(meta.publishedAt)}`}
          >
            {calendarDay(meta.publishedAt)}
          </span>
        ) : undefined}
      >
        <ShipRecordFields outlet={outlet} entry={entry} onSave={onSave} />
      </PublishInfoGroup>
      {due ? (
        <p className="ship-due">
          <DESK_MARK.alert className="size-3" aria-hidden />
          {copy.ship.weekDue}
        </p>
      ) : null}
    </section>
  )
}

const EMPTY_ENTRY: ShipEntry = { url: '', stats: null }

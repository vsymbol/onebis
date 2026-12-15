import { ChartNoAxesColumn, CircleAlert, Link2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { LINE_OUTLETS, SHIP_FIELDS, statsDue } from '../../../src/core/ship.ts'
import { nowDay } from '../../../src/core/topic.ts'
import { ChannelMark } from './channelMark.tsx'
import {
  type ShipEntry,
  type ShipMeta,
  type ShipMetaPatch,
  type ShipOutlet,
  type StudioLine,
} from '../lib/http.ts'
import { calendarDay, outletLabel } from '../lib/labels.ts'
import { useCopy } from '../lib/locale.tsx'
import { isOverlayBlur } from './LeaveDirty.tsx'

const EMPTY_ENTRY: ShipEntry = { url: '', stats: '' }

/** 一张卡的字段由平台注册表决定。所有平台共用这里的读写和校验。 */
function ShipRecordFields({
  outlet,
  entry,
  saving,
  onSave,
}: {
  outlet: ShipOutlet
  entry: ShipEntry
  saving: boolean
  onSave: (patch: ShipMetaPatch, field: string) => void
}) {
  const copy = useCopy()
  const fields = SHIP_FIELDS[outlet]
  const [url, setUrl] = useState(entry.url)
  const [stats, setStats] = useState(entry.stats)

  useEffect(() => setUrl(entry.url), [entry.url])
  useEffect(() => setStats(entry.stats), [entry.stats])

  const statsLabel = copy.ship.week
  const statsPlaceholder = copy.ship.statsPlaceholder[outlet === 'wechat-channels' ? 'channels' : outlet]

  function commit(next: Partial<ShipEntry>, field: string) {
    onSave({ ship: { [outlet]: next } }, field)
  }

  return (
    <fieldset className="ship-row-fields" disabled={saving}>
      <legend className="sr-only">{outletLabel(outlet)}</legend>
      {fields.includes('url') ? (
        <label className="ship-control">
          <span className="ship-control-label">{copy.ship.url}</span>
          <span className="ship-control-box">
            <Link2 className="ship-control-icon" aria-hidden />
            <input
              className="ship-control-input"
              value={url}
              placeholder="https://"
              onChange={(e) => setUrl(e.target.value)}
              onBlur={(e) => {
                if (isOverlayBlur(e)) return
                if (url.trim() !== entry.url) commit({ url: url.trim() }, copy.ship.url)
              }}
            />
          </span>
        </label>
      ) : null}
      {fields.includes('stats') ? (
        <label className="ship-control">
          <span className="ship-control-label">{statsLabel}</span>
          <span className="ship-control-box">
            <ChartNoAxesColumn className="ship-control-icon" aria-hidden />
            <input
              className="ship-control-input"
              value={stats}
              placeholder={statsPlaceholder}
              onChange={(e) => setStats(e.target.value)}
              onBlur={(e) => {
                if (isOverlayBlur(e)) return
                if (stats.trim() !== entry.stats) commit({ stats: stats.trim() }, statsLabel)
              }}
            />
          </span>
        </label>
      ) : null}
    </fieldset>
  )
}

function ShipRecordRow({
  outlet,
  entry,
  saving,
  onSave,
}: {
  outlet: ShipOutlet
  entry: ShipEntry
  saving: boolean
  onSave: (patch: ShipMetaPatch, field: string) => void
}) {
  return (
    <div className="ship-row">
      <div className="ship-row-head">
        <ChannelMark channel={outlet} />
        <span className="ship-row-name">{outletLabel(outlet)}</span>
      </div>
      <ShipRecordFields outlet={outlet} entry={entry} saving={saving} onSave={onSave} />
    </div>
  )
}

/** 发布记录。日期随发布阶段自动写入，这里只登记当前平台的链接和数据。 */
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
  const lineOutlets: readonly ShipOutlet[] = LINE_OUTLETS[line]
  const due = statsDue(meta.ship, meta.publishedAt, nowDay(new Date())).filter((outlet) =>
    lineOutlets.includes(outlet),
  )

  return (
    <section className="ship-panel">
      <div className="ship-panel-head">
        <h3>{copy.ship.record}</h3>
        <span className={`ship-panel-date${meta.publishedAt ? '' : ' is-muted'}`}>
          {meta.publishedAt ? `${copy.ship.published} · ${calendarDay(meta.publishedAt)}` : copy.ship.dateAuto}
        </span>
      </div>
      <div className="ship-ledger">
        {lineOutlets.map((outlet) => (
          <ShipRecordRow
            key={outlet}
            outlet={outlet}
            entry={meta.ship[outlet] ?? EMPTY_ENTRY}
            saving={saving}
            onSave={onSave}
          />
        ))}
      </div>
      {due.length > 0 ? (
        <p className="ship-due">
          <CircleAlert className="size-3" aria-hidden />
          {copy.ship.weekDue}
        </p>
      ) : null}
    </section>
  )
}

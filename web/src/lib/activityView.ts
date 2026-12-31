/** 操作记录的纯展示逻辑：同类合并、相对时间、按天分组。 */
import type { StudioLocale } from '../../../src/locale.ts'
import type { StudioCopy } from './copy/index.ts'
import type { ActivityRow } from './events.tsx'
import { calendarDay } from './labels.ts'

export type ActivityGroup = { latest: ActivityRow; rows: ActivityRow[] }

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** 同一人、同一类动作在半小时内连续发生，合成一条。 */
const MERGE_WINDOW = 30 * MINUTE

function dayKey(iso: string): string {
  const date = new Date(iso)
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function mergeable(newer: ActivityRow, older: ActivityRow): boolean {
  if (newer.type !== older.type || newer.source !== older.source) return false
  if (newer.type !== 'item.updated' && newer.type !== 'copied') return false
  const signature = (row: ActivityRow) => (row.changed ?? []).slice().sort().join(',')
  if (signature(newer) !== signature(older)) return false
  if (dayKey(newer.at) !== dayKey(older.at)) return false
  const gap = Date.parse(newer.at) - Date.parse(older.at)
  return gap >= 0 && gap <= MERGE_WINDOW
}

/** 输入按时间倒序；只合并相邻的同签名记录。 */
export function groupActivity(rows: ActivityRow[]): ActivityGroup[] {
  const groups: ActivityGroup[] = []
  for (const row of rows) {
    const last = groups[groups.length - 1]
    if (last && mergeable(last.latest, row)) last.rows.push(row)
    else groups.push({ latest: row, rows: [row] })
  }
  return groups
}

function calendarDaysAgo(iso: string, now: number): number {
  const at = new Date(iso)
  const today = new Date(now)
  return Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
    - new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()) / DAY)
}

export function relativeTime(iso: string, now: number, copy: StudioCopy, locale: StudioLocale): string {
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ''
  const diff = Math.max(0, now - at)
  if (diff < MINUTE) return copy.activity.time.justNow
  if (diff < HOUR) return copy.activity.time.minutesAgo(Math.floor(diff / MINUTE))
  const days = calendarDaysAgo(iso, now)
  if (days === 0) return copy.activity.time.hoursAgo(Math.floor(diff / HOUR))
  if (days === 1) return copy.activity.time.yesterday
  if (days < 7) return copy.activity.time.daysAgo(days)
  return dayLabel(iso, now, copy, locale)
}

export function dayLabel(iso: string, now: number, copy: StudioCopy, locale: StudioLocale): string {
  const at = new Date(iso)
  const today = new Date(now)
  const diff = calendarDaysAgo(iso, now)
  if (diff === 0) return copy.activity.time.today
  if (diff === 1) return copy.activity.time.yesterdayLabel
  const sameYear = at.getFullYear() === today.getFullYear()
  return new Intl.DateTimeFormat(locale === 'en' ? 'en' : 'zh-CN', {
    ...(sameYear ? {} : { year: 'numeric' }),
    month: 'long',
    day: 'numeric',
  }).format(at)
}

export function absoluteTime(iso: string, locale: StudioLocale): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en' : 'zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date(iso))
}

/** 预览只在平台确认的位置显示发布时间；长日历、长日期和短日历按平台用于详情，完整时间用于时间戳，相对时间用于信息流。 */
export function publishedTimeLabel(
  iso: string | null | undefined,
  format: 'calendar' | 'longCalendar' | 'longDate' | 'datetime' | 'relative',
  copy: StudioCopy,
  locale: StudioLocale,
): string | undefined {
  if (!iso) return undefined
  if (format === 'relative') return relativeTime(iso, Date.now(), copy, locale)
  if (format === 'longCalendar') {
    const [year, month, day] = calendarDay(iso).split('-').map(Number)
    return copy.platformPreview.longCalendarDate(year!, month!, day!)
  }
  if (format === 'longDate') {
    const [year, month, day] = calendarDay(iso).split('-').map(Number)
    return new Intl.DateTimeFormat(locale === 'en' ? 'en' : 'zh-CN', {
      year: 'numeric', month: 'long', day: 'numeric',
    }).format(new Date(year!, month! - 1, day!))
  }
  if (format === 'datetime') {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(new Date(iso))
  }
  return calendarDay(iso)
}

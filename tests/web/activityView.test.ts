import { test, expect } from 'vitest'
import { groupActivity, relativeTime, dayLabel, publishedTimeLabel } from '../../web/src/lib/activityView.ts'
import type { ActivityRow } from '../../web/src/lib/events.tsx'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { copyEn } from '../../web/src/lib/copy/en.ts'

function row(at: string, overrides: Partial<ActivityRow> = {}): ActivityRow {
  return {
    seq: 1,
    activityId: at,
    at,
    type: 'item.updated',
    channel: 'wechat',
    id: '01',
    source: 'desk',
    changed: ['blocks'],
    ...overrides,
  }
}

test('预览详情按平台显示对应日期格式', () => {
  const iso = '2026-11-20T09:30:00+08:00'
  expect(publishedTimeLabel(iso, 'calendar', copyZh, 'zh')).toBe('2026-11-20')
  expect(publishedTimeLabel(iso, 'longCalendar', copyZh, 'zh')).toBe('2026年11月20日')
  expect(publishedTimeLabel(iso, 'longDate', copyZh, 'zh')).toBe('2026年11月20日')
  expect(publishedTimeLabel('2025-06-09', 'longDate', copyZh, 'zh')).toBe('2025年6月9日')
  expect(publishedTimeLabel('2025-06-09', 'longDate', copyEn, 'en')).toBe('June 9, 2025')
  expect(publishedTimeLabel(iso, 'datetime', copyZh, 'zh')).toMatch(/2026\/11\/20 09:30/)
  expect(publishedTimeLabel(null, 'datetime', copyZh, 'zh')).toBeUndefined()
})

test('长日期把纯日期作为稿件日历日，完整时间仍按本地时区显示', () => {
  const originalTZ = process.env.TZ
  process.env.TZ = 'America/Los_Angeles'
  try {
    expect(publishedTimeLabel('2026-11-20', 'longCalendar', copyZh, 'zh')).toBe('2026年11月20日')
    expect(publishedTimeLabel('2026-11-20T09:30:00+08:00', 'longCalendar', copyZh, 'zh')).toBe('2026年11月19日')
    expect(publishedTimeLabel('2026-11-20', 'longDate', copyZh, 'zh')).toBe('2026年11月20日')
    expect(publishedTimeLabel('2026-11-20T09:30:00+08:00', 'longDate', copyZh, 'zh')).toBe('2026年11月19日')
  } finally {
    if (originalTZ === undefined) delete process.env.TZ
    else process.env.TZ = originalTZ
  }
})

test('同一人同一字段的连续保存合并成一条', () => {
  const groups = groupActivity([
    row('2026-12-03T10:20:00.000Z'),
    row('2026-12-03T10:10:00.000Z'),
    row('2026-12-03T10:00:00.000Z'),
  ])
  expect(groups).toHaveLength(1)
  expect(groups[0]?.rows).toHaveLength(3)
  expect(groups[0]?.latest.at).toBe('2026-12-03T10:20:00.000Z')
})

test('字段不同或间隔超过半小时不合并', () => {
  const byField = groupActivity([
    row('2026-12-03T10:10:00.000Z', { changed: ['title'] }),
    row('2026-12-03T10:05:00.000Z', { changed: ['blocks'] }),
  ])
  expect(byField).toHaveLength(2)
  const byGap = groupActivity([
    row('2026-12-03T11:00:00.000Z'),
    row('2026-12-03T10:00:00.000Z'),
  ])
  expect(byGap).toHaveLength(2)
})

test('字段顺序不同不影响合并', () => {
  const groups = groupActivity([
    row('2026-12-03T10:10:00.000Z', { changed: ['title', 'blocks'] }),
    row('2026-12-03T10:05:00.000Z', { changed: ['blocks', 'title'] }),
  ])
  expect(groups).toHaveLength(1)
})

test('阶段和附件这类事件逐条保留', () => {
  const groups = groupActivity([
    row('2026-12-03T10:02:00.000Z', { type: 'stage.changed', changed: undefined, from: 'draft', to: 'review' }),
    row('2026-12-03T10:01:00.000Z', { type: 'stage.changed', changed: undefined, from: 'draft', to: 'review' }),
  ])
  expect(groups).toHaveLength(2)
})

test('相对时间和按天标签', () => {
  const now = Date.parse('2026-12-03T12:00:00.000Z')
  expect(relativeTime('2026-12-03T11:59:40.000Z', now, copyZh, 'zh')).toBe('刚刚')
  expect(relativeTime('2026-12-03T11:30:00.000Z', now, copyZh, 'zh')).toBe('30 分钟前')
  expect(relativeTime('2026-12-02T11:00:00.000Z', now, copyZh, 'zh')).toBe('昨天')
  expect(dayLabel('2026-12-03T11:30:00.000Z', now, copyZh, 'zh')).toBe('今天')
  expect(dayLabel('2026-12-02T11:00:00.000Z', now, copyEn, 'en')).toBe('Yesterday')
})

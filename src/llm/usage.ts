import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'

export type LlmUsageEvent = {
  at: number
  promptTokens: number
  completionTokens: number
  durationMs: number
}

type LlmUsageLast = {
  tokensPerSec: number
  durationMs: number
}

export type LlmUsageView = {
  window: string
  requests: number
  promptTokens: number
  completionTokens: number
  last: LlmUsageLast | null
}

const USAGE_SPEED_MIN_MS = 100

export function tokensPerSec(completionTokens: number, durationMs: number): number | null {
  if (completionTokens <= 0 || durationMs < USAGE_SPEED_MIN_MS) return null
  return completionTokens / (durationMs / 1000)
}

function twoDigit(n: number): string {
  return String(n).padStart(2, '0')
}

export function usageWindowLabel(since: number, now: number): string {
  const start = new Date(since)
  const current = new Date(now)
  const hm = `${twoDigit(start.getHours())}:${twoDigit(start.getMinutes())}`
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime()
  const nowDay = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime()
  const dayDiff = Math.round((nowDay - startDay) / 86_400_000)
  if (start.getFullYear() !== current.getFullYear()) {
    return `${start.getFullYear()} 年 ${start.getMonth() + 1} 月 ${start.getDate()} 日 ${hm} 至今`
  }
  if (dayDiff <= 0) return `${hm} 至今`
  if (dayDiff === 1) return `昨天 ${hm} 至今`
  return `${start.getMonth() + 1} 月 ${start.getDate()} 日 ${hm} 至今`
}

export function usageView(events: readonly LlmUsageEvent[], now: number, emptySince: number): LlmUsageView {
  const row = events[events.length - 1]
  const speed = row ? tokensPerSec(row.completionTokens, row.durationMs) : null
  return {
    window: usageWindowLabel(events[0]?.at ?? emptySince, now),
    requests: events.length,
    promptTokens: events.reduce((sum, event) => sum + event.promptTokens, 0),
    completionTokens: events.reduce((sum, event) => sum + event.completionTokens, 0),
    last: row != null && speed != null ? { tokensPerSec: speed, durationMs: row.durationMs } : null,
  }
}

export function appendUsage(file: string, event: LlmUsageEvent): void {
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, `${JSON.stringify(event)}\n`, 'utf8')
}

export function readUsage(file: string): LlmUsageEvent[] {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as LlmUsageEvent)
}

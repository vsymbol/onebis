/**
 * 操作记录只追加落盘：<内容根>/.onebis/activity/<渠道>/<稿件>.jsonl。
 * 只收值得回看的事件；自动保存的逐次明细留在版本记录里。
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { CONTENT_ROOT } from '../paths.ts'
import type { StoredEvent } from './eventTypes.ts'

type ActivityRow = StoredEvent
export type ActivityPage = { rows: ActivityRow[]; nextBefore: number | null }

const SAFE = /^[\w.-]+$/

function safeSegment(value: string): boolean {
  return SAFE.test(value) && value !== '.' && value !== '..'
}

export function activityFile(channel: string, id: string): string | null {
  if (!safeSegment(channel) || !safeSegment(id)) return null
  return path.join(CONTENT_ROOT, '.onebis', 'activity', channel, `${id}.jsonl`)
}

/** 进度、AI 成稿会话快照、正文栏自动保存和删除不落盘；代理写入和外部文件变更要留痕。 */
function shouldPersist(event: StoredEvent): boolean {
  if (event.type === 'progress' || event.type === 'item.deleted' || event.type === 'ai-draft') return false
  if (event.type === 'item.updated') return event.source !== 'desk'
  return true
}

/** 稿件删除后，它的记录也一起清掉，避免之后复用同一 id 时带出旧账。 */
export function clearActivity(channel: string, id: string): void {
  const file = activityFile(channel, id)
  if (file && existsSync(file)) rmSync(file, { force: true })
}

export function appendActivity(event: StoredEvent): void {
  if (!shouldPersist(event)) return
  const file = activityFile(event.channel, event.id)
  if (!file) return
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    appendFileSync(file, `${JSON.stringify(event)}\n`, 'utf8')
  } catch (err) {
    console.error('写操作记录失败', err)
  }
}

/** 游标是记录序号，从 0 开始；返回按时间倒序，翻页时带回上一页的游标。 */
export function readActivityPage(
  channel: string,
  id: string,
  before?: number,
  limit = 20,
): ActivityPage {
  const file = activityFile(channel, id)
  if (!file || !existsSync(file)) return { rows: [], nextBefore: null }
  const rows: ActivityRow[] = []
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue
    try {
      const raw = JSON.parse(line) as StoredEvent
      if (typeof raw.at !== 'string' || typeof raw.type !== 'string' || typeof raw.activityId !== 'string') continue
      rows.push({ ...raw, channel, id })
    } catch {
      /* 半截写入或坏行不影响其余记录。 */
    }
  }
  const end = before == null ? rows.length : Math.min(Math.max(0, Math.floor(before)), rows.length)
  const start = Math.max(0, end - limit)
  return { rows: rows.slice(start, end).reverse(), nextBefore: start > 0 ? start : null }
}

import { existsSync, watch, type FSWatcher } from 'node:fs'
import path from 'node:path'
import { CONTENT_ROOT } from '../paths.ts'
import { itemDir, readItemMeta } from './itemStore.ts'
import { emitStudioEvent, revisionJustEmitted } from './events.ts'

const IGNORE_DIR = new Set(['node_modules', '.git', 'dist', '.onebis'])

let watcher: FSWatcher | null = null
const timers = new Map<string, ReturnType<typeof setTimeout>>()

function ignored(rel: string): boolean {
  const parts = rel.split(/[\\/]/)
  if (parts.some((part) => IGNORE_DIR.has(part) || part.includes('.prev'))) return true
  const base = parts[parts.length - 1] ?? ''
  return base.endsWith('.tmp') || base.includes('.prev')
}

function itemOf(rel: string): { channel: string; id: string } | null {
  const parts = rel.split(/[\\/]/)
  if (parts.length < 3 || parts[1] !== 'items') return null
  const channel = parts[0] ?? ''
  const id = parts[2] ?? ''
  if (!channel || !id || id.includes('.prev')) return null
  return { channel, id }
}

function flush(channel: string, id: string): void {
  const meta = readItemMeta(channel, id)
  if (!meta) {
    if (!existsSync(itemDir(channel, id))) emitStudioEvent({ type: 'item.deleted', channel, id, source: 'fs' })
    return
  }
  if (revisionJustEmitted(channel, id, meta.revision)) return
  emitStudioEvent({ type: 'item.updated', channel, id, revision: meta.revision, source: 'fs' })
}

export function stopContentWatch(): void {
  const current = watcher
  watcher = null
  current?.removeAllListeners('error')
  try {
    current?.close()
  } catch {
    /* 目录已经不在时，关掉监听不必再打断进程。 */
  }
  for (const timer of timers.values()) clearTimeout(timer)
  timers.clear()
}

export function startContentWatch(): void {
  if (watcher) return
  try {
    watcher = watch(CONTENT_ROOT, { recursive: true }, (_event, filename) => {
    if (!filename) return
    const rel = filename.split(path.sep).join('/')
    if (ignored(rel)) return
    const item = itemOf(rel)
    if (!item) return
    const key = `${item.channel}/${item.id}`
    const pending = timers.get(key)
    if (pending) clearTimeout(pending)
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key)
        try {
          flush(item.channel, item.id)
        } catch {
          /* 监听只报告已经落盘的稿件，半截写入留给下一次。 */
        }
      }, 200),
    )
    })
    watcher.on('error', () => {
      stopContentWatch()
    })
  } catch {
    watcher = null
  }
}


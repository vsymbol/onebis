import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { lock } from 'proper-lockfile'
import { CONTENT_ROOT } from '../paths.ts'

const LOCK_ROOT = path.join(CONTENT_ROOT, '.onebis', 'locks')
const queues = new Map<string, Promise<void>>()
const RETRY_MS = 50
const WAIT_MS = 10_000
const STALE_MS = 5_000

async function acquire(target: string): Promise<() => Promise<void>> {
  const deadline = Date.now() + WAIT_MS
  for (;;) {
    try {
      return await lock(target, {
        realpath: false,
        stale: STALE_MS,
        update: STALE_MS / 2,
        retries: 0,
        onCompromised: (error) => { throw error },
      })
    } catch (error) {
      if ((error as { code?: string }).code !== 'ELOCKED') throw error
      if (Date.now() >= deadline) throw error
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
    }
  }
}

async function runLocked<T>(key: string, fn: () => T | Promise<T>): Promise<T> {
  mkdirSync(LOCK_ROOT, { recursive: true })
  const release = await acquire(path.join(LOCK_ROOT, encodeURIComponent(key)))
  try {
    return await fn()
  } finally {
    await release()
  }
}

/** 操作系统与锁文件共同处理跨进程互斥，进程内队列避免同一进程重复获取同一把锁。 */
export function withFileLock<T>(key: string, fn: () => T | Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve()
  const result = previous.then(() => runLocked(key, fn))
  const tail = result.then(() => undefined, () => undefined)
  queues.set(key, tail)
  void tail.finally(() => {
    if (queues.get(key) === tail) queues.delete(key)
  })
  return result
}

export function isLockBusy(error: unknown): boolean {
  return typeof error === 'object' && error != null && 'code' in error &&
    ((error as { code?: string }).code === 'ELOCKED' || (error as { code?: string }).code === 'ERELEASED')
}

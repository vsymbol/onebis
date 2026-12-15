import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, test } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const probe = path.join(root, 'tests/fixtures/fileConcurrencyProbe.ts')
const cleanups: (() => void)[] = []

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

function tempContentRoot(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'onebis-concurrency-'))
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

type ProbeResult = {
  ok: boolean
  data?: { id?: string; revision?: string }
  error?: { code?: string; revision?: string }
}

function runProbe(contentRoot: string, args: string[]): Promise<ProbeResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', probe, ...args], {
      cwd: root,
      env: {
        ...process.env,
        STUDIO_CONTENT_ROOT: contentRoot,
        STUDIO_CONFIG_DIR: path.join(contentRoot, 'config'),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += String(chunk) })
    child.stderr.on('data', (chunk) => { stderr += String(chunk) })
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`并发探针超时\n${stderr}`))
    }, 30_000)
    child.once('exit', (code) => {
      clearTimeout(timer)
      if (code !== 0) {
        reject(new Error(`并发探针退出 ${code}\n${stdout}\n${stderr}`))
        return
      }
      try {
        resolve(JSON.parse(stdout.trim()) as ProbeResult)
      } catch (error) {
        reject(new Error(`探针输出无法解析：${stdout}\n${stderr}`, { cause: error }))
      }
    })
  })
}

test('两个独立进程以同一修订号保存时只有一个成功', async () => {
  const contentRoot = tempContentRoot()
  const setup = await runProbe(contentRoot, ['setup'])
  expect(setup.ok).toBe(true)
  const id = setup.data!.id!
  const revision = setup.data!.revision!
  const start = String(Date.now() + 500)
  const [first, second] = await Promise.all([
    runProbe(contentRoot, ['save', start, id, revision, '进程 A 的正文']),
    runProbe(contentRoot, ['save', start, id, revision, '进程 B 的正文']),
  ])
  expect([first, second].filter((result) => result.ok)).toHaveLength(1)
  const rejected = [first, second].find((result) => !result.ok)!
  expect(rejected.error?.code).toBe('conflict')
  expect(rejected.error?.revision).not.toBe(revision)

  const content = JSON.parse(readFileSync(path.join(contentRoot, 'x/items', id, 'content.json'), 'utf8')) as { body: string }
  expect(['进程 A 的正文', '进程 B 的正文']).toContain(content.body)
  const meta = JSON.parse(readFileSync(path.join(contentRoot, 'x/items', id, 'item.json'), 'utf8')) as { revision: string }
  expect(meta.revision).not.toBe(revision)
}, 45_000)

test('同一进程的等待者在释放后才能进入临界区', async () => {
  const { withFileLock } = await import('../../src/core/fileLock.ts')
  const key = `reentrant-${Date.now()}`
  const entered: string[] = []
  let releaseFirst: (() => void) | undefined
  const first = withFileLock(key, () => {
    entered.push('first')
    return new Promise<void>((resolve) => { releaseFirst = resolve })
  })
  await expect.poll(() => entered).toEqual(['first'])
  const second = withFileLock(key, () => { entered.push('second') })
  await new Promise((resolve) => setTimeout(resolve, 150))
  expect(entered).toEqual(['first'])
  releaseFirst!()
  await Promise.all([first, second])
  expect(entered).toEqual(['first', 'second'])
})

test('持有锁的进程被终止后，后续保存可以继续', async () => {
  const contentRoot = tempContentRoot()
  const setup = await runProbe(contentRoot, ['setup'])
  const id = setup.data!.id!
  const revision = setup.data!.revision!
  const child = spawn(process.execPath, ['--import', 'tsx', probe, 'hold-lock', `x/${id}`], {
    cwd: root,
    env: { ...process.env, STUDIO_CONTENT_ROOT: contentRoot, STUDIO_CONFIG_DIR: path.join(contentRoot, 'config') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  cleanups.push(() => child.kill('SIGKILL'))
  await new Promise<void>((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error(`锁探针未就绪：${output}`)), 15_000)
    child.stdout.on('data', (chunk) => {
      output += String(chunk)
      if (output.includes('locked')) { clearTimeout(timer); resolve() }
    })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`锁探针提前退出：${code}`)) })
  })
  child.kill('SIGKILL')
  const next = await runProbe(contentRoot, ['save', String(Date.now()), id, revision, '崩溃后保存'])
  expect(next.ok, JSON.stringify(next.error)).toBe(true)
}, 45_000)

test('数字名称被普通文件占用时，创建会跳到下一个编号', async () => {
  const contentRoot = tempContentRoot()
  const items = path.join(contentRoot, 'x/items')
  const { mkdirSync, writeFileSync } = await import('node:fs')
  mkdirSync(path.join(items, '01'), { recursive: true })
  writeFileSync(path.join(items, '02'), 'not a directory')
  const created = await runProbe(contentRoot, ['create', String(Date.now()), '跳过散文件'])
  expect(created.ok, JSON.stringify(created.error)).toBe(true)
  expect(created.data?.id).toBe('03')
})

test('两个独立进程并发创建时分配不同稿件编号', async () => {
  const contentRoot = tempContentRoot()
  const start = String(Date.now() + 500)
  const [first, second] = await Promise.all([
    runProbe(contentRoot, ['create', start, '并发稿 A']),
    runProbe(contentRoot, ['create', start, '并发稿 B']),
  ])
  expect(first.ok, JSON.stringify(first.error)).toBe(true)
  expect(second.ok, JSON.stringify(second.error)).toBe(true)
  const ids = [first.data!.id!, second.data!.id!]
  expect(new Set(ids).size).toBe(2)
  for (const id of ids) {
    expect(JSON.parse(readFileSync(path.join(contentRoot, 'x/items', id, 'content.json'), 'utf8'))).toBeTruthy()
    expect(JSON.parse(readFileSync(path.join(contentRoot, 'x/items', id, 'item.json'), 'utf8'))).toBeTruthy()
  }
}, 45_000)

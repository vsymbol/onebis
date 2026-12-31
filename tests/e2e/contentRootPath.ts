import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PLATFORM_CONTENT } from '../../src/core/platformContent.ts'

// 复制源：调用方已设置 STUDIO_CONTENT_ROOT 就用它，否则用包内 examples/。
// 配置加载后把这个变量改成临时根，同一轮里的测试进程直接用这份临时根。
// 戳记按进程分开，只给本进程的第二次配置加载和收尾清理用。
const studio = path.resolve(import.meta.dirname, '../..')
const examples = path.resolve(studio, 'examples')
// 戳记按本进程分开。上一轮清理若读到同一份全局戳记，会删掉这一轮正在用的副本。
const stamp = path.join(tmpdir(), `onebis-studio-e2e-stamp-${process.pid}`)
const trees = ['skills', 'wechat', 'xiaohongshu', 'x', 'zhihu', 'sspai', 'v2ex', 'juejin', 'appinn', 'jike', 'social-posts', 'douyin', 'platforms', 'brand']

let contentSource = examples

// 示例稿件的修改时间来自工作区文件；重新检出后这些时间会变成检出当天。
// 自测把每篇稿件目录的时间固定成 item.json 里的 updatedAt，其余文件用固定时间，
// 这样列表日期和“今天”页排序不再随检出时间变化，截图基线也才能在 CI 和本机通用。
const EXAMPLE_MTIME = '2026-11-26T10:36:52.000Z'

function itemMtime(dir: string): string | undefined {
  const file = path.join(dir, 'item.json')
  if (!existsSync(file)) return undefined
  try {
    const updatedAt = (JSON.parse(readFileSync(file, 'utf8')) as { updatedAt?: unknown }).updatedAt
    return typeof updatedAt === 'string' && Number.isFinite(Date.parse(updatedAt)) ? updatedAt : undefined
  } catch {
    return undefined
  }
}

function normalizeMtimes(dir: string, inherited: string) {
  const stamp = itemMtime(dir) ?? inherited
  const time = new Date(stamp)
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) normalizeMtimes(full, stamp)
    else if (entry.isFile()) utimesSync(full, time, time)
  }
}

function copyTree(root: string, name: string) {
  const from = path.join(contentSource, name)
  if (!existsSync(from)) return
  const to = path.join(root, name)
  try {
    execFileSync('cp', ['-cR', from, to], { stdio: 'ignore' })
  } catch {
    cpSync(from, to, { recursive: true })
  }
}

function fill(root: string) {
  for (const name of trees) copyTree(root, name)
  // 预览需要稳定的作者身份；只补隔离副本中缺失的 profile，不覆盖复制源里的账号资料。
  for (const line of Object.keys(PLATFORM_CONTENT)) {
    const dir = path.join(root, 'platforms', line)
    const file = path.join(dir, 'profile.json')
    if (existsSync(file)) continue
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, `${JSON.stringify({ name: '预览测试账号', handle: 'onebis', title: '软件工程师', location: '上海', promise: '专注产品与工程实践的作者', avatarFile: '', pyramid: { idea: '', aims: [], layers: [] } }, null, 2)}\n`)
  }
  const articles = path.join(root, 'wechat/items')
  for (const name of readdirSync(articles)) {
    if (name.startsWith('_studio-')) rmSync(path.join(articles, name), { recursive: true, force: true })
  }
  for (const name of trees) {
    const dir = path.join(root, name)
    if (existsSync(dir)) normalizeMtimes(dir, EXAMPLE_MTIME)
  }
}

function tempRootFromEnv(): string | undefined {
  const fromEnv = process.env.STUDIO_CONTENT_ROOT
  if (!fromEnv) return
  const resolved = path.resolve(fromEnv)
  if (!resolved.includes(`${path.sep}onebis-studio-e2e-`) || !existsSync(resolved)) return
  return resolved
}

function readStampFile(file: string): { root: string; source: string } | undefined {
  if (!existsSync(file)) return
  const [root, source] = readFileSync(file, 'utf8').split('\n')
  if (!root || !source || !existsSync(root) || !existsSync(source)) return
  return { root, source }
}

function readStamp(): { root: string; source: string } | undefined {
  const fromEnv = process.env.STUDIO_E2E_STAMP
  if (fromEnv) {
    const saved = readStampFile(fromEnv)
    if (saved) return saved
  }
  return readStampFile(stamp)
}

function createRoot() {
  const fromEnv = process.env.STUDIO_CONTENT_ROOT
  if (fromEnv) {
    const resolved = path.resolve(fromEnv)
    if (!resolved.includes(`${path.sep}onebis-studio-e2e-`)) contentSource = resolved
  }
  const root = mkdtempSync(path.join(tmpdir(), 'onebis-studio-e2e-'))
  fill(root)
  writeFileSync(stamp, `${root}\n${contentSource}\n`)
  return root
}

let cached: string | undefined

// platforms/ 不随示例发布，程序首次读取时自建（见 examples/README.md），所以有就复制、不列为必需。
const REQUIRED_COPY = [
  'skills/wechat-article-demo/SKILL.md',
  'wechat/items',
]

function missingCopy(root: string) {
  return REQUIRED_COPY.filter((rel) => !existsSync(path.join(root, rel)))
}

function assertCopy(root: string) {
  const missing = missingCopy(root)
  if (missing.length === 0) return
  rmSync(root, { recursive: true, force: true })
  rmSync(stamp, { force: true })
  throw new Error(`网页自测内容副本缺这些文件：${missing.join('、')}`)
}

export function e2eContentRoot() {
  if (cached) return cached
  const live = tempRootFromEnv()
  if (live) {
    cached = live
    return cached
  }
  const saved = readStamp()
  if (saved) {
    cached = saved.root
    contentSource = saved.source
    return cached
  }
  cached = createRoot()
  return cached
}

/**
 * 配置会被加载两次。第一次建副本，第二次必须沿用，不能把正在服务的那棵删掉。
 * 戳记指向的目录缺文件时才丢弃，避免沿用上一轮中断后的残根。
 */
export function freshE2eContentRoot() {
  const live = tempRootFromEnv()
  if (live && missingCopy(live).length === 0) {
    cached = live
    return cached
  }
  const previous = readStamp()
  if (previous && missingCopy(previous.root).length === 0) {
    cached = previous.root
    contentSource = previous.source
    return cached
  }
  if (previous) rmSync(previous.root, { recursive: true, force: true })
  rmSync(stamp, { force: true })
  cached = undefined
  contentSource = examples
  const root = createRoot()
  assertCopy(root)
  cached = root
  return root
}

export function e2eContentStamp() {
  return stamp
}

/** 截图要看复制源里的原稿。同一轮里改稿的测试会写进这棵副本，截图前整棵换回。 */
export function resetE2eContent() {
  const root = e2eContentRoot()
  for (const name of trees) rmSync(path.join(root, name), { recursive: true, force: true })
  rmSync(path.join(root, '.agent-home'), { recursive: true, force: true })
  rmSync(path.join(root, '.skills-state.json'), { force: true })
  fill(root)
}

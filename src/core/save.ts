import path from 'node:path'
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, unlinkSync } from 'node:fs'
import { ARTICLES_DIR, WECHAT_WORK, channelItemsDir, PLATFORMS_ROOT } from '../paths.ts'
import { LINE_OUTLETS, type StudioLine } from './ship.ts'
import { writeFileAtomic } from './atomicFile.ts'

function roots(): string[] {
  return [
    WECHAT_WORK,
    PLATFORMS_ROOT,
    ...(Object.keys(LINE_OUTLETS) as StudioLine[]).map((line) => channelItemsDir(line)),
  ].map((dir) => path.resolve(dir))
}

function realParent(abs: string): string {
  let parent = path.dirname(abs)
  const suffix: string[] = []
  for (;;) {
    try {
      return path.join(realpathSync(parent), ...suffix.reverse())
    } catch {
      suffix.push(path.basename(parent))
      parent = path.dirname(parent)
    }
  }
}

export function assertWriteAllowed(abs: string): string {
  const resolved = path.resolve(abs)
  const root = roots().find((candidate) => resolved === candidate || resolved.startsWith(candidate + path.sep))
  if (!root) throw new Error('只能写入当前内容目录')
  const contentRoot = path.resolve(WECHAT_WORK, '..')
  const relative = path.relative(contentRoot, resolved)
  const segments = relative.split(path.sep)
  let current = contentRoot
  for (const segment of segments.slice(0, -1)) {
    current = path.join(current, segment)
    try {
      if (lstatSync(current).isSymbolicLink()) throw new Error('内容目录内部不能使用符号链接')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  const actualParent = realParent(resolved)
  const realContentRoot = realpathSync(contentRoot)
  const outside = path.relative(realContentRoot, actualParent)
  if (outside === '..' || outside.startsWith(`..${path.sep}`) || path.isAbsolute(outside)) {
    throw new Error('不能通过符号链接写到当前内容目录之外')
  }
  if (!resolved.endsWith('.json') && !resolved.endsWith('.md')) {
    throw new Error('只允许写入 JSON 或 Markdown 文件')
  }
  return resolved
}

function isStagedArticleJson(abs: string): boolean {
  const resolved = path.resolve(abs)
  const rel = path.relative(ARTICLES_DIR, resolved).split(path.sep)
  return rel.length === 2 && rel[1] === 'content.json'
}

const ARTICLE_PREV_KEEP = 5

export function articlePrevPath(abs: string, n: number): string {
  return `${path.resolve(abs)}.prev.${n}`
}

export function snapshotArticleJson(abs: string): void {
  const resolved = path.resolve(abs)
  if (!isStagedArticleJson(resolved) || !existsSync(resolved)) return
  const last = articlePrevPath(resolved, ARTICLE_PREV_KEEP)
  if (existsSync(last)) unlinkSync(last)
  for (let n = ARTICLE_PREV_KEEP - 1; n >= 1; n--) {
    const from = articlePrevPath(resolved, n)
    if (existsSync(from)) renameSync(from, articlePrevPath(resolved, n + 1))
  }
  writeFileAtomic(articlePrevPath(resolved, 1), readFileSync(resolved))
}

export function writeAllowedJson(abs: string, data: unknown): void {
  const resolved = assertWriteAllowed(abs)
  if (!resolved.endsWith('.json')) throw new Error('只允许写入 JSON 文件')
  snapshotArticleJson(resolved)
  writeFileAtomic(resolved, `${JSON.stringify(data, null, 2)}\n`)
}

export function writeAllowedText(abs: string, text: string): void {
  const resolved = assertWriteAllowed(abs)
  if (!resolved.endsWith('.md')) throw new Error('只允许写入 Markdown 文件')
  writeFileAtomic(resolved, text.endsWith('\n') ? text : `${text}\n`)
}

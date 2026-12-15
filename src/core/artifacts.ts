import { lstatSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { itemDir } from './itemStore.ts'
import { writeFileAtomic } from './atomicFile.ts'
import { CONTENT_ROOT } from '../paths.ts'

const ARTIFACT_KINDS = ['note', 'review'] as const
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number]
const ARTIFACT_FORMATS = ['md', 'json'] as const
export type ArtifactFormat = (typeof ARTIFACT_FORMATS)[number]
export const ARTIFACT_MAX_BYTES = 256 * 1024

export type ArtifactInfo = {
  name: string
  kind: ArtifactKind
  size: number
  updatedAt: string
}

export type ArtifactFile = ArtifactInfo & {
  format: ArtifactFormat
  content: string
}

const NAME = /^[\w.-]+$/

export function isArtifactKind(value: string): value is ArtifactKind {
  return (ARTIFACT_KINDS as readonly string[]).includes(value)
}

export function isArtifactFormat(value: string): value is ArtifactFormat {
  return (ARTIFACT_FORMATS as readonly string[]).includes(value)
}

function artifactDir(channel: string, id: string, kind: ArtifactKind): string {
  return path.join(itemDir(channel, id), kind === 'note' ? 'notes' : 'review')
}

function assertArtifactName(name: string): string {
  if (!NAME.test(name) || name === '.' || name === '..') throw new Error('文件名无效，请使用字母、数字、点、下划线或连字符')
  return name
}

function resolvedDir(channel: string, id: string, kind: ArtifactKind): string {
  const item = path.resolve(itemDir(channel, id))
  const dir = path.resolve(artifactDir(channel, id, kind))
  const relative = path.relative(item, dir)
  if (relative !== 'notes' && relative !== 'review') throw new Error('附件目录无效')
  const relativeToRoot = path.relative(CONTENT_ROOT, dir)
  let current = CONTENT_ROOT
  for (const segment of relativeToRoot.split(path.sep)) {
    if (!segment || segment === '..') throw new Error('附件目录超出内容根')
    current = path.join(current, segment)
    try {
      if (lstatSync(current).isSymbolicLink()) throw new Error('渠道、稿件和附件目录不能使用符号链接')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  return dir
}

function resolvedFile(channel: string, id: string, kind: ArtifactKind, name: string): string {
  const dir = resolvedDir(channel, id, kind)
  const file = path.resolve(dir, assertArtifactName(name))
  const rel = path.relative(dir, file)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('文件名无效，不能包含目录路径')
  return file
}

export function listArtifacts(channel: string, id: string): ArtifactInfo[] {
  const rows: ArtifactInfo[] = []
  for (const kind of ARTIFACT_KINDS) {
    const dir = resolvedDir(channel, id, kind)
    let names: string[] = []
    try {
      names = readdirSync(dir)
    } catch {
      continue
    }
    for (const name of names) {
      if (!NAME.test(name)) continue
      const file = path.join(dir, name)
      const stat = statSync(file)
      if (!stat.isFile()) continue
      rows.push({ name, kind, size: stat.size, updatedAt: stat.mtime.toISOString() })
    }
  }
  return rows.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
}

export function readArtifact(channel: string, id: string, kind: ArtifactKind, name: string): ArtifactFile | null {
  const file = resolvedFile(channel, id, kind, name)
  try {
    if (lstatSync(file).isSymbolicLink()) throw new Error('附件文件不能使用符号链接')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  let raw: string
  try {
    raw = readFileSync(file, 'utf8')
  } catch {
    return null
  }
  const stat = statSync(file)
  const format: ArtifactFormat = name.endsWith('.json') ? 'json' : 'md'
  return { name, kind, format, size: stat.size, updatedAt: stat.mtime.toISOString(), content: raw }
}

export function writeArtifact(input: {
  channel: string
  id: string
  kind: ArtifactKind
  name: string
  format: ArtifactFormat
  content: string
}): ArtifactFile {
  assertArtifactName(input.name)
  const bytes = Buffer.byteLength(input.content)
  if (bytes > ARTIFACT_MAX_BYTES) throw new Error('附件大小不能超过 256 KB，请缩小后再保存')
  if (input.format === 'json') {
    try {
      JSON.parse(input.content)
    } catch {
      throw new Error('请检查 JSON 格式')
    }
  }
  const file = resolvedFile(input.channel, input.id, input.kind, input.name)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileAtomic(file, input.content)
  const stat = statSync(file)
  return {
    name: input.name,
    kind: input.kind,
    format: input.format,
    size: stat.size,
    updatedAt: stat.mtime.toISOString(),
    content: input.content,
  }
}

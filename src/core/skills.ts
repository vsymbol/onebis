import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, statSync, symlinkSync, unlinkSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { LINE_OUTLETS, type StudioLine } from './ship.ts'
import { CONTENT_ROOT } from '../paths.ts'
import { writeFileAtomic } from './atomicFile.ts'

type SkillIssue = {
  code:
    | 'missing-frontmatter'
    | 'missing-name'
    | 'name-mismatch'
    | 'missing-description'
    | 'missing-version'
    | 'missing-changelog'
    | 'changelog-version-missing'
    | 'broken-link'
  file: string
  message: string
}

type SkillCheckId = 'frontmatter' | 'dirname' | 'links' | 'changelog'

export type SkillCheck = {
  id: SkillCheckId
  ok: boolean
  detail: string
}

export type SkillAgentId = 'cursor' | 'claude-code' | 'agents' | 'raycast'
type SkillAgentStatus = 'linked' | 'available' | 'occupied'

type SkillAgentBinding = {
  id: SkillAgentId
  label: string
  displayPath: string
  status: SkillAgentStatus
}

type SkillChangelogEntry = {
  version: string
  date: string
  notes: string[]
}

export type SkillDoc = {
  name: string
  dir: string
  description: string
  paths: string[]
  version: string
  compatibility: string
  license: string
  body: string
  files: string[]
  templateFiles: string[]
  hasVoiceGuide: boolean
  coveredLines: StudioLine[]
  enabled: boolean
  checks: SkillCheck[]
  agents: SkillAgentBinding[]
  changelog: SkillChangelogEntry[]
  updatedAt: string
  issues: SkillIssue[]
}

export type SkillsOverviewPayload = {
  skills: SkillDoc[]
  totalLines: number
  coveredLines: StudioLine[]
}

export type SkillHint = Pick<SkillDoc, 'name' | 'description' | 'paths' | 'dir'>

type Frontmatter = {
  fields: Record<string, string>
  lists: Record<string, string[]>
  nested: Record<string, Record<string, string>>
  body: string
}

type LoadedSkill = SkillDoc & { absDir: string }

const ALL_STUDIO_LINES = Object.keys(LINE_OUTLETS) as StudioLine[]
const SAFE_SKILL_NAME = /^[a-z0-9][a-z0-9._-]*$/i

const AGENT_TARGETS: readonly {
  id: SkillAgentId
  label: string
  segments: readonly string[]
  displayPrefix: string
}[] = [
  { id: 'cursor', label: 'Cursor', segments: ['.cursor', 'skills'], displayPrefix: '~/.cursor/skills' },
  { id: 'claude-code', label: 'Claude Code', segments: ['.claude', 'skills'], displayPrefix: '~/.claude/skills' },
  { id: 'agents', label: 'Codex · Agents', segments: ['.agents', 'skills'], displayPrefix: '~/.agents/skills' },
  { id: 'raycast', label: 'Raycast', segments: ['.config', 'raycast', 'skills'], displayPrefix: '~/.config/raycast/skills' },
]

export function isSkillAgentId(value: unknown): value is SkillAgentId {
  return typeof value === 'string' && AGENT_TARGETS.some((target) => target.id === value)
}

function defaultAgentHome(): string {
  const override = process.env.ONEBIS_AGENT_HOME?.trim()
  return override ? path.resolve(override) : os.homedir()
}

function skillsStateFile(contentRoot: string): string {
  const override = process.env.ONEBIS_SKILLS_STATE_FILE?.trim()
  return override ? path.resolve(override) : path.join(contentRoot, '.onebis', 'skills-state.json')
}

function readDisabledDirs(contentRoot: string): Set<string> {
  const file = skillsStateFile(contentRoot)
  if (!existsSync(file)) return new Set()
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { disabled?: unknown }
    if (!Array.isArray(parsed.disabled)) return new Set()
    return new Set(parsed.disabled.filter((item): item is string => typeof item === 'string'))
  } catch {
    return new Set()
  }
}

function writeDisabledDirs(contentRoot: string, disabled: Set<string>): void {
  const file = skillsStateFile(contentRoot)
  mkdirSync(path.dirname(file), { recursive: true })
  const sorted = [...disabled].sort((a, b) => a.localeCompare(b))
  writeFileAtomic(file, `${JSON.stringify({ disabled: sorted }, null, 2)}\n`)
}

function unquote(raw: string): string {
  const s = raw.trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1)
  }
  return s
}

function parseFrontmatter(text: string): Frontmatter | null {
  const normalized = text.replace(/\r\n/g, '\n')
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!match) return null
  const fields: Record<string, string> = {}
  const lists: Record<string, string[]> = {}
  const nested: Record<string, Record<string, string>> = {}
  let block: { kind: 'scalar' | 'list' | 'map'; key: string; lines: string[] } | null = null

  const flush = () => {
    if (!block) return
    if (block.kind === 'scalar') fields[block.key] = block.lines.join(' ').trim()
    block = null
  }

  for (const line of (match[1] ?? '').split('\n')) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue
    const indented = line.match(/^ {2,}(.*)$/)
    if (indented && block) {
      const inner = indented[1]!.trim()
      if (block.kind === 'scalar') {
        block.lines.push(inner)
        continue
      }
      if (block.kind === 'list' && inner.startsWith('- ')) {
        ;(lists[block.key] ??= []).push(unquote(inner.slice(2)))
        continue
      }
      if (block.kind === 'map') {
        const kv = inner.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
        if (kv) (nested[block.key] ??= {})[kv[1]!] = unquote(kv[2] ?? '')
        continue
      }
    }
    flush()
    const top = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!top) continue
    const key = top[1]!
    const rest = (top[2] ?? '').trim()
    if (rest === '>' || rest === '>-' || rest === '|' || rest === '|-') {
      block = { kind: 'scalar', key, lines: [] }
    } else if (rest === '') {
      block = { kind: key === 'paths' ? 'list' : 'map', key, lines: [] }
    } else if (rest.startsWith('[') && rest.endsWith(']')) {
      lists[key] = rest
        .slice(1, -1)
        .split(',')
        .map((item) => unquote(item))
        .filter(Boolean)
    } else {
      fields[key] = unquote(rest)
    }
  }
  flush()
  return { fields, lists, nested, body: (match[2] ?? '').trim() }
}

function listFiles(root: string, rel = ''): string[] {
  const abs = rel ? path.join(root, rel) : root
  if (!existsSync(abs)) return []
  const out: string[] = []
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const next = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...listFiles(root, next))
    else if (entry.isFile()) out.push(next)
  }
  return out.sort()
}

function latestMtime(root: string, files: string[]): string {
  let latest = statSync(root).mtimeMs
  for (const rel of files) {
    const ms = statSync(path.join(root, rel)).mtimeMs
    if (ms > latest) latest = ms
  }
  return new Date(latest).toISOString()
}

function parseChangelog(text: string): SkillChangelogEntry[] {
  const entries: SkillChangelogEntry[] = []
  let current: SkillChangelogEntry | null = null
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const heading = line.match(/^##\s+([^\s—-]+)(?:\s+[—-]\s*(\S+))?\s*$/)
    if (heading) {
      current = { version: heading[1]!, date: heading[2] ?? '', notes: [] }
      entries.push(current)
      continue
    }
    if (!current) continue
    const bullet = line.match(/^\s*-\s+(.+)$/)
    if (bullet?.[1]) current.notes.push(bullet[1].trim())
    else if (line.trim() && current.notes.length > 0) {
      current.notes[current.notes.length - 1] += ` ${line.trim()}`
    }
  }
  return entries
}

function relativeLinks(markdown: string): string[] {
  const withoutFences = markdown.replace(/```[\s\S]*?```/g, '')
  const out: string[] = []
  for (const match of withoutFences.matchAll(/\[[^\]]*]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = (match[1] ?? '').split('#')[0]!.trim()
    if (!target || /^(https?:|mailto:|tel:)/i.test(target) || target.startsWith('/')) continue
    out.push(target)
  }
  return out
}

function safeCanonicalPath(target: string): string {
  try {
    return realpathSync(target)
  } catch {
    return path.resolve(target)
  }
}

function inspectAgentTarget(targetPath: string, skillAbsDir: string): SkillAgentStatus {
  let stat: ReturnType<typeof lstatSync>
  try {
    stat = lstatSync(targetPath)
  } catch {
    return 'available'
  }
  if (!stat.isSymbolicLink()) return 'occupied'
  try {
    const rawLink = readlinkSync(targetPath)
    const resolvedLink = path.resolve(path.dirname(targetPath), rawLink)
    if (safeCanonicalPath(resolvedLink) === safeCanonicalPath(skillAbsDir)) {
      return 'linked'
    }
  } catch {
    return 'occupied'
  }
  return 'occupied'
}

function inspectAgentBindings(skillName: string, skillAbsDir: string, agentHome: string): SkillAgentBinding[] {
  if (!SAFE_SKILL_NAME.test(skillName)) {
    return AGENT_TARGETS.map((target) => ({
      id: target.id,
      label: target.label,
      displayPath: `${target.displayPrefix}/${skillName}`,
      status: 'occupied',
    }))
  }
  return AGENT_TARGETS.map((target) => {
    const absTarget = path.join(agentHome, ...target.segments, skillName)
    return {
      id: target.id,
      label: target.label,
      displayPath: `${target.displayPrefix}/${skillName}`,
      status: inspectAgentTarget(absTarget, skillAbsDir),
    }
  })
}

function computeCoveredLines(paths: string[]): StudioLine[] {
  if (paths.length === 0) return [...ALL_STUDIO_LINES]
  return ALL_STUDIO_LINES.filter((line) => {
    const sample = `${line}/items/piece`
    return paths.some((pattern) => path.matchesGlob(sample, pattern))
  })
}

function loadSkillDir(absDir: string, relDir: string, dirName: string, enabled: boolean, agentHome: string): LoadedSkill | null {
  const skillFile = path.join(absDir, 'SKILL.md')
  if (!existsSync(skillFile)) return null
  const files = listFiles(absDir)
  const raw = readFileSync(skillFile, 'utf8')
  const parsed = parseFrontmatter(raw)
  const issues: SkillIssue[] = []

  if (!parsed) {
    issues.push({ code: 'missing-frontmatter', file: 'SKILL.md', message: 'SKILL.md 缺少 YAML 文件头，请补全名称、说明和版本信息' })
  }
  const name = parsed?.fields.name ?? dirName
  if (!parsed?.fields.name) {
    issues.push({ code: 'missing-name', file: 'SKILL.md', message: 'YAML 文件头缺少 name 字段' })
  } else if (parsed.fields.name !== dirName) {
    issues.push({
      code: 'name-mismatch',
      file: 'SKILL.md',
      message: `name 字段值“${parsed.fields.name}”与目录名“${dirName}”不一致`,
    })
  }
  const description = parsed?.fields.description ?? ''
  if (!description) {
    issues.push({ code: 'missing-description', file: 'SKILL.md', message: 'YAML 文件头缺少 description 字段' })
  }

  const version = parsed?.nested.metadata?.version ?? ''
  if (!version) {
    issues.push({ code: 'missing-version', file: 'SKILL.md', message: '请填写 metadata.version 版本号' })
  }

  const changelogFile = path.join(absDir, 'CHANGELOG.md')
  const changelog = existsSync(changelogFile) ? parseChangelog(readFileSync(changelogFile, 'utf8')) : []
  if (!existsSync(changelogFile)) {
    issues.push({ code: 'missing-changelog', file: 'CHANGELOG.md', message: '缺少 CHANGELOG.md' })
  } else if (version && !changelog.some((entry) => entry.version === version)) {
    issues.push({
      code: 'changelog-version-missing',
      file: 'CHANGELOG.md',
      message: `CHANGELOG.md 中缺少版本 ${version} 的变更记录`,
    })
  }

  const body = parsed?.body ?? raw.trim()
  const links = relativeLinks(body)
  let inSkillLinksCount = 0
  let brokenLinkDetail = ''
  for (const target of links) {
    const resolved = path.resolve(absDir, target)
    const rel = path.relative(absDir, resolved)
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue
    inSkillLinksCount += 1
    if (!existsSync(resolved)) {
      const message = `链接指向的文件不存在，请检查路径：${target}`
      if (!brokenLinkDetail) brokenLinkDetail = message
      issues.push({ code: 'broken-link', file: 'SKILL.md', message })
    }
  }

  const frontmatterOk = Boolean(parsed && parsed.fields.name && description && version)
  const dirnameOk = Boolean(parsed?.fields.name && parsed.fields.name === dirName)
  const linksOk = !brokenLinkDetail
  const changelogEntry = version ? changelog.find((entry) => entry.version === version) : undefined
  const changelogOk = Boolean(existsSync(changelogFile) && version && changelogEntry)

  const checks: SkillCheck[] = [
    {
      id: 'frontmatter',
      ok: frontmatterOk,
      detail: frontmatterOk
        ? `name · description · v${version}`
        : issues.find(
            (i) =>
              i.code === 'missing-frontmatter' ||
              i.code === 'missing-name' ||
              i.code === 'missing-description' ||
              i.code === 'missing-version',
          )?.message ?? '',
    },
    {
      id: 'dirname',
      ok: dirnameOk,
      detail: dirnameOk ? `${name} = skills/${dirName}` : `${name} ≠ skills/${dirName}`,
    },
    {
      id: 'links',
      ok: linksOk,
      detail: linksOk ? `${inSkillLinksCount}` : brokenLinkDetail,
    },
    {
      id: 'changelog',
      ok: changelogOk,
      detail: changelogOk
        ? `## ${changelogEntry!.version}${changelogEntry!.date ? ` — ${changelogEntry!.date}` : ''}`
        : issues.find((i) => i.code === 'missing-changelog' || i.code === 'changelog-version-missing')?.message ?? '',
    },
  ]

  const paths = parsed?.lists.paths ?? []
  const templateFiles = files.filter((f) => f.startsWith('assets/'))
  const hasVoiceGuide = files.includes('references/guide.md')

  return {
    absDir,
    name,
    dir: relDir,
    description,
    paths,
    version,
    compatibility: parsed?.fields.compatibility ?? '',
    license: parsed?.fields.license ?? '',
    body,
    files,
    templateFiles,
    hasVoiceGuide,
    coveredLines: computeCoveredLines(paths),
    enabled,
    checks,
    agents: inspectAgentBindings(name, absDir, agentHome),
    changelog,
    updatedAt: latestMtime(absDir, files),
    issues,
  }
}

function loadSkills(contentRoot = CONTENT_ROOT, agentHome = defaultAgentHome()): LoadedSkill[] {
  const root = path.join(contentRoot, 'skills')
  if (!existsSync(root)) return []
  const disabled = readDisabledDirs(contentRoot)
  const out: LoadedSkill[] = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const relDir = `skills/${entry.name}`
    const skill = loadSkillDir(path.join(root, entry.name), relDir, entry.name, !disabled.has(relDir), agentHome)
    if (skill) out.push(skill)
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

function publicDoc({ absDir: _absDir, ...doc }: LoadedSkill): SkillDoc {
  return doc
}

export function loadContentSkills(contentRoot = CONTENT_ROOT, agentHome = defaultAgentHome()): SkillDoc[] {
  return loadSkills(contentRoot, agentHome).map(publicDoc)
}

function covers(skill: Pick<SkillDoc, 'paths'>, relFromContentRoot: string): boolean {
  if (skill.paths.length === 0) return true
  const normalized = relFromContentRoot.split(path.sep).join('/')
  return skill.paths.some((pattern) => path.matchesGlob(normalized, pattern))
}

export function skillsCovering(relFromContentRoot: string, contentRoot = CONTENT_ROOT): LoadedSkill[] {
  return loadSkills(contentRoot).filter((skill) => skill.enabled && skill.issues.length === 0 && covers(skill, relFromContentRoot))
}

export function skillsOverview(contentRoot = CONTENT_ROOT, agentHome = defaultAgentHome()): SkillsOverviewPayload {
  const skills = loadContentSkills(contentRoot, agentHome)
  const coveredSet = new Set<StudioLine>()
  for (const skill of skills) {
    if (!skill.enabled || skill.issues.length > 0) continue
    for (const line of skill.coveredLines) coveredSet.add(line)
  }
  return {
    skills,
    totalLines: ALL_STUDIO_LINES.length,
    coveredLines: ALL_STUDIO_LINES.filter((line) => coveredSet.has(line)),
  }
}

export function setSkillEnabled(
  dir: string,
  enabled: boolean,
  contentRoot = CONTENT_ROOT,
  agentHome = defaultAgentHome(),
): { ok: true; overview: SkillsOverviewPayload } | { ok: false; code: 'not_found' | 'broken' } {
  const all = loadSkills(contentRoot, agentHome)
  const target = all.find((skill) => skill.dir === dir)
  if (!target) return { ok: false, code: 'not_found' }
  if (enabled && target.issues.length > 0) return { ok: false, code: 'broken' }
  const disabled = readDisabledDirs(contentRoot)
  if (enabled) disabled.delete(target.dir)
  else disabled.add(target.dir)
  writeDisabledDirs(contentRoot, disabled)
  return { ok: true, overview: skillsOverview(contentRoot, agentHome) }
}

export function setSkillAgentLink(
  dir: string,
  agent: SkillAgentId,
  linked: boolean,
  contentRoot = CONTENT_ROOT,
  agentHome = defaultAgentHome(),
): { ok: true; overview: SkillsOverviewPayload } | { ok: false; code: 'not_found' | 'broken' | 'occupied' } {
  const all = loadSkills(contentRoot, agentHome)
  const skill = all.find((item) => item.dir === dir)
  if (!skill || !SAFE_SKILL_NAME.test(skill.name)) return { ok: false, code: 'not_found' }
  const targetMeta = AGENT_TARGETS.find((item) => item.id === agent)
  if (!targetMeta) return { ok: false, code: 'not_found' }

  const targetPath = path.join(agentHome, ...targetMeta.segments, skill.name)
  const current = inspectAgentTarget(targetPath, skill.absDir)

  if (linked) {
    if (skill.issues.length > 0) return { ok: false, code: 'broken' }
    if (current === 'occupied') return { ok: false, code: 'occupied' }
    if (current === 'available') {
      mkdirSync(path.dirname(targetPath), { recursive: true })
      symlinkSync(skill.absDir, targetPath, process.platform === 'win32' ? 'junction' : 'dir')
    }
  } else {
    if (current === 'occupied') return { ok: false, code: 'occupied' }
    if (current === 'linked') {
      unlinkSync(targetPath)
    }
  }
  return { ok: true, overview: skillsOverview(contentRoot, agentHome) }
}

function skillHint(skill: SkillDoc): SkillHint {
  return { name: skill.name, description: skill.description, paths: skill.paths, dir: skill.dir }
}

export function skillsHintFor(relFromContentRoot: string, contentRoot = CONTENT_ROOT): SkillHint[] {
  return skillsCovering(relFromContentRoot, contentRoot).map(skillHint)
}

export function skillsForStandard(line: StudioLine, contentRoot = CONTENT_ROOT): SkillHint[] {
  const sample = `${line}/items/piece`
  return loadContentSkills(contentRoot)
    .filter((skill) => skill.enabled && skill.issues.length === 0 && skill.paths.some((pattern) => path.matchesGlob(sample, pattern)))
    .map(skillHint)
}

export function listSkillHints(contentRoot = CONTENT_ROOT): SkillHint[] {
  return loadContentSkills(contentRoot)
    .filter((skill) => skill.enabled && skill.issues.length === 0)
    .map(skillHint)
}

const LINKED_DOC_MAX_BYTES = 64 * 1024
const SKILL_PREVIEW_MAX_BYTES = 128 * 1024

function inSkillLinkedFiles(absDir: string, body: string): { path: string; text: string }[] {
  const seen = new Set<string>()
  const out: { path: string; text: string }[] = []
  for (const target of relativeLinks(body)) {
    const resolved = path.resolve(absDir, target)
    const rel = path.relative(absDir, resolved).split(path.sep).join('/')
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || seen.has(rel)) continue
    if (!/\.(md|txt)$/i.test(rel)) continue
    if (!existsSync(resolved)) continue
    const stat = statSync(resolved)
    if (!stat.isFile()) continue
    seen.add(rel)
    out.push({
      path: rel,
      text:
        stat.size > LINKED_DOC_MAX_BYTES
          ? `（文件超过 64KB，已省略全文：${rel}）`
          : readFileSync(resolved, 'utf8'),
    })
  }
  return out
}

export function readSkillDocument(
  name: string,
  dir?: string,
  contentRoot = CONTENT_ROOT,
): { ok: true; data: SkillHint & { version: string; body: string; files: { path: string; text: string }[] } } | { ok: false; error: string } {
  const all = loadSkills(contentRoot)
  const hit = all.find((skill) => skill.name === name && (!dir || skill.dir === dir))
  if (!hit) return { ok: false, error: `找不到技能：${name}` }
  if (!hit.enabled) return { ok: false, error: `技能已停用：${name}` }
  if (hit.issues.length > 0) return { ok: false, error: `技能未通过结构核验：${name}` }
  return {
    ok: true,
    data: {
      ...skillHint(hit),
      version: hit.version,
      body: hit.body,
      files: inSkillLinkedFiles(hit.absDir, hit.body),
    },
  }
}

export function readSkillFile(
  dir: string,
  relPath: string,
  contentRoot = CONTENT_ROOT,
): { ok: true; path: string; text: string; truncated: boolean } | { ok: false } {
  const all = loadSkills(contentRoot)
  const skill = all.find((item) => item.dir === dir)
  if (!skill || !relPath) return { ok: false }
  const resolved = path.resolve(skill.absDir, relPath)
  const normalizedRel = path.relative(skill.absDir, resolved).split(path.sep).join('/')
  if (!normalizedRel || normalizedRel.startsWith('..') || path.isAbsolute(normalizedRel)) {
    return { ok: false }
  }
  if (!skill.files.includes(normalizedRel) || !existsSync(resolved)) return { ok: false }
  const stat = statSync(resolved)
  if (!stat.isFile()) return { ok: false }
  if (stat.size > SKILL_PREVIEW_MAX_BYTES) {
    return { ok: true, path: normalizedRel, text: '', truncated: true }
  }
  return { ok: true, path: normalizedRel, text: readFileSync(resolved, 'utf8'), truncated: false }
}

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { List, Nodes } from 'mdast'
import { toString } from 'mdast-util-to-string'
import { markdownSectionText, parseMarkdown } from '../core/markdownDoc.ts'
import { skillsCovering } from '../core/skills.ts'
import { platformProfileFile, ARTICLES_DIR, CONTENT_ROOT } from '../paths.ts'

export type SourceMaterial = { title: string; text: string; use?: string }

// 单次栏位请求的材料预算（字符）。材料只取定向摘录，不注入全文：
// 正文衔接靠 before/after 邻句，事实靠当前栏位与素材条目，全文注入会让
// 当前栏位在上下文里被稀释（attention dilution）。
const QUESTIONS_BUDGET = 320
const OUTLINE_STRUCT_BUDGET = 160
const OUTLINE_SECTIONS_BUDGET = 400
const EVIDENCE_ENTRY_BUDGET = 240
const EVIDENCE_BUDGET = 720

const SOURCES: { file: string; title: string; use: string }[] = [
  {
    file: 'notes/brief.md',
    title: '命题',
    use: '本稿的中心问题与读者问题。这一栏服务于同一条主线。',
  },
  {
    file: 'notes/evidence.md',
    title: '素材',
    use: '可核对的证据摘录。事实只从这里取。',
  },
  {
    file: 'notes/outline.md',
    title: '大纲',
    use: '各节回答的问题与拟用证据。这一栏沿用这个结构。',
  },
]

function cap(text: string, budget: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length <= budget ? clean : `${clean.slice(0, budget)}…`
}

function briefDigest(raw: string): string {
  const question = cap(markdownSectionText(raw, '中心问题'), 160)
  const readers = cap(markdownSectionText(raw, '读者问题'), QUESTIONS_BUDGET)
  const rows: string[] = []
  if (question) rows.push(`中心问题：${question}`)
  if (readers) rows.push(`读者问题：${readers}`)
  return rows.join('\n')
}

function outlineSections(raw: string): string[] {
  const sections: string[] = []
  let title = ''
  const walk = (node: Nodes) => {
    if (node.type === 'heading' && node.depth === 3) {
      title = toString(node).trim()
    } else if (node.type === 'listItem') {
      const paragraph = node.children.find((child) => child.type === 'paragraph')
      const text = paragraph ? toString(paragraph).trim() : ''
      const evidence = /^拟用证据：\s*(.+)$/.exec(text)
      if (evidence && title) {
        sections.push(`${title}｜证据 ${evidence[1].trim()}`)
        title = ''
      }
    }
    if ('children' in node) for (const child of node.children) walk(child)
  }
  walk(parseMarkdown(raw))
  if (title) sections.push(title)
  return sections
}

function outlineDigest(raw: string): string {
  const struct = cap(markdownSectionText(raw, '选用的结构'), OUTLINE_STRUCT_BUDGET)
  const sections = outlineSections(raw)
  const rows: string[] = []
  if (struct) rows.push(`结构：${struct}`)
  if (sections.length) {
    let used = 0
    const kept: string[] = []
    for (const row of sections) {
      if (used + row.length > OUTLINE_SECTIONS_BUDGET) break
      kept.push(row)
      used += row.length
    }
    rows.push(`各节：${kept.join('；')}`)
  }
  return rows.join('\n')
}

function excerptPoints(list: List, points: string[]): void {
  for (const item of list.children) {
    const paragraph = item.children.find((child) => child.type === 'paragraph')
    const text = paragraph ? toString(paragraph).trim() : ''
    const matched = /^(?:摘录要点|摘录内容)：\s*(.*)$/.exec(text)
    if (!matched) continue
    const inline = matched[1].trim()
    if (inline) {
      points.push(inline)
      continue
    }
    for (const child of item.children) {
      if (child.type !== 'list') continue
      for (const sub of child.children) {
        const subText = toString(sub).trim()
        if (subText) points.push(subText)
      }
    }
  }
}

function fallbackLines(slice: string): string[] {
  return slice
    .split('\n')
    .map((line) => line.trim().replace(/^- /, ''))
    .filter(Boolean)
}

function evidenceDigest(raw: string): string {
  const entries: string[] = []
  let title = ''
  let points: string[] = []
  let sectionStart = 0
  const flush = (end: number) => {
    if (!title) return
    const content = points.length ? points : fallbackLines(raw.slice(sectionStart, end))
    if (content.length) entries.push(`${title}：${content.join('；')}`)
    title = ''
  }
  for (const node of parseMarkdown(raw).children) {
    if (node.type === 'heading' && node.depth === 2) {
      const start = typeof node.position?.start.offset === 'number' ? node.position.start.offset : raw.length
      flush(start)
      const head = /^(E-\d+)(?:[\s：:]+(.+))?$/.exec(toString(node).trim())
      if (!head) break
      title = head[2] ? `${head[1]} ${head[2].trim()}` : head[1]
      points = []
      sectionStart = typeof node.position?.end.offset === 'number' ? node.position.end.offset : start
      continue
    }
    if (title && node.type === 'list') excerptPoints(node, points)
  }
  flush(raw.length)
  const kept: string[] = []
  let used = 0
  for (const entry of entries) {
    const row = cap(entry, EVIDENCE_ENTRY_BUDGET)
    if (kept.length && used + row.length > EVIDENCE_BUDGET) break
    kept.push(row)
    used += row.length
  }
  return kept.join('\n')
}

function digestFor(file: string, raw: string): string {
  if (file.endsWith('brief.md')) return briefDigest(raw)
  if (file.endsWith('outline.md')) return outlineDigest(raw)
  return evidenceDigest(raw)
}

/** 写稿提示词模板。读者和本刊声音在每次请求时填入，本机模型进程不读这两处。 */
export const WRITER_PROMPT_FILE = fileURLToPath(new URL('./writer.md', import.meta.url))

/** 相对内容根的稿件路径。没有文章编号时用公众号稿件目录。 */
export function manuscriptRel(articleId = ''): string {
  const abs = articleId && /^[\w.-]+$/.test(articleId) ? path.join(ARTICLES_DIR, articleId) : ARTICLES_DIR
  return path.relative(CONTENT_ROOT, abs).split(path.sep).join('/')
}

function journalVoice(rel: string): string {
  for (const skill of skillsCovering(rel)) {
    const guide = path.join(skill.absDir, 'references', 'guide.md')
    if (!existsSync(guide)) continue
    const voice = markdownSectionText(readFileSync(guide, 'utf8'), '本刊声音').trim()
    if (voice) return voice
  }
  throw new Error('没有技能为这篇稿提供「本刊声音」，请把技能放进内容根的 skills 目录，并用 paths 覆盖这篇稿')
}

/** 写手系统提示词里的读者取自账号，本刊声音取自覆盖这篇稿的技能。 */
export function writerPrompt(template: string, rel = manuscriptRel()): string {
  let promise = ''
  const accountFile = platformProfileFile('wechat')
  if (existsSync(accountFile)) {
    try {
      const account = JSON.parse(readFileSync(accountFile, 'utf8')) as { promise?: string }
      promise = (account.promise ?? '').trim()
    } catch {
      promise = ''
    }
  }
  return template.replace('{{读者}}', promise).replace('{{本刊声音}}', journalVoice(rel))
}

export function collectMaterials(articleId: string): SourceMaterial[] {
  if (!/^[\w.-]+$/.test(articleId)) return []
  const root = path.join(ARTICLES_DIR, articleId)
  const rows: SourceMaterial[] = []
  for (const item of SOURCES) {
    const abs = path.join(root, item.file)
    if (!existsSync(abs)) continue
    const text = digestFor(item.file, readFileSync(abs, 'utf8'))
    if (text) rows.push({ title: item.title, text, use: item.use })
  }
  return rows
}

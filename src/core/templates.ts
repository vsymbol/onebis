import { existsSync, readFileSync } from 'node:fs'
import { TEMPLATE_FILES } from '../paths.ts'
import type { StudioLine } from './ship.ts'

type TemplateBeat = { label: string; text: string }
type TemplateCase = { name: string; what: string; why: string; source: string }
export type Template = {
  id: string
  name: string
  when: string
  beats: TemplateBeat[]
  apply: string
  avoid: string[]
  cases: TemplateCase[]
}

function asRecord(value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== 'object' || value == null || Array.isArray(value)) throw new Error(`${where} 须是对象`)
  return value as Record<string, unknown>
}

function text(value: unknown, where: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${where} 须是非空字符串`)
  return value
}

function list<T>(
  value: unknown,
  where: string,
  read: (row: unknown, at: string) => T,
  allowEmpty = false,
): T[] {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) {
    throw new Error(`${where} 须是${allowEmpty ? '' : '非空'}数组`)
  }
  return value.map((row, i) => read(row, `${where}[${i}]`))
}

export function parseTemplates(raw: string, sourcePath: string): Template[] {
  const rows = JSON.parse(raw) as unknown
  const templates = list(rows, sourcePath, (row, where): Template => {
    const t = asRecord(row, where)
    return {
      id: text(t.id, `${where}.id`),
      name: text(t.name, `${where}.name`),
      when: text(t.when, `${where}.when`),
      beats: list(t.beats, `${where}.beats`, (beat, at) => {
        const b = asRecord(beat, at)
        return { label: text(b.label, `${at}.label`), text: text(b.text, `${at}.text`) }
      }),
      apply: text(t.apply, `${where}.apply`),
      avoid: list(t.avoid, `${where}.avoid`, (item, at) => text(item, at)),
      cases: list(t.cases, `${where}.cases`, (item, at) => {
        const c = asRecord(item, at)
        const source = text(c.source, `${at}.source`)
        if (!/^https?:\/\//.test(source)) throw new Error(`${at}.source 须是链接`)
        return { name: text(c.name, `${at}.name`), what: text(c.what, `${at}.what`), why: text(c.why, `${at}.why`), source }
      }, true),
    }
  })
  const ids = new Set<string>()
  for (const t of templates) {
    if (ids.has(t.id)) throw new Error(`${sourcePath} 模板 id 重复：${t.id}`)
    ids.add(t.id)
  }
  return templates
}

export function loadTemplates(line: StudioLine): Template[] {
  const file = TEMPLATE_FILES[line]
  if (!existsSync(file)) return []
  return parseTemplates(readFileSync(file, 'utf8'), file)
}

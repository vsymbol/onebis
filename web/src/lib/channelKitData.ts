import { markdownH2Sections } from '../../../src/core/markdownDoc.ts'
import type { KitIdentity, PlatformKitDocument } from '../../../src/core/platformKit.ts'
import type { PyramidLayer } from '../../../src/core/pyramid.ts'
import type { Template } from '../../../src/core/templates.ts'
import { CHANNEL_KIT_MODULE_ORDER, type ChannelKitModuleKind } from './channelKit.ts'

function sectionTitles(name: string, text: string): string[] {
  const heads = markdownH2Sections(text).map((row) => row.title.trim()).filter(Boolean)
  if (heads.length > 0) return heads
  const bare = name.replace(/\.md$/i, '').trim()
  return bare ? [bare] : []
}

function standardCount(files: readonly { name: string; text: string }[]): number | null {
  const titles = files.flatMap((file) => sectionTitles(file.name, file.text))
  return titles.length > 0 ? titles.length : null
}

type PositioningExhibit = {
  kind: 'positioning'
  base: KitIdentity | null
  idea?: string
  aims: string[]
  layers: PyramidLayer[]
  text: string
}

type TemplateExhibitRow = Template

export type KitExhibit =
  | PositioningExhibit
  | { kind: 'templates'; rows: TemplateExhibitRow[] }
  | { kind: 'standards'; text: string; skills: { name: string; dir: string }[] }

export function platformKitSections(
  doc: PlatformKitDocument,
): { kind: ChannelKitModuleKind; count: number | null; exhibit: KitExhibit }[] {
  return CHANNEL_KIT_MODULE_ORDER.map((kind) => {
    if (kind === 'positioning') {
      return { kind, count: null, exhibit: { kind: 'positioning', ...doc.positioning } }
    }
    if (kind === 'templates') {
      const rows: TemplateExhibitRow[] = doc.templates
      return { kind, count: rows.length > 0 ? rows.length : null, exhibit: { kind: 'templates', rows } }
    }
    return {
      kind,
      count: standardCount(doc.standards),
      exhibit: { kind: 'standards', text: standardsText(doc.standards) ?? '', skills: doc.standardSkills },
    }
  })
}

function standardsText(files: readonly { text: string }[] | null | undefined): string | null {
  const text = (files ?? [])
    .map((file) => file.text.trim())
    .filter(Boolean)
    .join('\n\n')
  return text || null
}

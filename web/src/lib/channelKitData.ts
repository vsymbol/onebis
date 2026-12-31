import type { PlatformKitDocument } from '../../../src/core/platformKit.ts'
import type { Template } from '../../../src/core/templates.ts'
import { CHANNEL_KIT_MODULE_ORDER, type ChannelKitModuleKind } from './channelKit.ts'

export type KitExhibit =
  | { kind: 'positioning'; text: string }
  | { kind: 'templates'; rows: Template[] }
  | { kind: 'rules'; text: string }

export function platformKitSections(
  doc: PlatformKitDocument,
): { kind: ChannelKitModuleKind; count: number | null; exhibit: KitExhibit }[] {
  return CHANNEL_KIT_MODULE_ORDER.map((kind) => {
    if (kind === 'positioning') {
      return { kind, count: null, exhibit: { kind: 'positioning', text: doc.positioning.text } }
    }
    if (kind === 'templates') {
      const rows = doc.templates
      return { kind, count: rows.length > 0 ? rows.length : null, exhibit: { kind: 'templates', rows } }
    }
    return { kind, count: null, exhibit: { kind: 'rules', text: doc.rules.text } }
  })
}

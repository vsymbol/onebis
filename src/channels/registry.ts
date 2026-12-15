import { OUTBOX_LINES } from '../core/outbox.ts'
import type { ChannelAdapter } from './types.ts'
import { wechatAdapter } from './wechat.ts'
import { outboxAdapter } from './outbox.ts'
import { filmAdapter } from './film.ts'
import { VIDEO_LINES } from '../core/kindBase.ts'
import { withShipSpec } from './view.ts'
import type { ItemDetail } from './types.ts'

const adapters = new Map<string, ChannelAdapter>()

function register(adapter: ChannelAdapter): void {
  const contentTypes = adapter.contentTypes.map((spec) => ({
    ...spec,
    fieldSpecs: withShipSpec(spec.fieldSpecs, adapter.outlets),
  }))
  const fieldSpecs = withShipSpec(adapter.fieldSpecs, adapter.outlets)
  const detail = <T extends ItemDetail>(item: T): T => ({ ...item, fieldSpecs: [...fieldSpecs] })
  adapters.set(adapter.id, {
    ...adapter,
    fieldSpecs,
    contentTypes,
    get: (id) => {
      const item = adapter.get(id)
      return item ? detail(item) : null
    },
    create: (title, fields, contentType) => detail(adapter.create(title, fields, contentType)),
    save: (id, patch, expectedRevision) => detail(adapter.save(id, patch, expectedRevision)),
    setStage: (id, stage) => detail(adapter.setStage(id, stage)),
  })
}

let ready = false

function ensure(): void {
  if (ready) return
  ready = true
  register(wechatAdapter())
  for (const line of OUTBOX_LINES) register(outboxAdapter(line))
  for (const line of VIDEO_LINES) register(filmAdapter(line))
}

export function getAdapter(channel: string): ChannelAdapter | undefined {
  ensure()
  return adapters.get(channel)
}

export function listAdapters(): ChannelAdapter[] {
  ensure()
  return [...adapters.values()].sort((a, b) => a.id.localeCompare(b.id))
}

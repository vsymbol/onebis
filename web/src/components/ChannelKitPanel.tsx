import { DESK_MARK } from './deskMarks.tsx'
import type { ChannelKitModuleKind, ChannelKitSpec } from '../lib/channelKit.ts'
import type { KitExhibit } from '../lib/channelKitData.ts'
import { useCopy } from '../lib/locale.tsx'

export type KitCard =
  | { kind: ChannelKitModuleKind; status: 'loading' }
  | { kind: ChannelKitModuleKind; status: 'error'; onRetry: () => void }
  | { kind: ChannelKitModuleKind; status: 'ready'; count: number | null; exhibit: KitExhibit }

const WRITE: ChannelKitModuleKind[] = ['positioning', 'templates']
const LOOK: ChannelKitModuleKind[] = ['standards']

export function ChannelKitPanel({
  spec,
  label,
  cards,
  activeKind,
  onBack,
  onSelect,
}: {
  spec: ChannelKitSpec
  label: string
  cards: KitCard[]
  activeKind: ChannelKitModuleKind | null
  onBack: () => void
  onSelect: (kind: ChannelKitModuleKind) => void
}) {
  const copy = useCopy()

  function countLabel(card: KitCard): string | null {
    if (card.status !== 'ready' || card.count == null || card.kind === 'positioning') return null
    if (card.kind === 'templates') return copy.channelKit.countTemplates(card.count)
    if (card.kind === 'standards') return copy.channelKit.countStandards(card.count)
    return null
  }

  const groups = [
    { id: 'write', title: copy.channelKit.write, kinds: WRITE },
    { id: 'look', title: copy.channelKit.look, kinds: LOOK },
  ]

  return (
    <div className="channel-kit-scroll scroll-fade-y" role="region" aria-label={copy.channelKit.panelLabel(label)}>
      <button type="button" className="channel-kit-back" onClick={onBack}>
        <DESK_MARK.chevronLeft className="size-3.5" aria-hidden />
        {copy.channelKit.back}
      </button>
      <p className="channel-kit-title">{copy.channelKit.name}</p>
      <nav className="channel-kit-index" aria-label={copy.channelKit.index}>
        {groups.map((group) => {
          const rows = cards.filter((card) => group.kinds.includes(card.kind))
          if (rows.length === 0) return null
          return (
            <section key={group.id}>
              <h2 className="channel-kit-group">{group.title}</h2>
              <ul className="channel-kit-items">
                {rows.map((card) => {
                  const meta = spec.modules.find((row) => row.kind === card.kind)
                  if (!meta) return null
                  const count = countLabel(card)
                  const current = card.kind === activeKind
                  return (
                    <li key={card.kind}>
                      <button
                        type="button"
                        className="channel-kit-item"
                        aria-current={current ? 'page' : undefined}
                        onClick={() => onSelect(card.kind)}
                      >
                        <span className="channel-kit-name">{meta.label}</span>
                        {count ? <span className="channel-kit-count">{count}</span> : null}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </nav>
    </div>
  )
}

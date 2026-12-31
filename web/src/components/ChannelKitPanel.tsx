import { DESK_MARK } from './deskMarks.tsx'
import type { ChannelKitModuleKind, ChannelKitSpec } from '../lib/channelKit.ts'
import type { KitExhibit } from '../lib/channelKitData.ts'
import { useCopy } from '../lib/locale.tsx'

export type KitCard =
  | { kind: ChannelKitModuleKind; status: 'loading' }
  | { kind: ChannelKitModuleKind; status: 'error'; onRetry: () => void }
  | { kind: ChannelKitModuleKind; status: 'ready'; count: number | null; exhibit: KitExhibit }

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

  return (
    <div className="channel-kit-scroll scroll-fade-y" role="region" aria-label={copy.channelKit.panelLabel(label)}>
      <header className="channel-kit-head">
        <button type="button" className="channel-kit-back" onClick={onBack}>
          <DESK_MARK.chevronLeft className="size-3.5" aria-hidden />
          {copy.channelKit.back}
        </button>
        <p className="channel-kit-eyebrow">{label}</p>
        <p className="channel-kit-title">{copy.channelKit.name}</p>
      </header>
      <nav className="channel-kit-index" aria-label={copy.channelKit.index}>
        <ul className="channel-kit-items">
          {cards.map((card, index) => {
            const meta = spec.modules.find((row) => row.kind === card.kind)
            if (!meta) return null
            const count =
              card.status === 'ready' && card.kind === 'templates' && card.count != null
                ? copy.channelKit.countTemplates(card.count)
                : null
            const current = card.kind === activeKind
            return (
              <li key={card.kind}>
                <button
                  type="button"
                  className="channel-kit-item"
                  aria-current={current ? 'page' : undefined}
                  onClick={() => onSelect(card.kind)}
                >
                  <span className="kit-nav-step" aria-hidden>
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="kit-nav-copy">
                    <span className="kit-nav-row">
                      <span className="channel-kit-name">{meta.label}</span>
                      {count ? <span className="channel-kit-count">{count}</span> : null}
                    </span>
                    {current ? <span className="kit-nav-desc">{meta.purpose}</span> : null}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
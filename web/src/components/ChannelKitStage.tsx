import { useEffect, useRef } from 'react'
import { DESK_MARK } from './deskMarks.tsx'
import { markdownH2Pages, markdownH2Sections } from '../../../src/core/markdownDoc.ts'
import type { ChannelKitSpec } from '../lib/channelKit.ts'
import { cleanMarkdown } from '../lib/markdownText.ts'
import type { KitExhibit } from '../lib/channelKitData.ts'
import { useCopy } from '../lib/locale.tsx'
import { buttonClass } from '../ui/Button.tsx'
import { Skeleton } from '../ui/Skeleton.tsx'
import type { KitCard } from './ChannelKitPanel.tsx'
import { Markdown } from './MdRead.tsx'

export function ChannelKitDoc({
  spec,
  card,
  pick,
  onPick,
}: {
  spec: ChannelKitSpec
  card: KitCard
  pick: string
  onPick: (id: string) => void
}) {
  const copy = useCopy()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const meta = spec.modules.find((row) => row.kind === card.kind)
  const focused = useRef<string | null>(null)
  const platformName = copy.rail[spec.line]

  useEffect(() => {
    const key = `${card.kind}:${card.status}`
    if (focused.current === key) return
    titleRef.current?.focus({ preventScroll: true })
    focused.current = key
  }, [card.kind, card.status])

  if (!meta) return null

  return (
    <div className="pane-doc kit-stage" role="region" aria-labelledby="kit-stage-title">
      <header className="kit-stage-head">
        <p className="kit-stage-eyebrow">
          <span>{copy.channelKit.name}</span>
          <span aria-hidden>/</span>
          <span>{platformName}</span>
        </p>
        <h2 id="kit-stage-title" className="kit-stage-title" ref={titleRef} tabIndex={-1}>
          {meta.label}
        </h2>
        <p className="kit-stage-purpose">{meta.purpose}</p>
      </header>
      <div className="kit-stage-body">
        {card.status === 'loading' ? <Skeleton className="mt-4 h-40 w-full" /> : null}
        {card.status === 'error' ? (
          <p className="channel-kit-error">
            {copy.pageUnavailable}{' '}
            <button type="button" className={buttonClass('ghost', 'sm')} onClick={card.onRetry}>
              {copy.retry}
            </button>
          </p>
        ) : null}
        {card.status === 'ready' ? (
          <StageReading exhibit={card.exhibit} pick={pick} onPick={onPick} platformName={platformName} />
        ) : null}
      </div>
    </div>
  )
}

export function ChannelKitDemo({ spec, card, pick }: { spec: ChannelKitSpec; card: KitCard; pick: string }) {
  const copy = useCopy()
  const platformName = copy.rail[spec.line]
  return (
    <div className="pane-preview pane-stage" role="region" aria-label={copy.channelKit.purpose[card.kind]}>
      <header className="kit-preview-head">
        <p className="kit-preview-eyebrow">{copy.channelKit.previewLabel(platformName)}</p>
      </header>
      {card.status === 'loading' ? <Skeleton className="h-48 w-full" /> : null}
      {card.status === 'ready' ? <StageDemo exhibit={card.exhibit} pick={pick} /> : null}
    </div>
  )
}

function StageReading({
  exhibit,
  pick,
  onPick,
  platformName,
}: {
  exhibit: KitExhibit
  pick: string
  onPick: (id: string) => void
  platformName: string
}) {
  const copy = useCopy()
  if (exhibit.kind === 'positioning') {
    return <MarkdownReading text={exhibit.text} empty={copy.channelKit.empty.positioning(platformName)} />
  }
  if (exhibit.kind === 'templates') return <TemplateReading exhibit={exhibit} pick={pick} onPick={onPick} platformName={platformName} />
  return <MarkdownReading text={exhibit.text} empty={copy.channelKit.empty.rules(platformName)} />
}

function keepCitationsWithText(text: string): string {
  return text
    .split('\n')
    .map((line) => (/^\[\^\d+\]:/.test(line) ? line : line.replace(/\[\^\d+\]/g, (mark) => `\u2060${mark}`)))
    .join('\n')
}

function MarkdownReading({ text, empty }: { text: string; empty: string }) {
  const copy = useCopy()
  if (!text.trim()) return <p className="kit-empty">{empty}</p>
  return (
    <div className="kit-read kit-read--doc">
      <Markdown text={keepCitationsWithText(text)} />
      <p className="kit-source-note">{copy.channelKit.sourceNote}</p>
    </div>
  )
}

function TemplateReading({
  exhibit,
  pick,
  onPick,
  platformName,
}: {
  exhibit: Extract<KitExhibit, { kind: 'templates' }>
  pick: string
  onPick: (id: string) => void
  platformName: string
}) {
  const copy = useCopy()
  const chosen = exhibit.rows.find((row) => row.id === pick) ?? exhibit.rows[0]
  if (!chosen) return <p className="kit-empty">{copy.channelKit.empty.templates(platformName)}</p>
  const chosenIndex = exhibit.rows.findIndex((row) => row.id === chosen.id)
  return (
    <div className="kit-read kit-read--template">
      {exhibit.rows.length > 1 ? (
        <ul className="kit-switch" aria-label={copy.channelKit.template.switchLabel}>
          {exhibit.rows.map((row) => (
            <li key={row.id}>
              <button type="button" aria-current={row.id === chosen.id ? 'true' : undefined} onClick={() => onPick(row.id)}>
                {row.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <article className="kit-template">
        <header className="kit-template-head">
          <p className="kit-template-kicker">{copy.channelKit.template.ordinal(chosenIndex + 1, exhibit.rows.length)}</p>
          <h3 className="kit-template-name">{chosen.name}</h3>
          <p className="kit-template-when">{chosen.when}</p>
        </header>
        <dl className="kit-spec-grid">
          <div className="kit-spec">
            <dt>{copy.channelKit.template.format}</dt>
            <dd>{chosen.format}</dd>
          </div>
          <div className="kit-spec">
            <dt>{copy.channelKit.template.style}</dt>
            <dd>{chosen.style}</dd>
          </div>
        </dl>
        {chosen.avoid.length > 0 ? (
          <section className="kit-avoid">
            <h3 className="kit-read-heading">{copy.ship.doNot}</h3>
            <ul>
              {chosen.avoid.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ) : null}
        {chosen.sources.length > 0 ? (
          <section className="kit-source-block">
            <h3 className="kit-read-heading">{copy.channelKit.template.sources}</h3>
            <ul className="kit-sources">
              {chosen.sources.map((source) => (
                <li key={source.url}>
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.name}
                    <DESK_MARK.externalLink className="size-3.5" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="kit-source-note">{copy.channelKit.template.note}</p>
      </article>
    </div>
  )
}

type PreviewSection = { id: string; title: string; summary: string; count: number | null }

function previewSections(text: string): PreviewSection[] {
  if (!text.trim()) return []
  const pages = markdownH2Pages(text)
  if (pages.sections.length > 0) {
    return pages.sections
      .filter((section) => !/^\[\^[^\]]+\]:/m.test(section.body))
      .map((section, index) => {
        const lines = section.body.split('\n')
        const bullets = lines.map((line) => line.trim()).filter((line) => /^[-*]\s+/.test(line))
        const firstParagraph = lines
          .join('\n')
          .split(/\n\s*\n/)
          .map(cleanMarkdown)
          .find(Boolean)
        return {
          id: `section-${index}`,
          title: section.title,
          summary: cleanMarkdown(bullets[0] ?? firstParagraph ?? ''),
          count: bullets.length > 0 ? bullets.length : null,
        }
      })
  }
  return markdownH2Sections(text).map((row) => ({ id: row.id, title: row.title, summary: '', count: null }))
}

function StageDemo({ exhibit, pick }: { exhibit: KitExhibit; pick: string }) {
  const copy = useCopy()
  if (exhibit.kind === 'templates') {
    const chosen = exhibit.rows.find((row) => row.id === pick) ?? exhibit.rows[0]
    if (!chosen) return null
    const chosenIndex = exhibit.rows.findIndex((row) => row.id === chosen.id)
    return (
      <div className="kit-sheet-wrap">
        <header className="kit-sheet-head">
          <div>
            <p className="kit-sheet-kicker">{copy.channelKit.template.ordinal(chosenIndex + 1, exhibit.rows.length)}</p>
            <p className="kit-sheet-title">{chosen.name}</p>
          </div>
          <span className="kit-sheet-meta">{copy.channelKit.steps(chosen.beats.length)}</span>
        </header>
        <ol className="kit-sheet">
          {chosen.beats.map((beat, index) => (
            <li key={`${beat.label}:${index}`}>
              <span className="kit-sheet-no">{String(index + 1).padStart(2, '0')}</span>
              <div className="kit-sheet-copy">
                <strong>{beat.label}</strong>
                {beat.text ? <span>{beat.text}</span> : null}
              </div>
            </li>
          ))}
        </ol>
      </div>
    )
  }
  const rows = previewSections(exhibit.text)
  if (rows.length === 0) return null
  return (
    <ol className="kit-check">
      {rows.map((row, index) => (
        <li key={`${row.id}:${index}`}>
          <div className="kit-check-head">
            <span className="kit-sheet-no">{String(index + 1).padStart(2, '0')}</span>
            <strong>{row.title}</strong>
            {row.count ? <span className="kit-check-count">{copy.channelKit.points(row.count)}</span> : null}
          </div>
          {row.summary ? <p className="kit-check-summary">{row.summary}</p> : null}
        </li>
      ))}
    </ol>
  )
}
import { useEffect, useRef } from 'react'
import { DESK_MARK } from './deskMarks.tsx'
import { Link } from 'react-router'
import { markdownH2Pages, markdownH2Sections } from '../../../src/core/markdownDoc.ts'
import type { StudioLine } from '../../../src/core/ship.ts'
import type { ChannelKitSpec } from '../lib/channelKit.ts'
import type { KitIdentity } from '../../../src/core/platformKit.ts'
import type { KitExhibit } from '../lib/channelKitData.ts'
import { PyramidEditor } from './PyramidEditor.tsx'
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

  useEffect(() => {
    const key = `${card.kind}:${card.status}`
    if (focused.current === key) return
    titleRef.current?.focus()
    focused.current = key
  }, [card.kind, card.status])

  if (!meta) return null
  const group = ['positioning', 'templates'].includes(card.kind) ? copy.channelKit.write : copy.channelKit.look

  return (
    <div className="pane-doc kit-stage" role="region" aria-labelledby="kit-stage-title">
      <p className="kit-stage-kicker">{group}</p>
      <h2 id="kit-stage-title" className="kit-stage-title" ref={titleRef} tabIndex={-1}>
        {meta.label}
      </h2>
      <p className="kit-stage-purpose">{meta.purpose}</p>
      <StageActions card={card} metaHref={meta.href} />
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
        <StageReading exhibit={card.exhibit} pick={pick} onPick={onPick} platformName={copy.rail[spec.line]} line={spec.line} />
      ) : null}
    </div>
  )
}

export function ChannelKitDemo({ card, pick }: { card: KitCard; pick: string }) {
  const copy = useCopy()
  return (
    <div className="pane-preview pane-stage" role="region" aria-label={copy.channelKit.caption[card.kind]}>
      <p className="kit-demo-caption">{copy.channelKit.caption[card.kind]}</p>
      {card.status === 'loading' ? <Skeleton className="h-48 w-full" /> : null}
      {card.status === 'ready' ? <StageDemo exhibit={card.exhibit} pick={pick} /> : null}
    </div>
  )
}

function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function StageActions({ metaHref }: { card: KitCard; metaHref: string | null }) {
  const copy = useCopy()
  return (
    <div className="kit-stage-actions">
      {metaHref ? (
        <Link className={buttonClass('ghost', 'sm')} to={metaHref}>
          {copy.channelKit.openFull}
        </Link>
      ) : null}
    </div>
  )
}

function StageReading({
  exhibit,
  pick,
  onPick,
  platformName,
  line,
}: {
  exhibit: KitExhibit
  pick: string
  onPick: (id: string) => void
  platformName: string
  line: StudioLine
}) {
  if (exhibit.kind === 'positioning') return <PositionReading exhibit={exhibit} platformName={platformName} line={line} />
  if (exhibit.kind === 'templates') return <TemplateReading exhibit={exhibit} pick={pick} onPick={onPick} platformName={platformName} />
  return <StandardReading text={exhibit.text} platformName={platformName} skills={exhibit.skills} />
}

function PositionReading({
  exhibit,
  platformName,
  line,
}: {
  exhibit: Extract<KitExhibit, { kind: 'positioning' }>
  platformName: string
  line: StudioLine
}) {
  const copy = useCopy()
  const hasPlatform = Boolean(
    line === 'wechat' || exhibit.idea || exhibit.aims.length > 0 || exhibit.layers.length > 0 || exhibit.text.trim(),
  )
  if (!exhibit.base && !hasPlatform) return <p>{copy.channelKit.empty.positioning(platformName)}</p>
  return (
    <div className="kit-read">
      {exhibit.base && hasPlatform ? <h3 className="kit-read-heading">{copy.channelKit.foundation}</h3> : null}
      {exhibit.base ? <IdentityReading person={exhibit.base} /> : null}
      {hasPlatform ? (
        <>
          <h3 className="kit-read-heading">{platformName}</h3>
          {exhibit.idea ? <p>{exhibit.idea}</p> : null}
          {line === 'wechat' ? (
            <PyramidEditor layers={exhibit.layers} />
          ) : exhibit.layers.length > 0 ? (
            <ol className="kit-layers">
              {exhibit.layers.map((layer) => (
                <li key={layer.name}>
                  <strong>{layer.name}</strong>
                  {layer.job ? <span>{layer.job}</span> : null}
                </li>
              ))}
            </ol>
          ) : null}
          {exhibit.aims.length > 0 ? (
            <ul className="kit-aims">
              {exhibit.aims.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null}
          {exhibit.text.trim() ? <Markdown text={exhibit.text} /> : null}
        </>
      ) : null}
    </div>
  )
}

function IdentityReading({ person }: { person: KitIdentity }) {
  const { name, promise } = person
  if (!name && !promise) return null
  return (
    <>
      {name ? (
        <p>
          <strong>{name}</strong>
        </p>
      ) : null}
      {promise ? <p>{promise}</p> : null}
    </>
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
  if (!chosen) return <p>{copy.channelKit.empty.templates(platformName)}</p>
  return (
    <div className="kit-read">
      {exhibit.rows.length > 1 ? (
        <ul className="kit-switch">
          {exhibit.rows.map((row) => (
            <li key={row.id}>
              <button type="button" aria-current={row.id === chosen.id ? 'true' : undefined} onClick={() => onPick(row.id)}>
                {row.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p>{chosen.when}</p>
      {chosen.apply ? (
        <p>
          <strong>{copy.ship.how}</strong>
          {chosen.apply}
        </p>
      ) : null}
      {chosen.avoid.length > 0 ? (
        <div className="kit-avoid">
          <h3 className="kit-read-heading">{copy.ship.doNot}</h3>
          <ul>
            {chosen.avoid.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {chosen.cases.length > 0 ? (
        <>
          <h3 className="kit-read-heading">{copy.templates.cases}</h3>
          <p className="muted">{copy.templates.casesHelp}</p>
          <ol className="kit-cases">
            {chosen.cases.map((row, index) => (
              <li key={row.name}>
                <a className="kit-case" href={row.source} target="_blank" rel="noreferrer">
                  <span className="kit-case-no">{String(index + 1).padStart(2, '0')}</span>
                  <span className="kit-case-body">
                    <span className="kit-case-name">
                      {row.name}
                      <DESK_MARK.externalLink className="size-3.5" aria-hidden />
                    </span>
                    <span className="kit-case-what">{row.what}</span>
                    <span className="kit-case-why">{copy.templates.why(row.why)}</span>
                  </span>
                  <span className="kit-case-source">{sourceHost(row.source)}</span>
                </a>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  )
}

function StandardReading({
  text,
  platformName,
  skills,
}: {
  text: string
  platformName: string
  skills: { name: string }[]
}) {
  const copy = useCopy()
  return (
    <div className="kit-read">
      <StandardSkillLine skills={skills} />
      {text.trim() ? <Markdown text={text} /> : <p>{copy.channelKit.empty.standards(platformName)}</p>}
    </div>
  )
}

export function StandardSkillLine({ skills }: { skills: { name: string }[] }) {
  const copy = useCopy()
  if (skills.length === 0) return <p className="channel-kit-hint">{copy.channelKit.noSkill}</p>
  return (
    <p className="channel-kit-hint">
      {copy.channelKit.skillLinked(skills.map((skill) => skill.name).join(copy.listSep))}{' '}
      <Link to="/skills">{copy.channelKit.openSkills}</Link>
    </p>
  )
}

function StageDemo({ exhibit, pick }: { exhibit: KitExhibit; pick: string }) {
  if (exhibit.kind === 'positioning') {
    const person = exhibit.base
    if (!person) return null
    return (
      <article className="kit-demo-card">
        {person.avatarUrl ? <img src={person.avatarUrl} alt="" width={64} height={64} /> : null}
        <h3 className="kit-title-card">{person.name}</h3>
        <p>{person.promise}</p>
      </article>
    )
  }
  if (exhibit.kind === 'templates') {
    const chosen = exhibit.rows.find((row) => row.id === pick) ?? exhibit.rows[0]
    if (!chosen) return null
    return (
      <ol className="kit-sheet">
        {chosen.beats.map((beat, index) => (
          <li key={`${beat.label}:${index}`}>
            <span className="kit-sheet-no">{index + 1}</span>
            <strong>{beat.label}</strong>
            {beat.text ? <span>{beat.text}</span> : null}
          </li>
        ))}
      </ol>
    )
  }
  if (exhibit.kind === 'standards') {
    if (!exhibit.text.trim()) return null
    const sections = markdownH2Sections(exhibit.text)
    const pages = markdownH2Pages(exhibit.text)
    const rows = sections.length > 0 ? sections : pages.title ? [{ id: 'doc', title: pages.title }] : []
    return (
      <ol className="kit-check">
        {rows.map((row, index) => (
          <li key={`${row.id}:${index}`}>
            <span className="kit-sheet-no">{index + 1}</span>
            <span>{row.title}</span>
          </li>
        ))}
      </ol>
    )
  }
}

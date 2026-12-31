import { DESK_MARK } from './deskMarks.tsx'
import { TOOL_MARK } from './toolMarks.tsx'
import type { Ref } from 'react'
import { useCopy } from '../lib/locale.tsx'

export function ChannelSpine({
  label,
  kitOpen,
  onToggleKit,
  kitRef,
  onCreate,
  creating,
  createError,
}: {
  label: string
  kitOpen: boolean
  onToggleKit?: () => void
  kitRef?: Ref<HTMLButtonElement>
  onCreate?: () => void
  creating?: boolean
  createError?: string
}) {
  const copy = useCopy()
  return (
    <nav className="channel-spine" aria-label={copy.channelKit.navLabel(label)}>
      <div className="channel-spine-row">
        {onToggleKit ? (
          <button ref={kitRef} type="button" className="channel-spine-kit" aria-label={copy.channelKit.name} aria-expanded={kitOpen} onClick={onToggleKit}>
            <DESK_MARK.bookOpen className="size-3.5" aria-hidden />
            {copy.channelKit.spine}
          </button>
        ) : null}
        {onCreate ? (
          <button type="button" className="channel-spine-new" aria-label={copy.newManuscript} disabled={creating} aria-busy={creating || undefined} onClick={onCreate}>
            {creating ? (
              <DESK_MARK.spinner className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
            ) : (
              <TOOL_MARK.insert className="size-3.5" aria-hidden />
            )}
            {copy.newManuscriptShort}
          </button>
        ) : null}
      </div>
      {createError ? (
        <p className="channel-spine-error" role="alert">
          {createError}
        </p>
      ) : null}
    </nav>
  )
}

import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, useRef, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { ChannelKitPanel, type KitCard } from '../components/ChannelKitPanel.tsx'
import { ChannelKitDemo, ChannelKitDoc } from '../components/ChannelKitStage.tsx'
import { ChannelSpine } from '../components/ChannelSpine.tsx'
import type { StudioLine } from '../../../src/core/ship.ts'
import { CHANNEL_KIT_MODULE_ORDER, KIT_QUERY, channelKitSpec, parseKitQuery, withKitParam, type ChannelKitModuleKind } from '../lib/channelKit.ts'
import { platformKitSections } from '../lib/channelKitData.ts'
import { useCopy } from '../lib/locale.tsx'
import { platformKitQuery } from '../lib/query.ts'

export type ChannelFrame = {
  spine: ReactNode
  kitList: ReactNode | null
  kitStage: { doc: ReactNode; preview: ReactNode } | null
}

export function deskPaneProps(
  frame: ChannelFrame,
  list: ReactNode,
): { spine: ReactNode; list: ReactNode; stage: ChannelFrame['kitStage'] } {
  return { spine: frame.spine, list: frame.kitList ?? list, stage: frame.kitStage }
}

export function useChannelDesk({
  line,
  onCreate,
  creating,
  createError,
}: {
  line: StudioLine
  onCreate?: () => void
  creating?: boolean
  createError?: string
}): ChannelFrame {
  const copy = useCopy()
  const spec = channelKitSpec(line, copy)
  const [params, setParams] = useSearchParams()
  const kit = parseKitQuery(params.get('kit'))
  const kitRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const [pick, setPick] = useState('')
  const [pickKey, setPickKey] = useState('')
  const kitDocument = useQuery(platformKitQuery(line))
  const retry = () => void kitDocument.refetch()
  const cards: KitCard[] = kitDocument.isPending
    ? CHANNEL_KIT_MODULE_ORDER.map((kind) => ({ kind, status: 'loading' }))
    : kitDocument.isError || !kitDocument.data
      ? CHANNEL_KIT_MODULE_ORDER.map((kind) => ({ kind, status: 'error', onRetry: retry }))
      : platformKitSections(kitDocument.data).map((section) => ({ ...section, status: 'ready' as const }))
  const shownKind = (kit.kind && cards.some((card) => card.kind === kit.kind) ? kit.kind : null) ?? cards[0]?.kind ?? null
  const shown = cards.find((card) => card.kind === shownKind) ?? null
  const nextPickKey = pickSignature(shown)
  if (nextPickKey !== pickKey) {
    setPickKey(nextPickKey)
    setPick(defaultPick(shown))
  }
  const open = kit.open

  useEffect(() => {
    if (wasOpen.current && !open) kitRef.current?.focus()
    wasOpen.current = open
  }, [open])

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return
      if (document.querySelector('.lightbox, dialog[open], [role="dialog"][data-open], [role="alertdialog"][data-open]')) return
      event.preventDefault()
      setParams(withKitParam(params, null))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, params, setParams])

  function toggleKit() {
    setParams(withKitParam(params, open ? null : '1'))
  }

  function closeKit() {
    setParams(withKitParam(params, null))
  }

  function selectModule(kind: ChannelKitModuleKind) {
    setParams(withKitParam(params, KIT_QUERY[kind]))
  }

  const label = copy.rail[line]
  const spine = (
    <ChannelSpine
      label={label}
      kitOpen={open}
      onToggleKit={toggleKit}
      kitRef={kitRef}
      onCreate={onCreate}
      creating={creating}
      createError={createError}
    />
  )
  const kitList = open ? (
    <ChannelKitPanel spec={spec} label={label} cards={cards} activeKind={shownKind} onBack={closeKit} onSelect={selectModule} />
  ) : null
  const kitStage =
    open && shown ? (
      {
        doc: <ChannelKitDoc spec={spec} card={shown} pick={pick} onPick={setPick} />,
        preview: <ChannelKitDemo card={shown} pick={pick} />,
      }
    ) : null
  return { spine, kitList, kitStage }
}

function pickSignature(card: KitCard | null): string {
  if (!card) return ''
  if (card.status !== 'ready') return `${card.kind}:${card.status}`
  if (card.exhibit.kind === 'templates') {
    return `templates:${card.exhibit.rows.map((row) => row.id).join(',')}`
  }
  return card.kind
}

function defaultPick(card: KitCard | null): string {
  if (!card || card.status !== 'ready') return ''
  if (card.exhibit.kind === 'templates') return card.exhibit.rows[0]?.id ?? ''
  return ''
}

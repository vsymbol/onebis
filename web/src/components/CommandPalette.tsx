import { Autocomplete } from '@base-ui/react/autocomplete'
import { Dialog } from '@base-ui/react/dialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { ChannelMark } from './channelMark.tsx'
import { emitDeskCommand } from '../lib/deskCommand.ts'
import { useFocusMode } from '../lib/focusMode.ts'
import { useDeskLeave } from './LeaveDirty.tsx'
import type { QueuePayload } from '../lib/http.ts'
import type { StudioCopy } from '../lib/copy/index.ts'
import { collectionLabel, isPiecePath, pathChannel } from '../lib/labels.ts'
import { cn } from '../ui/cn.ts'
import { dialogPlace, dialogWidth } from '../ui/Dialog.tsx'
import { Kbd } from '../ui/Kbd.tsx'
import { channelKitPalette } from '../lib/channelKit.ts'
import { useCopy, useLocale } from '../lib/locale.tsx'
import { setStudioModal } from '../lib/modalOpen.ts'
import { isPaletteToggle, paletteQueryHit } from '../lib/palette.ts'
import { keyFor } from '../lib/keymap.ts'
import { railItems } from '../lib/queueAttention.ts'
import type { StudioLocale } from '../../../src/locale.ts'

type PaletteEntry = {
  value: string
  label: string
  hint: string
  keys?: string
  to?: string
  run?: () => void
}

type PaletteGroup = {
  value: string
  items: PaletteEntry[]
}

function pageEntries(copy: StudioCopy, locale: StudioLocale): PaletteEntry[] {
  return [
    { value: 'search', label: copy.search.title, hint: copy.search.hint, keys: keyFor('search'), run: () => emitDeskCommand('search') },
    { value: '/', label: copy.rail.today, hint: copy.rail.todayHint, to: '/' },
    ...railItems(locale).map((item) => ({
      value: item.to,
      label: item.label,
      hint: item.hint,
      to: item.to,
    })),
    { value: 'account', label: copy.palette.account, hint: copy.rail.wechat, to: '/wechat/account' },
    ...channelKitPalette(copy),
    { value: 'llm', label: copy.palette.model, hint: copy.palette.modelHint, to: '/llm' },
    { value: 'skills', label: copy.palette.skills, hint: copy.palette.skillsHint, to: '/skills' },
    { value: 'mcp', label: copy.rail.mcp, hint: copy.rail.mcpHint, to: '/mcp' },
    {
      value: 'settings',
      label: copy.palette.settings,
      hint: copy.palette.settingsHint,
      to: '/settings',
      keys: keyFor('settings'),
    },
  ]
}

function articleActions(copy: StudioCopy, pathname: string, focusActive: boolean): PaletteEntry[] {
  const channel = pathChannel(pathname)
  const copyLabel =
    channel === 'douyin' || channel === 'wechat-channels'
      ? copy.douyin.copyScript
      : channel === 'wechat'
        ? copy.wechat.copyFull
        : channel === 'zhihu'
          ? copy.outbox.copyRich
          : channel === 'sspai' || channel === 'v2ex' || channel === 'juejin' || channel === 'appinn'
            ? copy.outbox.copyMarkdown
            : copy.outbox.copyBody
  return [
    { value: 'copy', label: copyLabel, hint: copy.palette.current, keys: keyFor('copy'), run: () => emitDeskCommand('copy') },
    { value: 'review', label: copy.palette.approve, hint: copy.palette.current, run: () => emitDeskCommand('review') },
    { value: 'preview', label: copy.palette.preview, hint: copy.palette.current, keys: keyFor('preview'), run: () => emitDeskCommand('preview') },
    { value: 'find', label: copy.search.findPlaceholder, hint: copy.palette.current, keys: keyFor('find'), run: () => emitDeskCommand('find') },
    { value: 'versions', label: copy.revisions.versions, hint: copy.palette.current, keys: keyFor('versions'), run: () => emitDeskCommand('versions') },
    { value: 'focus', label: focusActive ? copy.focus.exit : copy.focus.enter, hint: copy.palette.current, keys: keyFor('focus'), run: () => emitDeskCommand('focus') },
  ]
}

function filterGroups(groups: PaletteGroup[], query: string): PaletteGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => paletteQueryHit(item.label, `${item.hint} ${item.keys ?? ''}`, query)),
    }))
    .filter((group) => group.items.length > 0)
}

export function CommandPalette({ queue }: { queue: QueuePayload | null }) {
  const copy = useCopy()
  const focusActive = useFocusMode()
  const { locale } = useLocale()
  const { goOrConfirm } = useDeskLeave()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const openRef = useRef(false)
  const queryRef = useRef('')
  const chordUntil = useRef(0)
  const onPiece = isPiecePath(location.pathname)

  useEffect(() => {
    openRef.current = open
  }, [open])
  useEffect(() => {
    queryRef.current = q
  }, [q])

  const groups = useMemo(() => {
    const actions = onPiece ? articleActions(copy, location.pathname, focusActive) : []
    const work: PaletteEntry[] = [...(queue?.draft ?? []), ...(queue?.review ?? [])].map((row) => ({
      value: `${row.collection}:${row.id}`,
      label: row.title,
      hint: `${collectionLabel(row.collection, locale)} · ${row.href}`,
      to: row.href,
    }))
    const next: PaletteGroup[] = []
    if (actions.length > 0) next.push({ value: copy.palette.actions, items: actions })
    if (work.length > 0) next.push({ value: copy.palette.pieces, items: work })
    next.push({ value: copy.palette.pages, items: pageEntries(copy, locale) })
    return next
  }, [onPiece, location.pathname, queue, copy, locale, focusActive])

  const filtered = useMemo(() => filterGroups(groups, q), [groups, q])

  useEffect(() => {
    setStudioModal('palette', open)
    return () => setStudioModal('palette', false)
  }, [open])

  useEffect(() => {
    const chords: Record<string, Parameters<typeof emitDeskCommand>[0]> = {
      c: 'copy',
      p: 'preview',
      h: 'versions',
      z: 'focus',
    }
    function onKey(event: KeyboardEvent) {
      if (isPaletteToggle(event)) {
        event.preventDefault()
        const next = !openRef.current
        setOpen(next)
        setQ('')
        chordUntil.current = next ? Date.now() + 900 : 0
        return
      }
      if (!openRef.current || queryRef.current) return
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return
      if (Date.now() > chordUntil.current) return
      const action = chords[event.key.toLowerCase()]
      if (!action) return
      event.preventDefault()
      chordUntil.current = 0
      setOpen(false)
      setQ('')
      emitDeskCommand(action)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function go(item: PaletteEntry) {
    setOpen(false)
    if (item.run) item.run()
    else if (item.to) goOrConfirm(item.to)
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setQ('')
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="desk-scrim fixed inset-0 z-40 bg-scrim/30" />
        <Dialog.Popup className={cn('cmd-palette p-3 shadow-dialog', dialogPlace, dialogWidth.md)}>
          <Dialog.Title className="sr-only">{copy.palette.title}</Dialog.Title>
          <Dialog.Description className="sr-only">{copy.palette.description}</Dialog.Description>
          <Autocomplete.Root
            inline
            open
            mode="none"
            autoHighlight="always"
            highlightItemOnHover
            items={groups}
            filteredItems={filtered}
            value={q}
            onValueChange={setQ}
          >
            <Autocomplete.Input
              placeholder={copy.palette.placeholder}
              aria-label={copy.palette.placeholder}
              className="mb-2 h-10 w-full rounded-track border border-line-strong bg-surface px-2.5 text-base"
            />
            <Autocomplete.List className="scroll-fade-y max-h-[50vh] overflow-auto">
              {(group: PaletteGroup) => (
                <Autocomplete.Group key={group.value} items={group.items}>
                  <Autocomplete.GroupLabel className="cmd-palette-group px-2 py-1 text-xs text-muted">
                    {group.value}
                  </Autocomplete.GroupLabel>
                  <Autocomplete.Collection>
                    {(item: PaletteEntry) => {
                      const channel = item.to ? pathChannel(item.to) : null
                      return (
                        <Autocomplete.Item
                          key={item.value}
                          value={item}
                          className="menu-hit flex cursor-default items-center gap-2 px-2 py-1.5 text-sm"
                          onClick={() => go(item)}
                        >
                          {channel ? <ChannelMark channel={channel} /> : null}
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          {item.keys ? <Kbd>{item.keys}</Kbd> : null}
                          <span className="shrink-0 text-xs text-muted">{item.hint}</span>
                        </Autocomplete.Item>
                      )
                    }}
                  </Autocomplete.Collection>
                </Autocomplete.Group>
              )}
            </Autocomplete.List>
            <Autocomplete.Empty className="px-2 py-3 text-sm text-muted">{copy.palette.empty}</Autocomplete.Empty>
          </Autocomplete.Root>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

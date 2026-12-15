import { useEffect, useMemo, useState } from 'react'
import { keymapSections } from '../lib/keymap.ts'
import { isTypingTarget } from '../lib/listKeys.ts'
import { useCopy } from '../lib/locale.tsx'
import { setStudioModal } from '../lib/modalOpen.ts'
import { DialogPopup, DialogRoot } from '../ui/Dialog'
import { Kbd } from '../ui/Kbd'

/** 一页只读键位表。数据来自 lib/keymap.ts，和命令面板共用同一份键位。 */
export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const copy = useCopy()
  const [filter, setFilter] = useState('')
  const sections = useMemo(() => keymapSections(copy, filter), [copy, filter])

  useEffect(() => {
    setStudioModal('shortcuts', open)
    if (!open) setFilter('')
    return () => setStudioModal('shortcuts', false)
  }, [open])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== '?' || event.metaKey || event.ctrlKey || event.altKey) return
      if (isTypingTarget(event.target)) return
      event.preventDefault()
      onOpenChange(!open)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onOpenChange, open])

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      {open ? (
        <DialogPopup title={copy.shortcutsDialog.title} size="lg">
          <p className="m-0 text-sm text-muted">{copy.shortcutsDialog.description}</p>
          <input
            type="search"
            className="mt-3 h-9 w-full rounded-track border border-line-strong bg-surface px-2.5 text-base"
            value={filter}
            placeholder={copy.shortcutsDialog.filter}
            aria-label={copy.shortcutsDialog.filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          {sections.length === 0 ? <p className="mt-4 text-sm text-muted">{copy.shortcutsDialog.empty}</p> : null}
          <div className="keymap-groups mt-3">
            {sections.map((section) => (
              <section key={section.group} className="keymap-group" aria-label={section.title}>
                <h3 className="keymap-group-title">{section.title}</h3>
                <ul className="m-0 list-none p-0">
                  {section.rows.map((row) => (
                    <li key={row.id} className="keymap-row">
                      <span>{row.label}</span>
                      <span className="keymap-keys">
                        {row.keys.split(' / ').map((key) => (
                          <Kbd key={key}>{key}</Kbd>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </DialogPopup>
      ) : null}
    </DialogRoot>
  )
}

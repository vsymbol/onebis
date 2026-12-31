import { Dialog } from '@base-ui/react/dialog'
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, Folder, Loader2 } from 'lucide-react'
import { browseDirectory, type BrowseEntry } from '../lib/http.ts'
import { useCopy } from '../lib/locale.tsx'
import { cn } from '../ui/cn.ts'
import { dialogPlace, dialogWidth } from '../ui/Dialog.tsx'
import { ModalMarker } from '../ui/ModalMarker.tsx'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialPath: string
  onConfirm: (path: string) => void
}

/** 计算父目录。已是根目录时返回 null。兼容 POSIX 与 Windows 分隔符。 */
function parentOf(p: string): string | null {
  const sep = p.includes('\\') && !p.includes('/') ? '\\' : '/'
  const idx = p.lastIndexOf(sep)
  if (idx <= 0) return null
  return p.slice(0, idx) || sep
}

export function DirectoryPicker({ open, onOpenChange, initialPath, onConfirm }: Props) {
  const copy = useCopy().settings.content.browse
  const [current, setCurrent] = useState(initialPath)
  const [entries, setEntries] = useState<BrowseEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // 读取失败时是否已经自动退到上一级，避免反复回退。
  const ascended = useRef(false)

  // 每次打开时回到起点。
  useEffect(() => {
    if (open) {
      ascended.current = false
      setCurrent(initialPath)
    }
  }, [open, initialPath])

  useEffect(() => {
    if (!open) {
      ascended.current = false
      return
    }
    let cancelled = false
    setLoading(true)
    setError('')
    browseDirectory(current)
      .then((res) => {
        if (cancelled) return
        setEntries(res.entries)
        ascended.current = false
      })
      .catch(() => {
        if (cancelled) return
        // 起点不存在或不可读时，自动退到上一级，直到找到可读目录或到达根。
        const parent = parentOf(current)
        if (parent && !ascended.current) {
          ascended.current = true
          setCurrent(parent)
          return
        }
        setEntries([])
        setError(copy.loadFailed)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, current, copy.loadFailed])

  const parent = parentOf(current)

  function confirm() {
    onConfirm(current)
    onOpenChange(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="desk-scrim fixed inset-0 bg-scrim/40 backdrop-blur-sm" />
        <Dialog.Popup
          aria-modal="true"
          className={cn('directory-picker flex flex-col rounded-xl bg-surface p-5 shadow-dialog', dialogPlace, dialogWidth.lg)}
        >
          <ModalMarker />
          <Dialog.Title className="m-0 flex-none text-md font-medium text-ink">{copy.title}</Dialog.Title>
          <div className="dialog-body mt-3 flex min-h-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="row-btn flex items-center gap-1.5 rounded-track px-2 py-1 text-sm text-muted hover:bg-hover disabled:opacity-40"
                onClick={() => parent && setCurrent(parent)}
                disabled={!parent || loading}
              >
                <ChevronLeft className="size-4" aria-hidden />
                {copy.parent}
              </button>
            </div>
            <code className="browse-path block truncate rounded-md bg-fill px-3 py-1.5 text-xs text-muted" dir="ltr" title={current}>
              {current}
            </code>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-line">
              <div className="browse-list scroll-fade-y min-h-0 flex-1 overflow-y-auto">
                {loading ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  </div>
                ) : error ? (
                  <p className="px-3 py-4 text-sm text-danger">{error}</p>
                ) : entries.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-muted">{copy.empty}</p>
                ) : (
                  <ul className="py-1">
                    {entries.map((entry) => (
                      <li key={entry.path}>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-ink hover:bg-hover"
                          onClick={() => setCurrent(entry.path)}
                          title={entry.path}
                        >
                          <Folder className="size-4 flex-none text-muted" aria-hidden />
                          <span className="truncate">{entry.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
          <div className="dialog-foot mt-4 flex flex-none justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => onOpenChange(false)}>
              {copy.cancel}
            </button>
            <button type="button" className="btn btn-primary" onClick={confirm} disabled={loading || Boolean(error)}>
              <Check className="size-4" aria-hidden />
              {copy.confirm}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

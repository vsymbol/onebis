import { DESK_MARK } from './deskMarks.tsx'
import { useCopy } from '../lib/locale.tsx'

export function PreviewToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const copy = useCopy()
  return (
    <button
      type="button"
      className="icon-btn"
      aria-expanded={open}
      aria-controls="desk-preview"
      aria-label={copy.preview.label}
      title={open ? copy.preview.collapse : copy.preview.open}
      onClick={onToggle}
    >
      <DESK_MARK.preview aria-hidden />
    </button>
  )
}

export { PreviewFrame as PreviewPane } from '../editor/PreviewFrame.tsx'

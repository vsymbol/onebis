import { DESK_MARK } from './deskMarks.tsx'
import { useCopy } from '../lib/locale.tsx'
import { Button } from '../ui/Button.tsx'
import { DialogPopup, DialogRoot } from '../ui/Dialog.tsx'

type SspaiCopyPhase = 'confirm' | 'transferring' | 'done' | 'error'

export type SspaiCopyState = {
  phase: SspaiCopyPhase
  total: number
  done: number
  error?: string
}

export function SspaiCopyDialog({
  state,
  onConfirm,
  onRetry,
  onCopyPlaceholder,
  onClose,
}: {
  state: SspaiCopyState | null
  onConfirm: () => void
  onRetry: () => void
  onCopyPlaceholder: () => void
  onClose: () => void
}) {
  const allCopy = useCopy()
  const copy = allCopy.outbox.sspaiTransfer
  if (!state) return null
  const { phase, total, done, error } = state
  const title = phase === 'confirm' ? copy.confirmTitle : phase === 'transferring' ? copy.transferringTitle : phase === 'done' ? copy.doneTitle : copy.errorTitle
  const footer = phase === 'confirm'
    ? (
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>{allCopy.cancel}</Button>
          <Button variant="primary" size="sm" onClick={onConfirm}>{copy.confirmAction}</Button>
        </>
      )
    : phase === 'done'
      ? <Button variant="primary" size="sm" onClick={onClose}>{copy.doneAction}</Button>
      : phase === 'error'
        ? (
            <>
              <Button variant="ghost" size="sm" onClick={onClose}>{allCopy.close}</Button>
              <Button variant="secondary" size="sm" onClick={onCopyPlaceholder}>{copy.copyPlaceholder}</Button>
              <Button variant="primary" size="sm" onClick={onRetry}>{allCopy.retry}</Button>
            </>
          )
        : undefined

  return (
    <DialogRoot
      open
      onOpenChange={(next) => {
        if (!next && phase !== 'transferring') onClose()
      }}
    >
      <DialogPopup size="sm" title={title} footer={footer}>
        {phase === 'confirm' ? (
          <>
            <p className="sspai-transfer-text">{copy.confirmBody(total)}</p>
            <p className="sspai-transfer-note">{copy.confirmNote}</p>
          </>
        ) : null}
        {phase === 'transferring' ? (
          <>
            <p className="sspai-transfer-text" aria-live="polite">{copy.progress(done, total)}</p>
            <div
              className="sspai-transfer-progress"
              role="progressbar"
              aria-label={copy.transferringTitle}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={done}
            >
              <span style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }} />
            </div>
            <p className="sspai-transfer-note">{copy.transferringNote}</p>
          </>
        ) : null}
        {phase === 'done' ? (
          <>
            <p className="sspai-transfer-result">
              <DESK_MARK.check aria-hidden className="size-4 text-published" />
              <span>{copy.doneBody(total)}</span>
            </p>
            <p className="sspai-transfer-note">{copy.doneNote}</p>
          </>
        ) : null}
        {phase === 'error' ? (
          <>
            <p className="sspai-transfer-error" role="alert">{error || copy.errorNote}</p>
            {error ? (
              <p className="sspai-transfer-note">{done >= total ? copy.copyFailedNote : copy.errorNote}</p>
            ) : null}
          </>
        ) : null}
      </DialogPopup>
    </DialogRoot>
  )
}
